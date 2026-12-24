import "server-only";

import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { opportunities } from "@/server/db/schema";
import { CAPABILITIES } from "@/domain/authorization/capability";
import type { CapabilityAuthorizationRequest } from "@/domain/authorization/capability-authorization";
import { parseMfaSessionReference, type MfaSessionReference } from "@/domain/authorization/mfa-session-reference";
import { isUuid } from "@/domain/identifiers/uuid";
import { parseOpportunityApplicationUrl } from "@/domain/opportunities/opportunities";
import { matchOpportunityAssessmentReceipt, type OpportunityAssessmentAttempt, type OpportunityAssessmentReceipt, type OpportunityAssessmentSource } from "@/domain/opportunities/opportunity-assessment-source";
import type { CampusHubDatabase } from "@/server/db/client";
import { DrizzleAuditEventRepository } from "@/server/repositories/audit-event-repository";
import { prepareOpportunityVettingAppendInTransaction } from "@/server/repositories/opportunity-repository";
import { PostgresPrivilegedMutationAuthority } from "./postgres-privileged-mutation-authority";

type Transaction = Parameters<Parameters<CampusHubDatabase["transaction"]>[0]>[0];
type AssessmentTarget = Readonly<{ opportunityId: string; expectedVersion: number; checkedUrl: string }>;
type Denial = "PERMISSION_DENIED" | "NOT_READY" | "PERSISTENCE_FAILED";
type AssessmentResult = Readonly<{ outcome: "RECORDED"; vettingRecordId: string }> |
  Readonly<{ outcome: "DENIED"; code: Denial }>;

async function clock(transaction: Transaction): Promise<Date | null> {
  const result = await transaction.execute(sql`select clock_timestamp() as stamp`);
  const value = result.rows[0]?.stamp;
  const parsed = value instanceof Date ? value : typeof value === "string" ? new Date(value) : null;
  return parsed && Number.isFinite(parsed.getTime()) ? parsed : null;
}
function validTarget(command: AssessmentTarget): boolean {
  return !!command && Object.keys(command).length === 3 &&
    isUuid(command.opportunityId) && Number.isInteger(command.expectedVersion) &&
    command.expectedVersion >= 1 && command.expectedVersion <= 2147483647 &&
    typeof command.checkedUrl === "string" && parseOpportunityApplicationUrl(command.checkedUrl) === command.checkedUrl;
}

/** INTERNAL LOCAL CANDIDATE ONLY. No production composition, public route, ordinary publisher
 * grant issuance or live evidence provider. RECORDED is not cleared, vetted for publication,
 * or permitted to publish. The source dependency must come from a reviewed server composition.
 * A source may attest unknown flags; no source/malformed receipt does not mean "safe". */
export class PostgresAuthorizedOpportunityAssessmentExecutor {
  constructor(
    private readonly database: Pick<CampusHubDatabase, "transaction">,
    private readonly audit: DrizzleAuditEventRepository,
    private readonly source: OpportunityAssessmentSource | null = null,
  ) {}

