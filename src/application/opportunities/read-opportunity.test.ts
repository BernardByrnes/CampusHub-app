import { describe, expect, it, vi } from "vitest";
import { readOpportunityDetail, readActiveOpportunityCollection } from "./read-opportunity";
import type { OpportunityReadRecord } from "@/server/repositories/opportunity-repository";
import type { ResourceReadViewer } from "@/domain/authorization/resource-read-policy";
import type { MembershipAudienceFacts } from "@/domain/membership/membership-audience";
import type { ResolvedTenantReadFacts } from "@/domain/authorization/publication-read-contract";

const tenantId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const opportunityId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const membershipId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const campusId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const otherId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const readAt = new Date("2026-12-17T00:00:00Z");
const tenantFacts: ResolvedTenantReadFacts = { tenantId, tenantStatus: "active", publicSurfacePermitted: true, onLeaveReadEnabled: false, alumniPublicReadEnabled: false };
const viewer: ResourceReadViewer = { kind: "membership", context: { identitySubjectId: "synthetic-subject", tenantId, tenantStatus: "active", membershipId, membershipStatus: "verified", assuranceLevel: "L2" } };
const facts: MembershipAudienceFacts = { tenantId, membershipId, campus: { value: campusId, provenance: "institution_verified" }, residence: { state: "unknown", residenceId: null, provenance: "optional" } };
const candidate: OpportunityReadRecord = {
  opportunity: { id: opportunityId, tenantId, version: 1, type: "internship", title: "Placement", description: "Description", providerName: "Provider", eligibility: "Students", deadline: new Date("2026-12-18T00:00:00Z"), applicationMethod: "Online", applicationUrl: "https://example.org/apply", visibility: "MEMBERS", audienceMode: "targeted", lifecycle: "published", publishAt: new Date("2026-12-16T00:00:00Z"), createdAt: new Date("2026-12-15T00:00:00Z"), updatedAt: new Date("2026-12-16T00:00:00Z") },
  audience: { publicationId: opportunityId, tenantId, mode: "targeted", groups: [{ dimension: "campus", provenancePolicy: "authoritative_only", campusIds: [campusId] }] },
  readAt,
};
function setup(record: OpportunityReadRecord | null = candidate, audienceFacts: MembershipAudienceFacts | null = facts) {
  const dependencies = { findCandidate: vi.fn().mockResolvedValue(record), findMembershipAudienceFacts: vi.fn().mockResolvedValue(audienceFacts) };
  const input = { tenantId, opportunityId, viewer, tenantFacts };
  return { input, dependencies, read: () => readOpportunityDetail(input, dependencies) };
}

