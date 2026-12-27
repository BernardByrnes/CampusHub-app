import "server-only";

import { getPublicationAudienceReadinessForTenant } from "@/application/content/publication-audience-readiness";
import { PublishPublicationService } from "@/application/content/publish-publication";
import { reusableOrdinaryPublicationContent } from "@/components/publisher/publication-draft-fields";
import { CAPABILITIES } from "@/domain/authorization/capability";
import { EnvironmentAuditIntegrityKeyProvider } from "@/domain/audit/audit-integrity-key-provider";
import { isUuid } from "@/domain/identifiers/uuid";
import { readCurrentMfaSession } from "@/server/auth/auth";
import { createRequestContextResolver } from "@/server/context/create-request-context-resolver";
import { PostgresCapabilityAuthorizer } from "@/server/authorization/postgres-capability-authorizer";
import { PostgresAuthorizedPublicationPublishExecutor } from "@/server/authorization/postgres-authorized-publication-publish";
import { DrizzleAuditEventRepository } from "@/server/repositories/audit-event-repository";
import { DrizzlePublicationRepository } from "@/server/repositories/publication-repository";
import { DrizzleGuildTermRepository } from "@/server/repositories/guild-term-repository";
import { DrizzleMembershipRepository } from "@/server/repositories/membership-repository";
import { DrizzleRoleGrantRepository } from "@/server/repositories/role-grant-repository";
import { DrizzleTenantRepository } from "@/server/repositories/tenant-repository";
import { db } from "@/server/db/client";
import { localPublicationFixture } from "./local-publication-fixture";
import { readOrdinaryPublicationDrafts } from "./read-ordinary-publication-drafts";

function publicationAuthorizer() {
  return new PostgresCapabilityAuthorizer({
    tenants: new DrizzleTenantRepository(),
    memberships: new DrizzleMembershipRepository(),
    guildTerms: new DrizzleGuildTermRepository(),
    roleGrants: new DrizzleRoleGrantRepository(),
  });
}

/** Restricts the additional local UI to the two preconfigured fictional publishers.
 * Actual existing MFA, role and transaction contracts still authorize operations. */
export async function getLocalPublicationPublisher(requestHeaders: Headers, tenantSlug: string) {
  const fixture = localPublicationFixture();
  const plan = fixture?.plans.find(item => item.tenantSlug === tenantSlug);
  if (!fixture || !plan) return null;
  try {
    const reference = await readCurrentMfaSession(requestHeaders);
    if (!reference || reference.identitySubjectId !== plan.publisherId) return null;
    const resolved = await createRequestContextResolver().resolve(
      { identitySubjectId: reference.identitySubjectId }, { slug: tenantSlug },
    );
    if (!resolved.resolved) return null;
    const context = resolved.context;
    if (context.identitySubjectId !== plan.publisherId || context.membershipId !== plan.publisherMembershipId ||
        context.tenantId !== plan.tenantId || context.tenantStatus !== "active" || context.membershipStatus !== "verified") return null;
    return { context, reference, plan, auditKey: fixture.auditKey };
  } catch { return null; }
}

type Access = NonNullable<Awaited<ReturnType<typeof getLocalPublicationPublisher>>>;

function publishCapability(access: Access) {
  const c = access.context;
  return {
    actor: { identitySubjectId: c.identitySubjectId, tenantId: c.tenantId, membershipId: c.membershipId },
    context: { tenantStatus: c.tenantStatus, membershipStatus: c.membershipStatus, assuranceLevel: c.assuranceLevel },
    capability: CAPABILITIES.PUBLICATION_PUBLISH,
    scope: { tenantId: c.tenantId, module: "publication", resource: "publication" },
  } as const;
}

