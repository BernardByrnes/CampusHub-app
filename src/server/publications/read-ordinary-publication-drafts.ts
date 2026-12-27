import "server-only";

import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { CAPABILITIES } from "@/domain/authorization/capability";
import { isPublication, type Publication } from "@/domain/content/publication";
import { isUuid } from "@/domain/identifiers/uuid";
import { isValidTenantSlug } from "@/domain/tenancy/tenant";
import { readCurrentMfaSession } from "@/server/auth/auth";
import { PostgresPrivilegedMutationAuthority } from "@/server/authorization/postgres-privileged-mutation-authority";
import { createRequestContextResolver } from "@/server/context/create-request-context-resolver";
import { db } from "@/server/db/client";
import { publications } from "@/server/db/schema/publication";
import { tenants } from "@/server/db/schema/tenant";
import {localGovernanceConfigured,localGovernanceFixture} from "@/server/governance/local-governance-fixture";

export type OrdinaryDraftSummary = Pick<Publication, "id" | "title" | "type" | "authorOfficeLabel" | "updatedAt" | "version">;
type DraftReadResult =
  | Readonly<{ status: "LIST"; tenantDisplayName: string; drafts: OrdinaryDraftSummary[]; nextAfterId: string | null }>
  | Readonly<{ status: "FOUND"; tenantDisplayName: string; draft: Publication }>
  | Readonly<{ status: "DENIED" | "NOT_FOUND" }>;

/**
 * Engineering-only ordinary draft reader, using the same current edit authority
 * and database locks as the existing draft edit path. No student read bypass,
 * new capability, broad unpublished content search, or reusable grant.
 */
export async function readOrdinaryPublicationDrafts(
  requestHeaders: Headers,
  tenantSlug: string,
  publicationId?: string,
  afterId?: string,
): Promise<DraftReadResult> {
  try {
    if (!isValidTenantSlug(tenantSlug) ||
        (publicationId !== undefined && !isUuid(publicationId)) ||
        (afterId !== undefined && (!isUuid(afterId) || publicationId !== undefined))) return { status: "DENIED" };
    const reference = await readCurrentMfaSession(requestHeaders);
    if (!reference) return { status: "DENIED" };
    const resolved = await createRequestContextResolver().resolve(
      { identitySubjectId: reference.identitySubjectId }, { slug: tenantSlug },
    );
    if (!resolved.resolved) return { status: "DENIED" };
    const context = resolved.context;
    if (context.identitySubjectId !== reference.identitySubjectId ||
        context.tenantStatus !== "active" || context.membershipStatus !== "verified") return { status: "DENIED" };
    const governance=localGovernanceConfigured()?localGovernanceFixture()?.plans.find(p=>p.tenantId===context.tenantId&&p.tenantSlug===tenantSlug&&p.delegateSubjectId===context.identitySubjectId&&p.delegateMembershipId===context.membershipId):null;
      if(localGovernanceConfigured()&&!governance)return {status:"DENIED"};
      const office=governance?"Fictional "+(governance.tenantSlug.includes("-alpha-")?"Alpha":"Beta")+" university communications":null;
      const ordinary = and(
        office?eq(publications.authorOfficeLabel,office):undefined,
      eq(publications.tenantId, context.tenantId),
      eq(publications.lifecycle, "draft"),
      isNull(publications.publishAt),
      eq(publications.priority, "standard"),
      eq(publications.visibility, "MEMBERS"),
      eq(publications.audienceMode, "entire_tenant"),
    );
    return await db.transaction(async tx => {
      const result = await new PostgresPrivilegedMutationAuthority().run<DraftReadResult>(tx, {
        request: {
          actor: { identitySubjectId: context.identitySubjectId, tenantId: context.tenantId, membershipId: context.membershipId },
          context: { tenantStatus: context.tenantStatus, membershipStatus: context.membershipStatus, assuranceLevel: context.assuranceLevel },
          capability: CAPABILITIES.PUBLICATION_EDIT,
          scope: { tenantId: context.tenantId, module: "publication", resource: "publication" },
        },
        capability: CAPABILITIES.PUBLICATION_EDIT,
        moduleScope: "publication",
        resource: "publication",
        mfaSessionReference: reference,
        prepareResource: async () => true,
        guardedMutation: async () => {
          // The PMAFB already holds the current scoped Tenant lock. Read only the
          // name of that exact authorized Tenant; never infer a label from the cookie.
          const [tenant] = await tx.select({ id: tenants.id, displayName: tenants.displayName })
            .from(tenants).where(eq(tenants.id, context.tenantId)).limit(1);
          if (!tenant || tenant.id !== context.tenantId || typeof tenant.displayName !== "string" || tenant.displayName.trim().length === 0) return { status: "DENIED" };
          const tenantDisplayName = tenant.displayName;
          if (publicationId !== undefined) {
            const [row] = await tx.select().from(publications)
              .where(and(ordinary, eq(publications.id, publicationId))).limit(1);
            return isPublication(row) ? { status: "FOUND", tenantDisplayName, draft: row } : { status: "NOT_FOUND" };
          }
          // The cursor is only an ordinary same-Tenant row ID. Resolve its
          // sort key in PostgreSQL, preserving full timestamp precision.
          // An unavailable cursor yields an empty page, never wider scope.
          const older = afterId === undefined ? undefined : sql`
            (${publications.updatedAt}, ${publications.id}) <
            (select ${publications.updatedAt}, ${publications.id}
             from ${publications}
             where ${and(ordinary, eq(publications.id, afterId))})
          `;
          const rows = await tx.select({
            id: publications.id, title: publications.title, type: publications.type,
            authorOfficeLabel: publications.authorOfficeLabel, updatedAt: publications.updatedAt,
            version: publications.version,
          }).from(publications).where(and(ordinary, older))
            .orderBy(desc(publications.updatedAt), desc(publications.id)).limit(51);
          return { status: "LIST", tenantDisplayName, drafts: rows.slice(0, 50), nextAfterId: rows.length > 50 ? rows[49]!.id : null };
        },
      });
      return result.ok ? result.value : { status: "DENIED" };
    });
  } catch {
    return { status: "DENIED" };
  }
}
