import "server-only";

import { authorizeResourceRead, authorizeResourceReadBeforeAudience, isResourceReadViewer, type ResourceReadViewer } from "@/domain/authorization/resource-read-policy";
import { isResolvedTenantReadFacts, type ResolvedTenantReadFacts } from "@/domain/authorization/publication-read-contract";
import { evaluatePublicationAudience, isPublicationAudienceDefinition } from "@/domain/authorization/publication-audience";
import { isMembershipAudienceFacts, type MembershipAudienceFacts } from "@/domain/membership/membership-audience";
import { isUuid } from "@/domain/identifiers/uuid";
import { opportunityDeadlineTreatment, parseOpportunityDraftInput, type OpportunityType } from "@/domain/opportunities/opportunities";
import type { OpportunityReadRecord, OpportunityCandidatePage, OpportunityCandidateCursor } from "@/server/repositories/opportunity-repository";

export type OpportunityDetail = Readonly<{
  id: string;
  type: OpportunityType;
  title: string;
  description: string;
  providerName: string;
  eligibility: string;
  deadline: Date;
  applicationMethod: string;
  applicationUrl: string;
  state: "active" | "expired";
}>;

type ReadInput = Readonly<{
  tenantId: string;
  opportunityId: string;
  viewer: ResourceReadViewer;
  tenantFacts: ResolvedTenantReadFacts;
}>;

type Dependencies = Readonly<{
  findCandidate(tenantId: string, opportunityId: string): Promise<OpportunityReadRecord | null>;
  findMembershipAudienceFacts(tenantId: string, membershipId: string): Promise<MembershipAudienceFacts | null>;
}>;

type ReadResult = Readonly<{ outcome: "FOUND"; opportunity: OpportunityDetail }> | Readonly<{ outcome: "NOT_FOUND" }>;

const notFound = { outcome: "NOT_FOUND" } as const;

type ReadScope = Omit<ReadInput, "opportunityId">;

function validScope({ tenantId, viewer, tenantFacts }: ReadScope): boolean {
  return isUuid(tenantId) && isResourceReadViewer(viewer) && isResolvedTenantReadFacts(tenantFacts) &&
    tenantFacts.tenantId === tenantId &&
    (viewer.kind === "anonymous" ? viewer.tenantId === tenantId :
      viewer.context.tenantId === tenantId && isUuid(viewer.context.membershipId) &&
      viewer.context.tenantStatus === tenantFacts.tenantStatus);
}

async function authorizeCandidate(
  input: ReadInput, record: OpportunityReadRecord,
  findMembershipAudienceFacts: Dependencies["findMembershipAudienceFacts"],
): Promise<ReadResult> {
  const { tenantId, opportunityId, viewer, tenantFacts } = input;
  const { opportunity, audience, readAt } = record;
  if (opportunity.id !== opportunityId || opportunity.tenantId !== tenantId ||
      !isPublicationAudienceDefinition(audience) || audience.tenantId !== tenantId ||
      audience.publicationId !== opportunityId || audience.mode !== opportunity.audienceMode ||
      !Number.isSafeInteger(opportunity.version) || opportunity.version < 1 ||
      !(readAt instanceof Date) || !Number.isFinite(readAt.getTime()) ||
      !(opportunity.publishAt instanceof Date) || !Number.isFinite(opportunity.publishAt.getTime()) ||
      opportunity.publishAt > readAt) return notFound;
  const { type, title, description, providerName, eligibility, deadline, applicationMethod, applicationUrl, visibility, audienceMode } = opportunity;
  const draft = parseOpportunityDraftInput({ type, title, description, providerName, eligibility, deadline,
    applicationMethod, applicationUrl, visibility, audienceMode, audienceGroups: audience.groups }, { tenantId, opportunityId });
  if (!draft || draft.applicationUrl !== applicationUrl || opportunity.publishAt >= draft.deadline) return notFound;
  const state = opportunityDeadlineTreatment(opportunity.lifecycle, draft.deadline, readAt);
  if (state === "hidden") return notFound;
  const resource = {
    resourceId: opportunityId, tenantId, tenantStatus: tenantFacts.tenantStatus,
    visibility, readable: true, publicSurfacePermitted: tenantFacts.publicSurfacePermitted,
    onLeaveReadEnabled: tenantFacts.onLeaveReadEnabled, alumniPublicReadEnabled: tenantFacts.alumniPublicReadEnabled,
    archiveNoticeState: tenantFacts.archiveNoticeState,
  } as const;
  if (!authorizeResourceReadBeforeAudience({ resource, viewer }).allowed) return notFound;
  let eligible = true;
  if (audience.mode === "targeted") {
    if (viewer.kind !== "membership") return notFound;
    const facts = await findMembershipAudienceFacts(tenantId, viewer.context.membershipId);
    if (!isMembershipAudienceFacts(facts) || facts.tenantId !== tenantId ||
        facts.membershipId !== viewer.context.membershipId) return notFound;
    eligible = evaluatePublicationAudience(audience, facts).eligible;
  }
  if (!authorizeResourceRead({ resource: { ...resource, audience: audience.mode === "targeted"
    ? { restricted: true, eligible } : { restricted: false } }, viewer }).allowed) return notFound;
  return { outcome: "FOUND", opportunity: { id: opportunityId, type: draft.type, title: draft.title,
    description: draft.description, providerName: draft.providerName, eligibility: draft.eligibility,
    deadline: draft.deadline, applicationMethod: draft.applicationMethod, applicationUrl: draft.applicationUrl, state } };
}