export async function readLocalPublicationPreview(requestHeaders: Headers, tenantSlug: string, publicationId: string) {
  if (!isUuid(publicationId)) return null;
  try {
    const access = await getLocalPublicationPublisher(requestHeaders, tenantSlug);
    if (!access || !(await publicationAuthorizer().authorize(publishCapability(access))).allowed) return null;
    const loaded = await readOrdinaryPublicationDrafts(requestHeaders, tenantSlug, publicationId);
    if (loaded.status !== "FOUND" || loaded.draft.tenantId !== access.context.tenantId ||
        loaded.draft.authorOfficeLabel !== access.plan.officeLabel) return null;
    const ready = await getPublicationAudienceReadinessForTenant(
      { publications: new DrizzlePublicationRepository() }, access.context.tenantId, publicationId,
    );
    if (!ready || !ready.audienceDefinitionValid || !ready.targetsCurrentlyValid ||
        ready.audienceMode !== "entire_tenant" || ready.publicationVersion !== loaded.draft.version ||
        ready.estimatedRecipientCount === null || !ready.requiresAudienceSizeConfirmation) return null;
    // A stale or no-longer-permitted draft must not produce a preview.
    if (!(await publicationAuthorizer().authorize(publishCapability(access))).allowed) return null;
    return { draft: loaded.draft, tenantDisplayName: loaded.tenantDisplayName, count: ready.estimatedRecipientCount };
  } catch { return null; }
}

/** The preview's saved version and audience count are supplied by the server
 * action's closed-over values. The existing real gateway owns their atomic check. */
export async function publishLocalOrdinaryPublication(
  requestHeaders: Headers, tenantSlug: string, publicationId: string,
  expectedVersion: number, confirmedRecipientCount: number,
) {
  try {
    const access = await getLocalPublicationPublisher(requestHeaders, tenantSlug);
    if (!access) return { outcome: "DENIED", code: "PERMISSION_DENIED" } as const;
    const loaded = await readOrdinaryPublicationDrafts(requestHeaders, tenantSlug, publicationId);
    if (loaded.status !== "FOUND" || loaded.draft.tenantId !== access.context.tenantId ||
        loaded.draft.authorOfficeLabel !== access.plan.officeLabel) return { outcome: "DENIED", code: "NOT_FOUND" } as const;
    if (loaded.draft.version !== expectedVersion) return { outcome: "DENIED", code: "VERSION_CONFLICT" } as const;
    const authorizer = publicationAuthorizer();
    const keyProvider = new EnvironmentAuditIntegrityKeyProvider({
      AUDIT_INTEGRITY_KEY_VERSION: "1",
      AUDIT_INTEGRITY_KEY: Buffer.from(access.auditKey, "hex").toString("base64"),
    });
    return await new PublishPublicationService({
      capabilityAuthorizer: authorizer,
      authorizedPublicationPublish: new PostgresAuthorizedPublicationPublishExecutor({
        database: db, authorizer, auditEvents: new DrizzleAuditEventRepository({ database: db, keyProvider }),
      }),
    }).publishPublication({
      trustedContext: access.context,
      mfaSessionReference: access.reference,
      requestedTenantId: access.context.tenantId,
      publicationId,
      publish: { expectedVersion, confirmedRecipientCount },
    });
  } catch {
    return { outcome: "DENIED", code: "PERSISTENCE_FAILED" } as const;
  }
}

/** Read-only local reuse of exactly one authorized, current, own-office draft.
 * The create gate is the existing locked authority check, not a new grant.
 * Saving still uses the existing ordinary-create gateway independently.
 */
export async function readLocalReusablePublicationDraft(
  requestHeaders: Headers, tenantSlug: string, publicationId: string, expectedVersion: number,
) {
  if (!isUuid(publicationId) || !Number.isSafeInteger(expectedVersion) || expectedVersion < 1) return null;
  try {
    const access = await getLocalPublicationPublisher(requestHeaders, tenantSlug);
    if (!access) return null;
    const context = access.context;
    const request = { ...publishCapability(access), capability: CAPABILITIES.PUBLICATION_CREATE } as const;
    const authorizer = publicationAuthorizer();
    const decision = await db.transaction(tx => authorizer.authorizePublicationCreateInTransaction(tx, request, access.reference));
    if (!decision.allowed) return null;
    const loaded = await readOrdinaryPublicationDrafts(requestHeaders, tenantSlug, publicationId);
    if (loaded.status !== "FOUND") return null;
    const content = reusableOrdinaryPublicationContent(loaded.draft, {
      tenantId: context.tenantId, officeLabel: access.plan.officeLabel, version: expectedVersion,
    });
    return content ? { content, tenantDisplayName: loaded.tenantDisplayName, authorOfficeLabel: access.plan.officeLabel } : null;
  } catch { return null; }
}
