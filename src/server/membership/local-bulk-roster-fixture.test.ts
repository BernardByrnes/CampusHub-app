import {describe,it,expect,vi,afterEach} from "vitest";
vi.mock("server-only",()=>({}));const {getSession,mfa}=vi.hoisted(()=>({getSession:vi.fn(),mfa:vi.fn()}));
vi.mock("@/server/auth/auth",()=>({getAuth:()=>({api:{getSession}}),readCurrentMfaSession:mfa}));
import {localPendingMembershipFixture,localPendingMembershipActor} from "./local-pending-membership-fixture";
import {localRosterReviewActor} from "./local-roster-review-fixture";
import {localRosterClaimConfigured} from "./local-roster-claim-mode";
const run="0123456789abcdef",id=(n:number)=>"a0000000-0000-4000-8000-"+String(n).padStart(12,"0");
const tenants=[{id:id(30),slug:"bulk-alpha-"+run,admissionYears:[2025,2026],schedules:[]},{id:id(31),slug:"bulk-beta-"+run,admissionYears:[2025,2026],schedules:[]}];
const subjects=Array.from({length:10},(_,i)=>id(i+1)),rosterReviews=tenants.flatMap((t,i)=>subjects.slice(i*5,i*5+5).map(s=>({tenantId:t.id,tenantSlug:t.slug,applicantSubjectId:s,reviewerSubjectId:id(20+i),reviewerMembershipId:id(22+i)}))),plan={subjects,tenants,rosterReviews};
const url="postgresql://campushub_local_roster_bulk_"+run+":"+"a".repeat(64)+"@127.0.0.1:61234/campushub_local_roster_bulk_"+run+"_auth_test";
function env(){return {NODE_ENV:"development",CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP:"1",CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_TEST_INTEGRATION:"1",DATABASE_URL:url,DATABASE_MIGRATION_URL:url,CAMPUSHUB_AUTH_TEST_DATABASE_URL:url,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:61345",CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP_PLAN:JSON.stringify(plan)}}
afterEach(()=>{vi.unstubAllEnvs();getSession.mockReset();mfa.mockReset()});
describe("exact owned local bulk reviewer lane",()=>{
 it("allows only fixed five independent subjects per one distinct reviewer and tenant, claim freeze required",()=>{
  expect(localPendingMembershipFixture(env())).toMatchObject({plan,bulkEnabled:true,claimEnabled:true});
  expect(localRosterClaimConfigured(env())).toBe(true);
  const bad=[{...plan,subjects:subjects.slice(1)},{...plan,rosterReviews:rosterReviews.slice(1)},{...plan,rosterReviews:rosterReviews.map((p,i)=>i===1?{...p,applicantSubjectId:subjects[0]}:p)},{...plan,rosterReviews:rosterReviews.map((p,i)=>i===1?{...p,reviewerSubjectId:id(28)}:p)},{...plan,rosterReviews:rosterReviews.map((p,i)=>i>=5?{...p,reviewerSubjectId:id(20)}:p)},{...plan,rosterReviews:rosterReviews.map((p,i)=>i>=5?{...p,reviewerMembershipId:id(22)}:p)},{...plan,rosterReviews:rosterReviews.map((p,i)=>i<5?{...p,reviewerSubjectId:subjects[0]}:p)}];
  for(const p of bad)expect(localPendingMembershipFixture({...env(),CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP_PLAN:JSON.stringify(p)})).toBeNull();
  expect(localPendingMembershipFixture({...env(),NODE_ENV:"production"})).toBeNull();
  expect(localRosterClaimConfigured({...env(),CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP:"0"})).toBe(true);
  expect(localPendingMembershipFixture({...env(),CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP:"0"})).toBeNull();
 });
 it("requires exact current MFA reviewer, separates queue from individual action, and permits only own student pending context/receipt",async()=>{
  for(const [k,v] of Object.entries(env()))vi.stubEnv(k,v);
  const h=new Headers({host:"127.0.0.1:61345"}),current=(n:number)=>({user:{id:id(n),email:"sample@example.invalid",emailVerified:true},session:{id:id(40+n),userId:id(n)}});
  getSession.mockResolvedValue(current(1));expect(await localRosterReviewActor(h)).toMatchObject({kind:"student",claimEnabled:true});expect(await localRosterReviewActor(h,tenants[1].slug)).toBeNull();expect(await localRosterReviewActor(h,undefined,true)).toBeNull();expect((await localPendingMembershipActor(h))?.plan.tenants).toEqual([tenants[0]]);
  getSession.mockResolvedValue(current(20));mfa.mockResolvedValue(null);expect(await localRosterReviewActor(h,undefined,true)).toBeNull();
  mfa.mockResolvedValue({identitySubjectId:id(20),sessionId:id(60)});expect(await localRosterReviewActor(h,undefined,true)).toMatchObject({kind:"reviewer",bulkPlans:rosterReviews.slice(0,5)});expect(await localRosterReviewActor(h)).toBeNull();expect(await localRosterReviewActor(h,tenants[1].slug,true)).toBeNull();expect(await localPendingMembershipActor(h)).toBeNull();
  getSession.mockResolvedValue(current(29));expect(await localRosterReviewActor(h,undefined,true)).toBeNull();
 });
});
