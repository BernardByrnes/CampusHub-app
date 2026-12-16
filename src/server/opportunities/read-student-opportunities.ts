import "server-only";

import { readActiveOpportunityCollection, readOpportunityDetail } from "@/application/opportunities/read-opportunity";
import type { resolveStudentHomeContext } from "@/server/context/student-home-context";
import { isUuid } from "@/domain/identifiers/uuid";

type Query = Readonly<{ expectedTenantSlug?: string; opportunityId?: string }>;
type ContextResolver = typeof resolveStudentHomeContext;
type CollectionReader = typeof readActiveOpportunityCollection;
type DetailReader = typeof readOpportunityDetail;
type Readers = Readonly<{
  collection(scope: Parameters<CollectionReader>[0]): ReturnType<CollectionReader>;
  detail(scope: Parameters<DetailReader>[0]): ReturnType<DetailReader>;
}>;
type Dependencies = Readonly<{ resolveContext: ContextResolver; createReaders(): Promise<Readers> }>;

async function createReaders(): Promise<Readers> {
  const [{ db }, repository, { DrizzleMembershipRepository }] = await Promise.all([
    import("@/server/db/client"),
    import("@/server/repositories/opportunity-repository"),
    import("@/server/repositories/membership-repository"),
  ]);
  const memberships = new DrizzleMembershipRepository(db);
  const findMembershipAudienceFacts = (tenantId: string, membershipId: string) =>
    memberships.findMembershipAudienceFactsByIdForTenant(tenantId, membershipId);
  return {
    collection: scope => readActiveOpportunityCollection(scope, {
      readPage: (tenantId, limit, after) => repository.readActiveOpportunityCandidatePage(db, tenantId, limit, after),
      findMembershipAudienceFacts,
    }),
    detail: scope => readOpportunityDetail(scope, {
      findCandidate: (tenantId, id) => repository.findOpportunityReadCandidate(db, tenantId, id),
      findMembershipAudienceFacts,
    }),
  };
}

/** Only authenticated, selected-Tenant student context can reach readers.
 * Query fields are hints/identifiers, never identity or authority. */
export async function readStudentOpportunities(query: Query, dependencies?: Dependencies) {
  try {
    const resolveContext = dependencies?.resolveContext ?? (await import("@/server/context/student-home-context")).resolveStudentHomeContext;
    const access = await resolveContext({
      mode: "current", expectedTenantSlug: query.expectedTenantSlug,
    });
    if (access.status !== "READY") return { status: access.status } as const;
    const { context, tenantFacts, tenantDisplayName, tenantTimezone } = access.request;
    if (!isUuid(context.tenantId) || !isUuid(context.membershipId) ||
        context.tenantId !== tenantFacts.tenantId || context.tenantStatus !== "active" ||
        tenantFacts.tenantStatus !== "active" || context.membershipStatus !== "verified" ||
        (query.expectedTenantSlug !== undefined && access.tenantSlug !== query.expectedTenantSlug)) {
      return { status: "DENIED" } as const;
    }
    if (query.opportunityId !== undefined && !isUuid(query.opportunityId)) return { status: "NOT_FOUND" } as const;
    const readers = await (dependencies?.createReaders ?? createReaders)();
    const scope = { tenantId: context.tenantId, viewer: { kind: "membership" as const, context }, tenantFacts };
    const display = { tenantSlug: access.tenantSlug, tenantDisplayName, tenantTimezone };
    if (query.opportunityId !== undefined) {
      const result = await readers.detail({ ...scope, opportunityId: query.opportunityId });
      return result.outcome === "FOUND" && result.opportunity.id === query.opportunityId
        ? { status: "DETAIL", ...display, opportunity: result.opportunity } as const
        : { status: "NOT_FOUND" } as const;
    }
    const result = await readers.collection(scope);
    return result.outcome === "FOUND"
      ? { status: "COLLECTION", ...display, opportunities: result.opportunities, complete: result.complete } as const
      : { status: "DENIED" } as const;
  } catch {
    return { status: "UNAVAILABLE" } as const;
  }
}