describe("authorized Opportunity detail", () => {
  it("projects only the authorized public-facing fields and binds both dependency calls", async () => {
    const { read, dependencies } = setup();
    expect(await read()).toEqual({ outcome: "FOUND", opportunity: {
      id: opportunityId, type: "internship", title: "Placement", description: "Description", providerName: "Provider", eligibility: "Students",
      deadline: candidate.opportunity.deadline, applicationMethod: "Online", applicationUrl: "https://example.org/apply", state: "active",
    } });
    expect(dependencies.findCandidate).toHaveBeenCalledWith(tenantId, opportunityId);
    expect(dependencies.findMembershipAudienceFacts).toHaveBeenCalledWith(tenantId, membershipId);
  });
  it.each(["draft", "suspended", "under_review"] as const)("hides %s even if returned by a repository", async lifecycle => {
    const { read, dependencies } = setup({ ...candidate, opportunity: { ...candidate.opportunity, lifecycle } });
    expect(await read()).toEqual({ outcome: "NOT_FOUND" });
    expect(dependencies.findMembershipAudienceFacts).not.toHaveBeenCalled();
  });
  it("retains expired detail at the exact deadline", async () => {
    const { read } = setup({ ...candidate, readAt: candidate.opportunity.deadline });
    expect(await read()).toMatchObject({ outcome: "FOUND", opportunity: { state: "expired" } });
  });
  it("retains explicitly expired detail", async () => {
    const { read } = setup({ ...candidate, opportunity: { ...candidate.opportunity, lifecycle: "expired" } });
    expect(await read()).toMatchObject({ outcome: "FOUND", opportunity: { state: "expired" } });
  });
  it.each([
    { tenantId: otherId }, { id: otherId }, { version: 0 }, { publishAt: null }, { publishAt: new Date("invalid") },
    { publishAt: new Date("2026-12-17T12:00:00Z") }, { deadline: new Date("2026-12-15T00:00:00Z") },
    { applicationUrl: "http://example.org" }, { audienceMode: "entire_tenant" as const },
  ])("rejects malformed or mismatched resource %j", async fields => {
    const { read, dependencies } = setup({ ...candidate, opportunity: { ...candidate.opportunity, ...fields } });
    expect(await read()).toEqual({ outcome: "NOT_FOUND" });
    expect(dependencies.findMembershipAudienceFacts).not.toHaveBeenCalled();
  });
  it.each([{ tenantId: otherId }, { publicationId: otherId }, { groups: [] }])("rejects mismatched audience %j", async fields => {
    const { read } = setup({ ...candidate, audience: { ...candidate.audience, ...fields } });
    expect(await read()).toEqual({ outcome: "NOT_FOUND" });
  });
  it.each([null, { ...facts, membershipId: otherId }, { ...facts, tenantId: otherId },
    { ...facts, campus: { value: otherId, provenance: "institution_verified" as const } },
    { ...facts, campus: { value: campusId, provenance: "self_declared" as const } }])("rejects missing, foreign or ineligible membership facts %j", async audienceFacts => {
    const { read } = setup(candidate, audienceFacts);
    expect(await read()).toEqual({ outcome: "NOT_FOUND" });
  });
  it("rejects anonymous member-only access before resolving targeting", async () => {
    const { input, dependencies } = setup();
    expect(await readOpportunityDetail({ ...input, viewer: { kind: "anonymous", tenantId } }, dependencies)).toEqual({ outcome: "NOT_FOUND" });
    expect(dependencies.findMembershipAudienceFacts).not.toHaveBeenCalled();
  });
  it("honors canonical verified-member assurance without inventing another requirement", async () => {
    const { input, dependencies } = setup({ ...candidate, opportunity: { ...candidate.opportunity, visibility: "VERIFIED_MEMBERS" } });
    expect(await readOpportunityDetail({ ...input, viewer: { ...viewer, context: { ...viewer.context, assuranceLevel: "L1" } } }, dependencies)).toEqual({ outcome: "NOT_FOUND" });
    expect(dependencies.findMembershipAudienceFacts).not.toHaveBeenCalled();
  });
  it("allows entire-tenant public detail only when public exposure is permitted", async () => {
    const { input, dependencies } = setup({ ...candidate, opportunity: { ...candidate.opportunity, visibility: "PUBLIC", audienceMode: "entire_tenant" }, audience: { ...candidate.audience, mode: "entire_tenant", groups: [] } });
    const anonymous: ResourceReadViewer = { kind: "anonymous", tenantId };
    expect(await readOpportunityDetail({ ...input, viewer: anonymous }, dependencies)).toMatchObject({ outcome: "FOUND" });
    expect(await readOpportunityDetail({ ...input, viewer: anonymous, tenantFacts: { ...tenantFacts, publicSurfacePermitted: false } }, dependencies)).toEqual({ outcome: "NOT_FOUND" });
    expect(dependencies.findMembershipAudienceFacts).not.toHaveBeenCalled();
  });
  it("rejects cross-tenant viewer and missing candidate", async () => {
    const { input, dependencies, read } = setup(null);
    expect(await readOpportunityDetail({ ...input, viewer: { kind: "anonymous", tenantId: otherId } }, dependencies)).toEqual({ outcome: "NOT_FOUND" });
    expect(dependencies.findCandidate).not.toHaveBeenCalled();
    expect(await read()).toEqual({ outcome: "NOT_FOUND" });
  });
});