  async recordAssessment(
    request: CapabilityAuthorizationRequest, tenantId: string, command: AssessmentTarget,
    mfaSessionReference: MfaSessionReference,
  ): Promise<AssessmentResult> {
    let denial: Denial = "PERSISTENCE_FAILED";
    try {
      const mfa = parseMfaSessionReference(mfaSessionReference);
      if (!isUuid(tenantId) || request?.actor?.tenantId !== tenantId || request.scope?.tenantId !== tenantId ||
          request.capability !== CAPABILITIES.OPPORTUNITY_PUBLISH ||
          request.scope.module !== "opportunity" || request.scope.resource !== "opportunity" ||
          !isUuid(request.actor.membershipId) || !mfa || mfa.identitySubjectId !== request.actor.identitySubjectId) {
        return {outcome:"DENIED",code:"PERMISSION_DENIED"};
      }
      if (!validTarget(command)) return {outcome:"DENIED",code:"NOT_READY"};
      const target = { ...command }, membershipId = request.actor.membershipId;
      return await this.database.transaction(async tx => {
        let prepared: Awaited<ReturnType<typeof prepareOpportunityVettingAppendInTransaction>> = null;
        let attempt: OpportunityAssessmentAttempt | null = null;
        let receipt: OpportunityAssessmentReceipt | null = null;
        const result = await new PostgresPrivilegedMutationAuthority().run(tx, {
          request, capability: CAPABILITIES.OPPORTUNITY_PUBLISH, moduleScope: "opportunity", resource:"opportunity", mfaSessionReference:mfa,
          prepareResource: async () => {
            if (!this.source) return "NOT_READY";
            // Bind the exact persisted draft before letting a trusted source see its destination.
            // The later historical preparation repeats the same resource binding under these locks.
            const rows = await tx.select({id:opportunities.id,tenantId:opportunities.tenantId,
              version:opportunities.version,url:opportunities.applicationUrl})
              .from(opportunities).where(and(eq(opportunities.tenantId,tenantId),
                eq(opportunities.id,target.opportunityId),eq(opportunities.lifecycle,"draft"),
                eq(opportunities.version,target.expectedVersion),eq(opportunities.applicationUrl,target.checkedUrl))).for("update");
            const draft = rows[0];
            if (rows.length !== 1 || !draft || draft.id !== target.opportunityId || draft.tenantId !== tenantId ||
                draft.version !== target.expectedVersion || draft.url !== target.checkedUrl) return "NOT_READY";
            const start = await clock(tx);
            if (!start) return "NOT_READY";
            attempt = {id:randomUUID(),purpose:"assessment",tenantId,opportunityId:target.opportunityId,
              version:target.expectedVersion,url:target.checkedUrl,startedAt:start};
            // Synchronous, already-verified evidence only. No network or external side effects here.
            let raw: unknown;
            try { raw = this.source.read({...attempt,startedAt:new Date(start)}); }
            catch { return "NOT_READY"; }
            const observed = await clock(tx);
            receipt = observed ? matchOpportunityAssessmentReceipt(raw,attempt,observed) : null;
            if (!receipt) return "NOT_READY";
            prepared = await prepareOpportunityVettingAppendInTransaction(tx,{
              tenantId,opportunityId:target.opportunityId,expectedVersion:target.expectedVersion,actorMembershipId:membershipId,
            },receipt.facts);
            return prepared ? true : "NOT_READY";
          },
          guardedMutation: async ({databaseTime,actorMembershipId}) => {
            if (!prepared || !attempt || !matchOpportunityAssessmentReceipt(receipt,attempt,databaseTime)) {
              throw new Error("Assessment prerequisite unavailable.");
            }
            const record = await prepared(tx,actorMembershipId);
            const event = await this.audit.appendOpportunityAssessmentInTransaction(tx,{
              tenantId,actorMembershipId,opportunityId:target.opportunityId,checkedVersion:target.expectedVersion,vettingRecordId:record.id,
            });
            if (event.tenantId !== tenantId || event.actorMembershipId !== actorMembershipId ||
                event.resourceId !== target.opportunityId || event.resourceVersion !== target.expectedVersion ||
                event.eventType !== "opportunity.assessment_recorded" || event.resourceType !== "opportunity" ||
                !("vettingRecordId" in event.eventFacts) || event.eventFacts.vettingRecordId !== record.id) {
              throw new Error("Invalid assessment audit result.");
            }
            return record.id;
          },
        });
        if (!result.ok) {
          denial = result.code === "PERMISSION_DENIED" || result.code === "NOT_READY" ? result.code : "PERSISTENCE_FAILED";
          throw new Error("Assessment denied; transaction must roll back.");
        }
        return {outcome:"RECORDED",vettingRecordId:result.value} as const;
      });
    } catch { return {outcome:"DENIED",code:denial}; }
  }
}
