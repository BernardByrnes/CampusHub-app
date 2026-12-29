import { beforeEach,describe,expect,it,vi } from "vitest";
vi.mock("server-only",()=>({}));
const selected={tenantId:"a0000000-0000-4000-8000-000000000001",membershipId:"a0000000-0000-4000-8000-000000000002",identitySubjectId:"fictional-subject",tenantStatus:"active",membershipStatus:"verified",assuranceLevel:"L1"};
const state=vi.hoisted(()=>({hosted:null as null|{mode:"local"|"remote";learnerReadOnly?:true},access:null as unknown,resolve:vi.fn(),member:vi.fn(),facts:vi.fn(),joined:vi.fn(),campus:vi.fn(),auth:vi.fn(),xp:vi.fn(),fixture:vi.fn(),affiliation:vi.fn()}));
vi.mock("next/headers",()=>({headers:vi.fn()}));
vi.mock("@/server/repositories/own-xp-summary-repository",()=>({readOwnXpSummaryReadOnly:state.xp}));
vi.mock("@/server/auth/auth",()=>({getAuth:state.auth}));
vi.mock("@/server/config/env",()=>({getServerEnv:()=>({})}));
vi.mock("@/server/config/hosted-read-proof-contract",()=>({readHostedStudentProofContract:()=>state.hosted}));
vi.mock("@/server/context/student-home-context",()=>({resolveStudentHomeContext:state.resolve}));
vi.mock("@/server/repositories/membership-repository",()=>({DrizzleMembershipRepository:class {findMembershipByIdForTenant=state.member;findMembershipAudienceFactsByIdForTenant=state.facts;findOwnMembershipCampusProfile=state.joined;}}));
vi.mock("@/server/db/client",()=>({db:{select:()=>({from:()=>({where:()=>({limit:state.campus})})})}}));
vi.mock("./local-profile-fixture",()=>({localProfileFixture:state.fixture}));
vi.mock("./local-affiliation-fixture",()=>({localAffiliationFixture:state.affiliation}));
import { readLocalOwnProfile, readOwnProfileRequest } from "./read-local-own-profile";
function ready(context=selected){return {status:"READY",tenantSlug:"alpha-fictional",request:{tenantDisplayName:"Fictional Alpha",context}};}
function member(changes:Record<string,unknown>={}){return {id:selected.membershipId,tenantId:selected.tenantId,identitySubjectId:selected.identitySubjectId,lifecycle:"verified",assuranceLevel:"L1",...changes};}
function facts(changes:Record<string,unknown>={}){return {tenantId:selected.tenantId,membershipId:selected.membershipId,campus:{value:"a0000000-0000-4000-8000-000000000003",provenance:"institution_verified"},academicYear:{value:null,provenance:"optional"},...changes};}
beforeEach(()=>{
 vi.resetAllMocks();state.hosted=null;state.fixture.mockReturnValue(null);state.affiliation.mockReturnValue(null);
 state.resolve.mockResolvedValue(ready());state.member.mockResolvedValue(member());state.facts.mockResolvedValue(facts());state.campus.mockResolvedValue([{label:"Fictional Alpha Campus"}]);state.joined.mockResolvedValue({membership:member(),facts:facts(),campusLabel:"Fictional Alpha Campus"});
});
describe("explicit fictional hosted own-profile projection",()=>{
 it.each(["local","remote"] as const)("returns only the current own verified membership in %s proof without enabling profile updates or appearance scope",async mode=>{
   state.hosted={mode};
   const result=await readLocalOwnProfile("alpha-fictional");
   expect(result).toEqual({tenantSlug:"alpha-fictional",university:"Fictional Alpha",membershipState:"Current membership · Verified status",assurance:{label:expect.any(String),description:"Affiliation is not proof of student identity."},campus:{value:"Fictional Alpha Campus",provenance:"Confirmed by your university"},year:{value:"Not provided",provenance:"Not provided"}});
   expect(state.resolve).toHaveBeenCalledWith({mode:"current",expectedTenantSlug:"alpha-fictional"},undefined,{localHostedReadOnly:true,profileAppearance:true});
   expect(state.joined).toHaveBeenCalledExactlyOnceWith(selected.tenantId,selected.membershipId,selected.identitySubjectId);
     expect(state.member).not.toHaveBeenCalled();expect(state.facts).not.toHaveBeenCalled();expect(state.campus).not.toHaveBeenCalled();
   expect(state.auth).not.toHaveBeenCalled();
 });
 it("does not read without an admitted fixture or hosted contract",async()=>{
   expect(await readLocalOwnProfile("alpha-fictional")).toBeNull();expect(state.resolve).not.toHaveBeenCalled();expect(state.member).not.toHaveBeenCalled();
 });
 it.each(["AUTH_REQUIRED","SELECTION_REQUIRED","DENIED","UNAVAILABLE"])("does not read profile facts when context is %s",async status=>{
   state.hosted={mode:"remote"};state.resolve.mockResolvedValue({status});
   expect(await readLocalOwnProfile("alpha-fictional")).toBeNull();
   expect(state.member).not.toHaveBeenCalled();expect(state.joined).not.toHaveBeenCalled();expect(state.campus).not.toHaveBeenCalled();
 });
 it.each([{tenantId:"other"},{identitySubjectId:"other"},{lifecycle:"on_leave"},{assuranceLevel:"L2"}])("fails closed on inconsistent current membership %o",async changes=>{
   state.hosted={mode:"remote"};state.joined.mockResolvedValue({membership:member(changes),facts:facts(),campusLabel:"Own campus"});
   expect(await readLocalOwnProfile("alpha-fictional")).toBeNull();expect(state.facts).not.toHaveBeenCalled();
 });
 it("requires the selected tenant argument to match the resolved current context",async()=>{
   state.hosted={mode:"remote"};expect(await readLocalOwnProfile("beta-fictional")).toBeNull();expect(state.member).not.toHaveBeenCalled();
 });
 it("rejects half-configured local fixture alongside hosted mode",async()=>{
   state.hosted={mode:"local"};state.fixture.mockReturnValue({plans:[]});
   expect(await readLocalOwnProfile("alpha-fictional")).toBeNull();expect(state.member).not.toHaveBeenCalled();
 });
 it("does not expose an unknown campus or a mismatched facts record",async()=>{
   state.hosted={mode:"remote"};state.joined.mockResolvedValueOnce({membership:member(),facts:facts({membershipId:"other"}),campusLabel:"Own campus"});
   expect(await readLocalOwnProfile("alpha-fictional")).toBeNull();expect(state.campus).not.toHaveBeenCalled();
   state.joined.mockResolvedValue(null);expect(await readLocalOwnProfile("alpha-fictional")).toBeNull();
 });
});

 it("single fresh hosted route request returns resolution status and own projection, no duplicate proof",async()=>{state.hosted={mode:"remote"};const result=await readOwnProfileRequest("alpha-fictional");expect(result).toMatchObject({status:"READY",profile:{tenantSlug:"alpha-fictional",university:"Fictional Alpha"}});expect(state.resolve).toHaveBeenCalledOnce();expect(state.joined).toHaveBeenCalledOnce();state.resolve.mockResolvedValueOnce({status:"AUTH_REQUIRED"});expect(await readOwnProfileRequest("alpha-fictional")).toEqual({status:"AUTH_REQUIRED"});expect(state.joined).toHaveBeenCalledOnce()});

