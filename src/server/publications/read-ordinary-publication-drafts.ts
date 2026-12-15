import "server-only";

import { and, desc, eq, isNull } from "drizzle-orm";
import { CAPABILITIES } from "@/domain/authorization/capability";
import { isPublication, type Publication } from "@/domain/content/publication";
import { isUuid } from "@/domain/identifiers/uuid";
import { isValidTenantSlug } from "@/domain/tenancy/tenant";
import { readCurrentMfaSession } from "@/server/auth/auth";
import { PostgresPrivilegedMutationAuthority } from "@/server/authorization/postgres-privileged-mutation-authority";
import { createRequestContextResolver } from "@/server/context/create-request-context-resolver";
import { db } from "@/server/db/client";
import { publications } from "@/server/db/schema/publication";

export type OrdinaryDraftSummary = Pick<Publication, "id" | "title" | "type" | "authorOfficeLabel" | "updatedAt" | "version">;
type DraftReadResult =
  | Readonly<{ status: "LIST"; drafts: OrdinaryDraftSummary[]; hasMore: boolean }>
  | Readonly<{ status: "FOUND"; draft: Publication }>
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
): Promise<DraftReadResult> {
  try {
    if (!isValidTenantSlug(tenantSlug) ||
        (publicationId !== undefined && !isUuid(publicationId))) return { status: "DENIED" };
    const reference = await readCurrentMfaSession(requestHeaders);
    if (!reference) return { status: "DENIED" };
    const resolved = await createRequestContextResolver().resolve(
      { identitySubjectId: reference.identitySubjectId }, { slug: tenantSlug },
    );
    if (!resolved.resolved) return { status: "DENIED" };
    const context = resolved.context;
    if (context.identitySubjectId !== reference.identitySubjectId ||
        context.tenantStatus !== "active" || context.membershipStatus !== "verified") return { status: "DENIED" };
    const ordinary = and(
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
          if (publicationId !== undefined) {
            const [row] = await tx.select().from(publications)
              .where(and(ordinary, eq(publications.id, publicationId))).limit(1);
            return isPublication(row) ? { status: "FOUND", draft: row } : { status: "NOT_FOUND" };
          }
          const rows = await tx.select({
            id: publications.id, title: publications.title, type: publications.type,
            authorOfficeLabel: publications.authorOfficeLabel, updatedAt: publications.updatedAt,
            version: publications.version,
          }).from(publications).where(ordinary)
            .orderBy(desc(publications.updatedAt), desc(publications.id)).limit(51);
          return { status: "LIST", drafts: rows.slice(0, 50), hasMore: rows.length > 50 };
        },
      });
      return result.ok ? result.value : { status: "DENIED" };
    });
  } catch {
    return { status: "DENIED" };
  }
}
