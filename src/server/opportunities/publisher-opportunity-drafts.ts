import "server-only";

import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { CAPABILITIES } from "@/domain/authorization/capability";
import type { CapabilityAuthorizationRequest } from "@/domain/authorization/capability-authorization";
import { isUuid } from "@/domain/identifiers/uuid";
import { parseOpportunityDraftInput, type OpportunityDraftInput } from "@/domain/opportunities/opportunities";
import { isValidTenantSlug } from "@/domain/tenancy/tenant";
import { readCurrentMfaSession } from "@/server/auth/auth";
import { PostgresAuthorizedOpportunityDraftExecutor } from "@/server/authorization/postgres-authorized-opportunity-draft";
import { PostgresPrivilegedMutationAuthority } from "@/server/authorization/postgres-privileged-mutation-authority";
import { getServerEnv } from "@/server/config/env";
import { createRequestContextResolver } from "@/server/context/create-request-context-resolver";
import { db } from "@/server/db/client";
import { opportunities, opportunityAudienceCriteria } from "@/server/db/schema";
import {localOpportunityConfigured,localOpportunityFixture} from "./local-opportunity-fixture";
import {localFictionalDestination} from "@/domain/opportunities/local-opportunity-workflow";
import {inArray} from "drizzle-orm";

type Summary = Pick<typeof opportunities.$inferSelect, "id" | "title" | "type" | "version" | "updatedAt">;
type DraftRead = { status: "DENIED" | "NOT_FOUND" } |
  { status: "LIST"; drafts: Summary[]; nextAfterId: string | null } |
  { status: "FOUND"; id: string; version: number; draft: OpportunityDraftInput };

async function resolveContext(requestHeaders: Headers, tenantSlug: string) {
  const env = getServerEnv();
  if (!isValidTenantSlug(tenantSlug) || env.NODE_ENV === "production" ||
      !env.CAMPUSHUB_AUTH_ENGINEERING_MODE ||
      process.env.CAMPUSHUB_AUTH_TEST_INTEGRATION !== "1" ||
      env.DATABASE_URL !== process.env.CAMPUSHUB_AUTH_TEST_DATABASE_URL ||
      (env.DATABASE_MIGRATION_URL !== undefined && env.DATABASE_MIGRATION_URL !== env.DATABASE_URL)) return null;
  const url = new URL(env.DATABASE_URL);
  const auth = new URL(env.CAMPUSHUB_AUTH_URL ?? "");
  const fixture=localOpportunityConfigured()?localOpportunityFixture():null;
  if(localOpportunityConfigured()&&(!fixture||requestHeaders.get("host")!==new URL(fixture.origin).host))return null;
  if (!fixture&&(url.hostname !== "127.0.0.1" || url.port !== "55435" ||
      url.pathname !== "/campushub_auth_test" ||
      !["127.0.0.1", "localhost"].includes(auth.hostname))) return null;
  const reference = await readCurrentMfaSession(requestHeaders);
  if (!reference) return null;
  const resolved = await createRequestContextResolver().resolve({ identitySubjectId: reference.identitySubjectId }, { slug: tenantSlug });
  if (!resolved.resolved) return null;
  const context = resolved.context;
  if (context.identitySubjectId !== reference.identitySubjectId ||
      context.tenantStatus !== "active" || context.membershipStatus !== "verified") return null;
  const request: CapabilityAuthorizationRequest = {
    actor: { identitySubjectId: context.identitySubjectId, tenantId: context.tenantId, membershipId: context.membershipId },
    context: { tenantStatus: context.tenantStatus, membershipStatus: context.membershipStatus, assuranceLevel: context.assuranceLevel },
    capability: CAPABILITIES.OPPORTUNITY_MANAGE,
    scope: { tenantId: context.tenantId, module: "opportunity", resource: "opportunity" },
  };
  const plan=fixture?.plans.find(p=>p.tenantId===context.tenantId&&p.tenantSlug===tenantSlug&&p.publisherSubjectId===context.identitySubjectId&&p.publisherMembershipId===context.membershipId);
  if(fixture&&!plan)return null;return { reference, request, tenantId: context.tenantId,localIds:plan?.opportunityIds};
}

/** Initial ordinary-draft surface only: targeted or other visibility drafts
 * are intentionally not editable here. No actor or grant comes from form data. */
