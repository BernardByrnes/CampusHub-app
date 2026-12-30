import { describe, expect, it, vi } from "vitest";
import { readStudentOpportunities, readHostedOpportunityHomePreview, readOrdinaryOpportunityBoard, readOrdinaryOpportunityBoardAction } from "./read-student-opportunities";
import type { StudentHomeContextResult } from "@/server/context/student-home-context";

vi.mock("@/server/config/env",()=>({getServerEnv:()=>({CAMPUSHUB_AUTH_URL:"http://127.0.0.1:4321"})}));
const hostedMode=vi.hoisted(()=>({enabled:false}));
vi.mock("./local-hosted-opportunity-mode",()=>({isLocalHostedOpportunityReadMode:()=>hostedMode.enabled}));

const tenantId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const membershipId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const opportunityId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const otherId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ready = {
  status: "READY",
  tenantSlug: "campus-a",
  request: {
    context: { tenantId, membershipId, identitySubjectId: "synthetic-user", tenantStatus: "active", membershipStatus: "verified", assuranceLevel: "L1" },
    tenantFacts: { tenantId, tenantStatus: "active", publicSurfacePermitted: false, onLeaveReadEnabled: false, alumniPublicReadEnabled: false },
    tenantDisplayName: "Campus A",
    tenantTimezone: "Africa/Kampala",
  },
} satisfies StudentHomeContextResult;
function setup(access: StudentHomeContextResult = ready) {
  const resolveContext = vi.fn().mockResolvedValue(access);
  const collection = vi.fn().mockResolvedValue({ outcome: "FOUND", opportunities: [], complete: false });
  const detail = vi.fn().mockResolvedValue({ outcome: "NOT_FOUND" });
  const createReaders = vi.fn().mockResolvedValue({ collection, detail });
  return { resolveContext, createReaders, collection, detail };
}
describe("student Opportunity runtime composition", () => {
  it.each(["AUTH_REQUIRED", "SELECTION_REQUIRED", "DENIED", "UNAVAILABLE"] as const)("stops at %s without creating readers", async status => {
    const deps = setup({ status });
    expect(await readStudentOpportunities({}, deps)).toEqual({ status });
    expect(deps.createReaders).not.toHaveBeenCalled();
  });
  it("binds ordinary Home to a bounded first page and retains incomplete status", async () => {
    const deps = setup();
    deps.collection.mockResolvedValue({ outcome: "FOUND", opportunities: [], complete: false, nextAfterId: null });
    expect(await readStudentOpportunities({ expectedTenantSlug: "campus-a" }, deps)).toEqual({
      status: "COLLECTION", tenantSlug: "campus-a", tenantDisplayName: "Campus A", tenantTimezone: "Africa/Kampala", opportunities: [], complete: false,
    });
    expect(deps.resolveContext).toHaveBeenCalledWith({ mode: "current", expectedTenantSlug: "campus-a" });
    expect(deps.collection).toHaveBeenCalledExactlyOnceWith({
      tenantId, viewer: { kind: "membership", context: ready.request.context }, tenantFacts: ready.request.tenantFacts,
      page: { afterId: null },
    });
    expect(deps.detail).not.toHaveBeenCalled();
  });
  it("does not expose a Home cursor or claim the entire collection was read when more exists", async () => {
    const deps = setup();
    const item = { id: opportunityId, title: "Fictional placement", state: "active" };
    deps.collection.mockResolvedValue({ outcome: "FOUND", opportunities: [item], complete: true, nextAfterId: opportunityId });

    expect(await readStudentOpportunities({ expectedTenantSlug: "campus-a" }, deps)).toEqual({
      status: "COLLECTION", tenantSlug: "campus-a", tenantDisplayName: "Campus A", tenantTimezone: "Africa/Kampala",
      opportunities: [item], complete: false,
    });
    expect(await readStudentOpportunities({ expectedTenantSlug: "campus-a", page: { afterId: null } }, deps)).toMatchObject({
      status: "COLLECTION", complete: true, pagination: { afterId: null, nextAfterId: opportunityId },
    });
  });
  it("does not accept an unpaged reader response for the bounded first page", async () => {
    const deps = setup();
    deps.collection.mockResolvedValue({ outcome: "FOUND", opportunities: [], complete: true });
    expect(await readStudentOpportunities({ expectedTenantSlug: "campus-a" }, deps)).toEqual({ status: "UNAVAILABLE" });
    expect(deps.collection).toHaveBeenCalledOnce();
  });
  it("does not use client authority claims or forged Tenant hints", async () => {
    const deps = setup();
    expect(await readStudentOpportunities({ expectedTenantSlug: "campus-b" }, deps)).toEqual({ status: "DENIED" });
    expect(deps.createReaders).not.toHaveBeenCalled();
  });
  it.each([{ tenantId: otherId }, { tenantStatus: "suspended" as const }, { membershipStatus: "suspended" as const }, { membershipId: "bad" }])("denies mismatched or inactive context %j", async fields => {
    const deps = setup({ ...ready, request: { ...ready.request, context: { ...ready.request.context, ...fields } } });
    expect(await readStudentOpportunities({}, deps)).toEqual({ status: "DENIED" });
    expect(deps.createReaders).not.toHaveBeenCalled();
  });
  it("rejects invalid detail ID without creating readers", async () => {
    const deps = setup();
    expect(await readStudentOpportunities({ opportunityId: "bad" }, deps)).toEqual({ status: "NOT_FOUND" });
    expect(deps.createReaders).not.toHaveBeenCalled();
  });
  it("passes exact requested ID and scope, never returns a mismatched detail", async () => {
    const deps = setup();
    deps.detail.mockResolvedValue({ outcome: "FOUND", opportunity: { id: otherId } });
    expect(await readStudentOpportunities({ opportunityId }, deps)).toEqual({ status: "NOT_FOUND" });
    expect(deps.detail).toHaveBeenCalledExactlyOnceWith({ tenantId, opportunityId, viewer: { kind: "membership", context: ready.request.context }, tenantFacts: ready.request.tenantFacts });
    expect(deps.collection).not.toHaveBeenCalled();
  });
  it("returns authorized detail without forwarding trusted context", async () => {
    const deps = setup();
    const opportunity = { id: opportunityId, title: "Placement", state: "expired" };
    deps.detail.mockResolvedValue({ outcome: "FOUND", opportunity });
    expect(await readStudentOpportunities({ opportunityId }, deps)).toEqual({
      status: "DETAIL", tenantSlug: "campus-a", tenantDisplayName: "Campus A", tenantTimezone: "Africa/Kampala", opportunity,
    });
  });
  it("fails closed on repository errors", async () => {
    const deps = setup();
    deps.collection.mockRejectedValue(new Error("internal details"));
    expect(await readStudentOpportunities({}, deps)).toEqual({ status: "UNAVAILABLE" });
  });
});