it("admits only the opaque same-request appearance scope with unchanged fictional membership reads",async()=>{
 state.hosted={mode:"remote"};state.resolve.mockResolvedValue({...ready(),profilePresetScope:"b".repeat(64)});
 const result=await readLocalOwnProfile("alpha-fictional");expect(result?.presetScope).toBe("b".repeat(64));expect(state.resolve).toHaveBeenCalledOnce();expect(state.joined).toHaveBeenCalledOnce();expect(state.auth).not.toHaveBeenCalled();
 state.resolve.mockResolvedValue({...ready(),profilePresetScope:"raw-session-id"});expect(await readLocalOwnProfile("alpha-fictional")).not.toHaveProperty("presetScope");
 state.resolve.mockResolvedValue({...ready(),profilePresetScope:"b".repeat(64)});state.joined.mockResolvedValue(null);expect(await readLocalOwnProfile("alpha-fictional")).toBeNull();
});

it("only explicitly admitted local learner mode requests actual private XP; failure stays unknown",async()=>{
 const summary={totalXp:5,tenantDay:"2026-12-29",awardedToday:5,dailyCap:50,remainingToday:45,capReached:false,cappedAwardToday:false,recent:[],hasMore:false,achievements:{eventXp:true,quizXp:false}};state.hosted={mode:"local",learnerReadOnly:true};state.xp.mockResolvedValue({kind:"OWN_XP_SUMMARY",summary});
 expect(await readLocalOwnProfile("alpha-fictional")).toMatchObject({xpPreview:summary});expect(state.xp).toHaveBeenCalledExactlyOnceWith(expect.anything(),selected);expect(state.resolve).toHaveBeenCalledOnce();expect(state.auth).not.toHaveBeenCalled();
 state.xp.mockResolvedValue({kind:"UNAVAILABLE"});expect(await readLocalOwnProfile("alpha-fictional")).toMatchObject({xpPreview:null});
 state.xp.mockClear();state.hosted={mode:"remote",learnerReadOnly:true};expect(await readLocalOwnProfile("alpha-fictional")).not.toHaveProperty("xpPreview");expect(state.xp).not.toHaveBeenCalled();
 state.hosted={mode:"local",learnerReadOnly:true};state.resolve.mockResolvedValue({status:"DENIED"});expect(await readLocalOwnProfile("alpha-fictional")).toBeNull();expect(state.xp).not.toHaveBeenCalled();
});
