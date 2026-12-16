import "server-only";

import { authorizeResourceRead, authorizeResourceReadBeforeAudience, isResourceReadViewer, type ResourceReadViewer } from "@/domain/authorization/resource-read-policy";
import { isResolvedTenantReadFacts, type ResolvedTenantReadFacts } from "@/domain/authorization/publication-read-contract";
import { evaluatePublicationAudience, isPublicationAudienceDefinition } from "@/domain/authorization/publication-audience";
import { isMembershipAudienceFacts, type MembershipAudienceFacts } from "@/domain/membership/membership-audience";
import { isUuid } from "@/domain/identifiers/uuid";
import { opportunityDeadlineTreatment, parseOpportunityDraftInput, type OpportunityType } from "@/domain/opportunities/opportunities";
import type { OpportunityReadRecord } from "@/server/repositories/opportunity-repository";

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

/** Server-only application boundary. The transport must resolve trusted viewer
 * and Tenant facts, never accept those values from request data. No publish or
 * participation authority is implied by a successful read. */
export async function readOpportunityDetail(input: ReadInput, dependencies: Dependencies): Promise<ReadResult> {
  const { tenantId, opportunityId, viewer, tenantFacts } = input;
  if (!isUuid(tenantId) || !isUuid(opportunityId) ||
      !isResourceReadViewer(viewer) || !isResolvedTenantReadFacts(tenantFacts) ||
      tenantFacts.tenantId !== tenantId ||
      (viewer.kind === "anonymous" ? viewer.tenantId !== tenantId :
        viewer.context.tenantId !== tenantId || !isUuid(viewer.context.membershipId) ||
        viewer.context.tenantStatus !== tenantFacts.tenantStatus)) return notFound;
  const record = await dependencies.findCandidate(tenantId, opportunityId);
  if (!record) return notFound;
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
    const facts = await dependencies.findMembershipAudienceFacts(tenantId, viewer.context.membershipId);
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