describe("authorized active Opportunity collection", () => {
  const scope = { tenantId, viewer, tenantFacts };
  const boundary = { tenantId, id: otherId, deadline: "2026-12-17T23:00:00.000001Z" };
  const ordinary: OpportunityReadRecord = {
    ...candidate, opportunity: { ...candidate.opportunity, id: otherId, audienceMode: "entire_tenant", title: "Open placement" },
    audience: { ...candidate.audience, publicationId: otherId, mode: "entire_tenant", groups: [] },
  };
  it("scans empty pages and projects only eligible active summaries without cursor leakage", async () => {
    const readPage = vi.fn().mockResolvedValueOnce({ records: [], next: boundary })
      .mockResolvedValueOnce({ records: [candidate, ordinary, candidate], next: null });
    const findMembershipAudienceFacts = vi.fn().mockResolvedValue(facts);
    expect(await readActiveOpportunityCollection(scope, { readPage, findMembershipAudienceFacts })).toEqual({
      outcome: "FOUND", complete: true, opportunities: [
        { id: opportunityId, type: "internship", title: "Placement", providerName: "Provider", deadline: candidate.opportunity.deadline, state: "active" },
        { id: otherId, type: "internship", title: "Open placement", providerName: "Provider", deadline: ordinary.opportunity.deadline, state: "active" },
      ],
    });
    expect(readPage).toHaveBeenNthCalledWith(1, tenantId, 50, undefined);
    expect(readPage).toHaveBeenNthCalledWith(2, tenantId, 50, boundary);
    expect(findMembershipAudienceFacts).toHaveBeenCalledExactlyOnceWith(tenantId, membershipId);
  });
  it("skips audience-ineligible candidates and does not lose later eligible records", async () => {
    const readPage = vi.fn().mockResolvedValueOnce({ records: [candidate], next: boundary })
      .mockResolvedValueOnce({ records: [ordinary], next: null });
    const findMembershipAudienceFacts = vi.fn().mockResolvedValue({ ...facts, membershipId: otherId });
    expect(await readActiveOpportunityCollection(scope, { readPage, findMembershipAudienceFacts })).toEqual({
      outcome: "FOUND", complete: true, opportunities: [expect.objectContaining({ id: otherId })],
    });
  });
  it("rejects expired, hidden and foreign candidates", async () => {
    const readPage = vi.fn().mockResolvedValue({ records: [
      { ...candidate, opportunity: { ...candidate.opportunity, tenantId: otherId } },
      { ...ordinary, opportunity: { ...ordinary.opportunity, lifecycle: "suspended" } },
      { ...candidate, readAt: candidate.opportunity.deadline },
    ], next: null });
    expect(await readActiveOpportunityCollection(scope, { readPage, findMembershipAudienceFacts: vi.fn().mockResolvedValue(facts) })).toEqual({ outcome: "FOUND", complete: true, opportunities: [] });
  });
  it("does not fetch membership facts for unrestricted records", async () => {
    const readPage = vi.fn().mockResolvedValue({ records: [ordinary], next: null });
    const findMembershipAudienceFacts = vi.fn();
    expect(await readActiveOpportunityCollection(scope, { readPage, findMembershipAudienceFacts })).toMatchObject({ outcome: "FOUND", complete: true, opportunities: [expect.objectContaining({ id: otherId })] });
    expect(findMembershipAudienceFacts).not.toHaveBeenCalled();
  });
  it("denies cross-tenant scope before I/O and rejects foreign continuation", async () => {
    const readPage = vi.fn().mockResolvedValue({ records: [], next: { ...boundary, tenantId: otherId } });
    const dependencies = { readPage, findMembershipAudienceFacts: vi.fn() };
    expect(await readActiveOpportunityCollection({ ...scope, tenantId: otherId }, dependencies)).toEqual({ outcome: "NOT_FOUND" });
    expect(readPage).not.toHaveBeenCalled();
    expect(await readActiveOpportunityCollection(scope, dependencies)).toEqual({ outcome: "NOT_FOUND" });
  });
  it("marks budget exhaustion explicitly and does not disclose the continuation", async () => {
    let index = 0;
    const readPage = vi.fn().mockImplementation(async () => ({ records: [], next: { ...boundary, deadline: "2026-12-17T23:00:00." + String(++index).padStart(6, "0") + "Z" } }));
    expect(await readActiveOpportunityCollection(scope, { readPage, findMembershipAudienceFacts: vi.fn() })).toEqual({ outcome: "FOUND", complete: false, opportunities: [] });
    expect(readPage).toHaveBeenCalledTimes(10);
  });
  it("stops a repeated continuation", async () => {
    const readPage = vi.fn().mockResolvedValue({ records: [], next: boundary });
    expect(await readActiveOpportunityCollection(scope, { readPage, findMembershipAudienceFacts: vi.fn() })).toEqual({ outcome: "FOUND", complete: false, opportunities: [] });
    expect(readPage).toHaveBeenCalledTimes(2);
  });
});