it("binds page scope after authentication and refuses malformed or unresolved visible anchors",async()=>{
  const deps=setup();
  expect(await readStudentOpportunities({page:{afterId:[opportunityId]}},deps)).toMatchObject({status:"INVALID_PAGE",tenantSlug:"campus-a"});
  expect(deps.createReaders).not.toHaveBeenCalled();
  deps.collection.mockResolvedValueOnce({outcome:"FOUND",opportunities:[],complete:true,nextAfterId:null});
  expect(await readStudentOpportunities({page:{afterId:opportunityId}},deps)).toMatchObject({status:"COLLECTION",pagination:{afterId:opportunityId,nextAfterId:null}});
  expect(deps.collection).toHaveBeenCalledWith(expect.objectContaining({tenantId,page:{afterId:opportunityId}}));
  deps.collection.mockResolvedValueOnce({outcome:"NOT_FOUND"});
  expect(await readStudentOpportunities({page:{afterId:opportunityId}},deps)).toMatchObject({status:"INVALID_PAGE"});
});

describe("local-only learner Opportunity reads",()=>{
  it("uses fresh hosted context, binds type plus text to the collection, and never calls the other reader",async()=>{
    hostedMode.enabled=true;
    try{
      const deps=setup();
      deps.collection.mockResolvedValue({outcome:"FOUND",opportunities:[],complete:true,nextAfterId:null});
      const result=await readStudentOpportunities({expectedTenantSlug:"campus-a",page:{afterId:null,type:"scholarship",keyword:"campus lab"}},deps);
      expect(result).toMatchObject({status:"COLLECTION",hostedReadOnly:true,pagination:{afterId:null,nextAfterId:null}});
      expect(deps.resolveContext).toHaveBeenCalledExactlyOnceWith({mode:"current",expectedTenantSlug:"campus-a"},undefined,{localHostedReadOnly:true});
      expect(deps.collection).toHaveBeenCalledWith(expect.objectContaining({page:{afterId:null,filter:{type:"scholarship",terms:["campus","lab"]}}}));
      expect(deps.detail).not.toHaveBeenCalled();
    }finally{hostedMode.enabled=false;}
  });
  it("redacts fictional application information even after authorizing the detail",async()=>{
    hostedMode.enabled=true;
    try{
      const deps=setup();
      deps.detail.mockResolvedValue({outcome:"FOUND",opportunity:{id:opportunityId,type:"internship",title:"Practice role",applicationUrl:"https://example.invalid/apply",applicationMethod:"Use an external form",state:"active"}});
      const result=await readStudentOpportunities({opportunityId},deps);
      expect(result).toMatchObject({status:"DETAIL",hostedReadOnly:true,opportunity:{id:opportunityId,title:"Practice role"}});
      expect(JSON.stringify(result)).not.toContain("application");
    }finally{hostedMode.enabled=false;}
  });
  it("does not run a server-wide text search when the exact mode is disabled",async()=>{
    const deps=setup();
    expect(await readStudentOpportunities({page:{afterId:null,keyword:"campus"}},deps)).toMatchObject({status:"DENIED"});
    expect(deps.createReaders).not.toHaveBeenCalled();
  });
});