/** Server-only application boundary. Transport supplies trusted viewer and Tenant
 * facts, never request-controlled claims. No participation or publish authority. */
export async function readOpportunityDetail(input: ReadInput, dependencies: Dependencies): Promise<ReadResult> {
  if (!validScope(input) || !isUuid(input.opportunityId)) return notFound;
  const record = await dependencies.findCandidate(input.tenantId, input.opportunityId);
  return record ? authorizeCandidate(input, record, dependencies.findMembershipAudienceFacts) : notFound;
}

export type OpportunityCollectionItem = Pick<OpportunityDetail, "id" | "type" | "title" | "providerName" | "deadline" | "state">;
type CollectionDependencies = Pick<Dependencies, "findMembershipAudienceFacts"> & Readonly<{
  readPage(tenantId: string, limit: number, after?: OpportunityCandidateCursor): Promise<OpportunityCandidatePage>;
}>;
type CollectionResult = Readonly<{
  outcome: "FOUND";
  opportunities: readonly OpportunityCollectionItem[];
  complete: boolean;
}> | Readonly<{ outcome: "NOT_FOUND" }>;

/** Bounded server-side collection, not a public pagination contract. Scan past
 * ineligible candidates. An exhausted budget is explicit, not a false empty
 * collection. Raw candidate boundaries never leave the service. */
export async function readActiveOpportunityCollection(input: ReadScope, dependencies: CollectionDependencies): Promise<CollectionResult> {
  if (!validScope(input)) return notFound;
  const { tenantId } = input;
  const opportunities: OpportunityCollectionItem[] = [];
  const seen = new Set<string>();
  const boundaries = new Set<string>();
  let membershipFacts: Promise<MembershipAudienceFacts | null> | undefined;
  const findFacts: Dependencies["findMembershipAudienceFacts"] = (tenant, member) =>
    membershipFacts ??= dependencies.findMembershipAudienceFacts(tenant, member);
  let after: OpportunityCandidateCursor | undefined;
  // Internal work budget only; no claim that this is an exhaustive or stable
  // snapshot. Transport must explicitly handle incomplete results.
  for (let pageIndex = 0; pageIndex < 10; pageIndex++) {
    const page = await dependencies.readPage(tenantId, 50, after);
    if (page.records.length > 50) return notFound;
    for (const record of page.records) {
      const id = record.opportunity.id;
      if (!isUuid(id) || record.opportunity.tenantId !== tenantId || seen.has(id)) continue;
      seen.add(id);
      const result = await authorizeCandidate({ ...input, opportunityId: id }, record, findFacts);
      if (result.outcome !== "FOUND" || result.opportunity.state !== "active") continue;
      const { type, title, providerName, deadline, state } = result.opportunity;
      opportunities.push({ id, type, title, providerName, deadline, state });
    }
    if (page.next === null) return { outcome: "FOUND", opportunities, complete: true };
    if (page.next.tenantId !== tenantId || !isUuid(page.next.id) ||
        typeof page.next.deadline !== "string") return notFound;
    const key = page.next.deadline + ":" + page.next.id;
    if (boundaries.has(key)) return { outcome: "FOUND", opportunities, complete: false };
    boundaries.add(key);
    after = page.next;
  }
  return { outcome: "FOUND", opportunities, complete: false };
}
