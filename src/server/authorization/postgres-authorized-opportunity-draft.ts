import "server-only";

import { CAPABILITIES } from "@/domain/authorization/capability";
import type { CapabilityAuthorizationRequest } from "@/domain/authorization/capability-authorization";
import { parseMfaSessionReference, type MfaSessionReference } from "@/domain/authorization/mfa-session-reference";
import { isUuid } from "@/domain/identifiers/uuid";
import type { CampusHubDatabase } from "@/server/db/client";
import type { opportunities } from "@/server/db/schema";
import { prepareOpportunityDraftCreateInTransaction, prepareOpportunityDraftEditInTransaction } from "@/server/repositories/opportunity-repository";
import { PostgresPrivilegedMutationAuthority } from "./postgres-privileged-mutation-authority";

type DraftCommand = Readonly<{ kind: "create"; draft: unknown }> |
  Readonly<{ kind: "edit"; opportunityId: string; expectedVersion: number; draft: unknown }>;
type OpportunityRow = typeof opportunities.$inferSelect;
type DraftResult = Readonly<{ outcome: "SAVED"; opportunity: OpportunityRow }> |
  Readonly<{ outcome: "DENIED"; code: "PERMISSION_DENIED" | "NOT_READY" | "PERSISTENCE_FAILED" }>;

/** Internal gateway. No browser route, grant issuance or publication authority.
 * The request and MFA reference must originate at a trusted server boundary. */
export class PostgresAuthorizedOpportunityDraftExecutor {
  public constructor(private readonly database: CampusHubDatabase) {}

  async saveDraft(
    request: CapabilityAuthorizationRequest, tenantId: string,
    command: DraftCommand, mfaSessionReference: MfaSessionReference,
  ): Promise<DraftResult> {
    let denial: "PERMISSION_DENIED" | "NOT_READY" | "PERSISTENCE_FAILED" = "PERSISTENCE_FAILED";
    try {
      const mfa = parseMfaSessionReference(mfaSessionReference);
      if (!isUuid(tenantId) || request?.actor?.tenantId !== tenantId ||
          request?.scope?.tenantId !== tenantId || !mfa ||
          mfa.identitySubjectId !== request.actor.identitySubjectId ||
          request.capability !== CAPABILITIES.OPPORTUNITY_MANAGE ||
          request.scope.module !== "opportunity" || request.scope.resource !== "opportunity") {
        return { outcome: "DENIED", code: "PERMISSION_DENIED" };
      }
      if (!command || (command.kind !== "create" && command.kind !== "edit")) {
        return { outcome: "DENIED", code: "NOT_READY" };
      }
      return await this.database.transaction(async tx => {
        let write: (() => Promise<OpportunityRow>) | null = null;
        const outcome = await new PostgresPrivilegedMutationAuthority().run(tx, {
          request, capability: CAPABILITIES.OPPORTUNITY_MANAGE,
          moduleScope: "opportunity", resource: "opportunity", mfaSessionReference: mfa,
          prepareResource: async () => {
            write = command.kind === "create"
              ? await prepareOpportunityDraftCreateInTransaction(tx, tenantId, command.draft)
              : await prepareOpportunityDraftEditInTransaction(tx, tenantId, command.opportunityId, command.expectedVersion, command.draft);
            return write ? true : "NOT_READY";
          },
          guardedMutation: async () => {
            if (!write) throw new Error("Missing prepared Opportunity mutation");
            return write();
          },
        });
        // Throw even if a boundary error is classified as permission denial:
        // never commit a failed callback or partial write.
        if (!outcome.ok) {
          denial = outcome.code === "PERMISSION_DENIED" || outcome.code === "NOT_READY"
            ? outcome.code : "PERSISTENCE_FAILED";
          throw new Error("Opportunity draft denied; rolling back");
        }
        const opportunity = outcome.value;
        if (opportunity.tenantId !== tenantId || opportunity.lifecycle !== "draft" ||
            opportunity.publishAt !== null) throw new Error("Invalid saved Opportunity");
        return { outcome: "SAVED", opportunity } as const;
      });
    } catch {
      return { outcome: "DENIED", code: denial };
    }
  }
}