it("reads one Home preview only from same fresh trusted learner request, no second auth",async()=>{
 const d=setup(),facts={findMembershipAudienceFactsByIdForTenant:vi.fn().mockResolvedValue(null)};
 const req={...ready.request,sameRequestAudienceReader:facts};
 const active={id:opportunityId,title:"Fictional opportunity",state:"active"};
 d.collection.mockResolvedValue({outcome:"FOUND",opportunities:[active],complete:true,nextAfterId:null});
 hostedMode.enabled=true;
 try{
  expect(await readHostedOpportunityHomePreview(req,d.createReaders)).toEqual(active);
  expect(d.createReaders).toHaveBeenCalledExactlyOnceWith(facts);
  expect(d.collection).toHaveBeenCalledExactlyOnceWith({tenantId,viewer:{kind:"membership",context:req.context},tenantFacts:req.tenantFacts,page:{afterId:null}});
  expect(d.resolveContext).not.toHaveBeenCalled();
  d.createReaders.mockClear();
  expect(await readHostedOpportunityHomePreview({...req,context:{...req.context,membershipStatus:"suspended"}},d.createReaders)).toBeNull();
  expect(await readHostedOpportunityHomePreview({...req,context:{...req.context,tenantId:otherId}},d.createReaders)).toBeNull();
  expect(await readHostedOpportunityHomePreview(ready.request,d.createReaders)).toBeNull();
  expect(d.createReaders).not.toHaveBeenCalled();
 }finally{hostedMode.enabled=false}
 expect(await readHostedOpportunityHomePreview(req,d.createReaders)).toBeNull();
});

describe("ordinary DB board",()=>{
  const page={type:"scholarship",keyword:"  Campus  LAB ",afterId:null,beforeId:null};
  const headers=()=>new Headers({host:"127.0.0.1:4321",origin:"http://127.0.0.1:4321"});
  function form(keyword="Campus LAB"){const f=new FormData;f.set("type","scholarship");f.set("keyword",keyword);return f;}
  it("passes the whole-board normalized filters and reverse option after fresh scope",async()=>{
    const d=setup();
    d.collection.mockResolvedValue({outcome:"FOUND",opportunities:[],complete:true,nextAfterId:null,previousBeforeId:null});
    expect(await readOrdinaryOpportunityBoard({expectedTenantSlug:"campus-a",page},d)).toMatchObject({status:"COLLECTION",pagination:{afterId:null,beforeId:null,nextAfterId:null,previousBeforeId:null}});
    expect(d.resolveContext).toHaveBeenCalledExactlyOnceWith({mode:"current",expectedTenantSlug:"campus-a"});
    expect(d.collection).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({tenantId,page:{afterId:null,filter:{type:"scholarship",terms:["campus","lab"]},includePrevious:true}}));
    expect(await readOrdinaryOpportunityBoardAction(headers(),"campus-a",form(),d)).toEqual({filters:{type:"scholarship",keyword:"campus lab",afterId:null,beforeId:null},items:[],complete:true,next:null,previous:null});
  });
  it("revalidates the selected tenant and rejects malformed input before reading",async()=>{
    const d=setup();const bad=form();bad.set("tenant","campus-b");
    expect(await readOrdinaryOpportunityBoardAction(headers(),"campus-a",bad,d)).toEqual({message:"invalid"});
    expect(await readOrdinaryOpportunityBoardAction(new Headers(),"campus-a",form(),d)).toBeNull();
    expect(await readOrdinaryOpportunityBoardAction(headers(),"campus-b",form(),d)).toBeNull();
    expect(await readOrdinaryOpportunityBoard({page:{...page,afterId:opportunityId,beforeId:otherId}},d)).toMatchObject({status:"INVALID_PAGE"});
    expect(d.createReaders).not.toHaveBeenCalled();
  });
  it.each(["AUTH_REQUIRED","SELECTION_REQUIRED","DENIED","UNAVAILABLE"] as const)("denies all new page reads when fresh context is %s",async status=>{
    const d=setup({status});
    expect(await readOrdinaryOpportunityBoardAction(headers(),"campus-a",form(),d)).toBeNull();
    expect(d.createReaders).not.toHaveBeenCalled();
  });
  it("does not extend hosted admission, and withholds a changed anchor",async()=>{
    const d=setup();
    hostedMode.enabled=true;
    try{
      expect(await readOrdinaryOpportunityBoard({page},d)).toEqual({status:"DENIED"});
      expect(await readOrdinaryOpportunityBoardAction(headers(),"campus-a",form(),d)).toBeNull();
      expect(d.resolveContext).not.toHaveBeenCalled();
    }finally{hostedMode.enabled=false;}
    const f=form();f.set("direction","previous");f.set("anchor",opportunityId);d.collection.mockResolvedValue({outcome:"DENIED"});
    expect(await readOrdinaryOpportunityBoardAction(headers(),"campus-a",f,d)).toEqual({message:"page_changed"});
    expect(d.collection).toHaveBeenCalledWith(expect.objectContaining({page:{afterId:null,beforeId:opportunityId,filter:{type:"scholarship",terms:["campus","lab"]},includePrevious:true}}));
  });
});