describe("visible Opportunity keyset pages",()=>{
  const scope={tenantId,viewer,tenantFacts};
  const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
  const visible=(n:number):OpportunityReadRecord=>({...candidate,opportunity:{...candidate.opportunity,id:id(n)},audience:{...candidate.audience,publicationId:id(n)}});
  const cursor=(n:number)=>({tenantId,id:id(n),deadline:"2026-12-18T00:00:00.000001Z"});
  const deps=()=>({findCandidate:vi.fn().mockResolvedValue(candidate),resolveBoundary:vi.fn(),readPage:vi.fn(),findMembershipAudienceFacts:vi.fn().mockResolvedValue(facts)});
  it("only emits the last of 20 authorized items, not the raw scanned boundary or ineligible candidate",async()=>{
    const d=deps(),items=Array.from({length:21},(_,i)=>visible(i+1));
    const hidden={...visible(99),audience:{...visible(99).audience,groups:[{dimension:"campus" as const,provenancePolicy:"authoritative_only" as const,campusIds:[otherId]}]}};
    d.readPage.mockResolvedValue({records:[hidden,...items],next:cursor(999)});
    const result=await readActiveOpportunityCollection({...scope,page:{afterId:null}},d);
    expect(result).toMatchObject({outcome:"FOUND",complete:true,nextAfterId:id(20)});
    if(result.outcome==="FOUND")expect(result.opportunities.map(item=>item.id)).toEqual(items.slice(0,20).map(record=>record.opportunity.id));
    expect(d.findMembershipAudienceFacts).toHaveBeenCalledExactlyOnceWith(tenantId,membershipId);
    expect(d.readPage).toHaveBeenCalledExactlyOnceWith(tenantId,40,undefined,expect.objectContaining({audienceFacts:facts}));
    expect(JSON.stringify(result)).not.toContain(id(999));expect(JSON.stringify(result)).not.toContain(id(99));
  });
  it("reauthorizes the anchor before resolving its exact current version and refuses unavailable anchors",async()=>{
    const d=deps();d.findCandidate.mockResolvedValue(visible(7));d.resolveBoundary.mockResolvedValue(cursor(7));d.readPage.mockResolvedValue({records:[visible(8)],next:null});
    expect(await readActiveOpportunityCollection({...scope,page:{afterId:id(7)}},d)).toMatchObject({outcome:"FOUND",complete:true,nextAfterId:null,opportunities:[{id:id(8)}]});
    expect(d.resolveBoundary).toHaveBeenCalledWith(tenantId,id(7),1);
    expect(d.readPage).toHaveBeenCalledWith(tenantId,40,cursor(7),expect.anything());
    for(const unavailable of [null,{...visible(7),opportunity:{...visible(7).opportunity,tenantId:otherId}},{...visible(7),readAt:candidate.opportunity.deadline},{...visible(7),audience:{...visible(7).audience,groups:[{dimension:"campus",provenancePolicy:"authoritative_only",campusIds:[otherId]}]}}]){
      const next=deps();next.findCandidate.mockResolvedValue(unavailable);
      expect(await readActiveOpportunityCollection({...scope,page:{afterId:id(7)}},next)).toEqual({outcome:"NOT_FOUND"});
      expect(next.resolveBoundary).not.toHaveBeenCalled();expect(next.readPage).not.toHaveBeenCalled();
    }
  });
  it("walks backwards with exact current authorized anchor and returns ascending, 20 plus lookahead",async()=>{
    const d=deps();d.findCandidate.mockResolvedValue(visible(42));d.resolveBoundary.mockResolvedValue(cursor(42));
    const descending=Array.from({length:21},(_,i)=>visible(41-i));
    d.readPage.mockResolvedValue({records:descending,next:cursor(21)});
    const result=await readActiveOpportunityCollection({...scope,page:{afterId:null,beforeId:id(42),includePrevious:true,filter:{type:"internship",terms:["placement"]}}},d);
    expect(result).toMatchObject({outcome:"FOUND",complete:true,nextAfterId:id(41),previousBeforeId:id(22)});
    if(result.outcome==="FOUND")expect(result.opportunities.map(item=>item.id)).toEqual(Array.from({length:20},(_,i)=>id(i+22)));
    expect(d.readPage).toHaveBeenCalledExactlyOnceWith(tenantId,40,cursor(42),expect.objectContaining({reverse:true,board:{type:"internship",terms:["placement"]}}));
    expect(d.findMembershipAudienceFacts).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(result)).not.toContain(id(21));
  });
  it("returns a real first page on reverse, rejects two anchors and previous outside ordinary mode",async()=>{
    const d=deps();d.findCandidate.mockResolvedValue(visible(21));d.resolveBoundary.mockResolvedValue(cursor(21));
    d.readPage.mockResolvedValue({records:Array.from({length:20},(_,i)=>visible(20-i)),next:null});
    const result=await readActiveOpportunityCollection({...scope,page:{afterId:null,beforeId:id(21),includePrevious:true}},d);
    expect(result).toMatchObject({outcome:"FOUND",complete:true,nextAfterId:id(20)});
    expect(result).not.toHaveProperty("previousBeforeId");
    for(const page of [{afterId:id(7),beforeId:id(21),includePrevious:true as const},{afterId:null,beforeId:id(21)}]){
      d.readPage.mockClear();
      expect(await readActiveOpportunityCollection({...scope,page},d)).toEqual({outcome:"NOT_FOUND"});
      expect(d.readPage).not.toHaveBeenCalled();
    }
  });
  it("labels an exhausted work budget without leaking any raw continuation",async()=>{
    const d=deps();let i=100;d.readPage.mockImplementation(async()=>({records:[],next:cursor(i++)}));
    expect(await readActiveOpportunityCollection({...scope,page:{afterId:null}},d)).toEqual({outcome:"FOUND",complete:false,nextAfterId:null,opportunities:[]});
    expect(d.readPage).toHaveBeenCalledTimes(4);
  });
});