export async function readPublisherOpportunityDrafts(requestHeaders: Headers, tenantSlug: string, draftId?: string, afterId?: string): Promise<DraftRead> {
  try {
    if ((draftId !== undefined && !isUuid(draftId)) ||
        (afterId !== undefined && (!isUuid(afterId) || draftId !== undefined))) return { status: "DENIED" };
    const context = await resolveContext(requestHeaders, tenantSlug);
    if (!context) return { status: "DENIED" };
    const ordinary = and(context.localIds?inArray(opportunities.id,[...context.localIds]):undefined,eq(opportunities.tenantId, context.tenantId), eq(opportunities.lifecycle, "draft"),
      isNull(opportunities.publishAt), eq(opportunities.visibility, "MEMBERS"), eq(opportunities.audienceMode, "entire_tenant"),
      sql`not exists (select 1 from ${opportunityAudienceCriteria} where ${opportunityAudienceCriteria.tenantId} = ${opportunities.tenantId} and ${opportunityAudienceCriteria.opportunityId} = ${opportunities.id})`);
    return await db.transaction(async tx => {
      const result = await new PostgresPrivilegedMutationAuthority().run<DraftRead>(tx, {
        request: context.request, capability: CAPABILITIES.OPPORTUNITY_MANAGE,
        moduleScope: "opportunity", resource: "opportunity", mfaSessionReference: context.reference,
        prepareResource: async () => true,
        guardedMutation: async () => {
          if (draftId !== undefined) {
            const [row] = await tx.select().from(opportunities).where(and(ordinary, eq(opportunities.id, draftId))).limit(1);
            if (!row || row.tenantId !== context.tenantId || row.id !== draftId || !Number.isInteger(row.version) || row.version < 1) return { status: "NOT_FOUND" };
            const draft = parseOpportunityDraftInput({
              type: row.type, title: row.title, description: row.description, providerName: row.providerName,
              eligibility: row.eligibility, deadline: row.deadline, applicationMethod: row.applicationMethod,
              applicationUrl: row.applicationUrl, visibility: row.visibility, audienceMode: row.audienceMode, audienceGroups: [],
            }, { tenantId: context.tenantId, opportunityId: draftId });
            return draft ? { status: "FOUND", id: draftId, version: row.version, draft } : { status: "NOT_FOUND" };
          }
          const older = afterId === undefined ? undefined : sql`
            (${opportunities.updatedAt}, ${opportunities.id}) <
            (select ${opportunities.updatedAt}, ${opportunities.id} from ${opportunities} where ${and(ordinary, eq(opportunities.id, afterId))})
          `;
          const rows = await tx.select({ id: opportunities.id, title: opportunities.title, type: opportunities.type,
            version: opportunities.version, updatedAt: opportunities.updatedAt }).from(opportunities)
            .where(and(ordinary, older)).orderBy(desc(opportunities.updatedAt), desc(opportunities.id)).limit(51);
          return { status: "LIST", drafts: rows.slice(0, 50), nextAfterId: rows.length > 50 ? rows[49]!.id : null };
        },
      });
      return result.ok ? result.value : { status: "DENIED" };
    });
  } catch {
    return { status: "DENIED" };
  }
}

/** Same trusted session-derived context as read. The gateway repeats locked
 * authority and expected-version validation before writing. */
export async function savePublisherOpportunityDraft(requestHeaders: Headers, tenantSlug: string,
  target: { kind: "create" } | { kind: "edit"; opportunityId: string; expectedVersion: number }, input: unknown) {
  const denied = { outcome: "DENIED", code: "PERMISSION_DENIED" } as const;
  const notReady = { outcome: "DENIED", code: "NOT_READY" } as const;
  try {
    const context = await resolveContext(requestHeaders, tenantSlug);
    if (!context) return denied;
    if (target.kind !== "create" && target.kind !== "edit") return notReady;
    const scopeId = target.kind === "edit" ? target.opportunityId : context.tenantId;
    const draft = parseOpportunityDraftInput(input, { tenantId: context.tenantId, opportunityId: scopeId });
    if (!draft || draft.visibility !== "MEMBERS" || draft.audienceMode !== "entire_tenant" || context.localIds&&(target.kind!=="edit"||!context.localIds.includes(target.opportunityId)||!localFictionalDestination(draft.applicationUrl))) return notReady;
    if (target.kind === "edit") {
      const loaded = await readPublisherOpportunityDrafts(requestHeaders, tenantSlug, target.opportunityId);
      if (loaded.status === "DENIED") return denied;
      if (loaded.status !== "FOUND" || loaded.version !== target.expectedVersion) return notReady;
    }
    const result = await new PostgresAuthorizedOpportunityDraftExecutor(db).saveDraft(context.request, context.tenantId,
      target.kind === "create" ? { kind: "create", draft } : { kind: "edit", opportunityId: target.opportunityId, expectedVersion: target.expectedVersion, draft },
      context.reference);
    // Do not project raw Tenant or persistence metadata to a future form.
    return result.outcome === "SAVED" ? { outcome: "SAVED" as const, id: result.opportunity.id, version: result.opportunity.version } : result;
  } catch {
    return { outcome: "DENIED", code: "PERSISTENCE_FAILED" } as const;
  }
}
