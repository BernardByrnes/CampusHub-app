import "server-only";

import { CreatePublicationService, type CreatePublicationResult } from "@/application/content/create-publication";
import { EditPublicationDraftService, type EditPublicationDraftResult } from "@/application/content/edit-publication-draft";
import { createOrdinaryPublicationInput, editOrdinaryPublicationInput } from "@/components/publisher/publication-draft-fields";
import { CAPABILITIES } from "@/domain/authorization/capability";
import { isUuid } from "@/domain/identifiers/uuid";
import { isValidTenantSlug } from "@/domain/tenancy/tenant";
import { readCurrentMfaSession } from "@/server/auth/auth";
import { PostgresCapabilityAuthorizer } from "@/server/authorization/postgres-capability-authorizer";
import { PostgresAuthorizedPublicationCreateExecutor } from "@/server/authorization/postgres-authorized-publication-create";
import { PostgresAuthorizedPublicationDraftEditExecutor } from "@/server/authorization/postgres-authorized-publication-draft-edit";
import { createRequestContextResolver } from "@/server/context/create-request-context-resolver";
import { db } from "@/server/db/client";
import { DrizzleGuildTermRepository } from "@/server/repositories/guild-term-repository";
import { DrizzleMembershipRepository } from "@/server/repositories/membership-repository";
import { DrizzlePublicationRepository } from "@/server/repositories/publication-repository";
import { DrizzleRoleGrantRepository } from "@/server/repositories/role-grant-repository";
import { DrizzleTenantRepository } from "@/server/repositories/tenant-repository";

type DraftTarget =
  | Readonly<{ kind: "create"; authorOfficeLabel: string }>
  | Readonly<{ kind: "edit"; publicationId: string }>;

/**
 * Internal engineering composition for the existing ordinary draft form.
 * Not a Server Action or HTTP route. The server caller must supply the request
 * headers, selected Tenant hint and, for creation, approved office attribution.
 * Only form is browser-authored. No actor/session/grant IDs are accepted from it.
 */
export async function saveOrdinaryPublicationDraft(
  requestHeaders: Headers,
  tenantSlug: string,
  target: DraftTarget,
  form: FormData,
): Promise<CreatePublicationResult | EditPublicationDraftResult> {
  try {
    if (!isValidTenantSlug(tenantSlug)) {
      return { outcome: "DENIED", code: "PERMISSION_DENIED" };
    }
    const reference = await readCurrentMfaSession(requestHeaders);
    if (!reference) return { outcome: "DENIED", code: "PERMISSION_DENIED" };

    const resolution = await createRequestContextResolver().resolve(
      { identitySubjectId: reference.identitySubjectId },
      { slug: tenantSlug },
    );
    if (!resolution.resolved ||
        resolution.context.identitySubjectId !== reference.identitySubjectId ||
        resolution.context.tenantStatus !== "active" ||
        resolution.context.membershipStatus !== "verified") {
      return { outcome: "DENIED", code: "PERMISSION_DENIED" };
    }
    const context = resolution.context;
    const authorizer = new PostgresCapabilityAuthorizer({
      tenants: new DrizzleTenantRepository(),
      memberships: new DrizzleMembershipRepository(),
      guildTerms: new DrizzleGuildTermRepository(),
      roleGrants: new DrizzleRoleGrantRepository(),
    });
    const command = {
      trustedContext: context,
      requestedTenantId: context.tenantId,
      mfaSessionReference: reference,
    };

    if (target.kind === "create") {
      const publication = createOrdinaryPublicationInput(form, target.authorOfficeLabel);
      if (!publication) return { outcome: "DENIED", code: "INVALID_INPUT" };
      return await new CreatePublicationService({
        capabilityAuthorizer: authorizer,
        authorizedPublicationCreate: new PostgresAuthorizedPublicationCreateExecutor({ database: db, authorizer }),
      }).createPublication({ ...command, publication });
    }

    if (target.kind !== "edit" || !isUuid(target.publicationId)) {
      return { outcome: "DENIED", code: "INVALID_INPUT" };
    }
    // Require the specific edit grant before loading unpublished content.
    // The atomic gateway rechecks every mutable authority before writing.
    const preflight = await authorizer.authorize({
      actor: {
        identitySubjectId: context.identitySubjectId,
        tenantId: context.tenantId,
        membershipId: context.membershipId,
      },
      context: {
        tenantStatus: context.tenantStatus,
        membershipStatus: context.membershipStatus,
        assuranceLevel: context.assuranceLevel,
      },
      capability: CAPABILITIES.PUBLICATION_EDIT,
      scope: { tenantId: context.tenantId, module: "publication", resource: "publication" },
    });
    if (!preflight.allowed) return { outcome: "DENIED", code: "PERMISSION_DENIED" };

    const current = await new DrizzlePublicationRepository().findPublicationByIdForTenant(
      context.tenantId, target.publicationId,
    );
    if (!current) return { outcome: "DENIED", code: "NOT_FOUND" };
    const edit = editOrdinaryPublicationInput(form, current);
    if (!edit) return { outcome: "DENIED", code: "INVALID_INPUT" };
    // Reject both stale and future versions against the exact ordinary draft
    // from which protected metadata was derived. The gateway also locks/checks.
    if (edit.expectedVersion !== current.version) {
      return { outcome: "DENIED", code: "VERSION_CONFLICT" };
    }
    return await new EditPublicationDraftService({
      capabilityAuthorizer: authorizer,
      authorizedPublicationDraftEdit: new PostgresAuthorizedPublicationDraftEditExecutor({ database: db, authorizer }),
    }).editPublicationDraft({ ...command, publicationId: current.id, edit });
  } catch {
    return { outcome: "DENIED", code: "PERSISTENCE_FAILED" };
  }
}