describe("exact hosted Opportunity type and keyword boundary",()=>{
  const filter={type:"internship" as const,terms:["placement"]};
  it("sends the full constrained filter to the SQL candidate reader",async()=>{
    const readPage=vi.fn(async()=>({records:[],next:null}));
    const findCandidate=vi.fn(async()=>null);
    const resolveBoundary=vi.fn(async()=>null);
    await expect(readActiveOpportunityCollection({tenantId,viewer,tenantFacts,page:{afterId:null,filter}},{readPage,findCandidate,resolveBoundary,findMembershipAudienceFacts:async()=>facts}))
      .resolves.toMatchObject({outcome:"FOUND",opportunities:[],nextAfterId:null});
    expect(readPage).toHaveBeenCalledWith(tenantId,40,undefined,expect.objectContaining({board:filter}));
  });
  it("does not advance from a visible anchor outside the current filters",async()=>{
    const readPage=vi.fn(async()=>({records:[],next:null}));
    const findCandidate=vi.fn(async()=>candidate);
    const resolveBoundary=vi.fn(async()=>null);
    await expect(readActiveOpportunityCollection({tenantId,viewer,tenantFacts,page:{afterId:opportunityId,filter:{type:"scholarship",terms:[]}}},{readPage,findCandidate,resolveBoundary,findMembershipAudienceFacts:async()=>facts}))
      .resolves.toEqual({outcome:"NOT_FOUND"});
    expect(resolveBoundary).not.toHaveBeenCalled();
    expect(readPage).not.toHaveBeenCalled();
  });
});
