import {describe,it,expect,vi,afterEach} from "vitest";
vi.mock("server-only",()=>({}));const {getSession,mfa}=vi.hoisted(()=>({getSession:vi.fn(),mfa:vi.fn()}));
vi.mock("@/server/auth/auth",()=>({getAuth:()=>({api:{getSession}}),readCurrentMfaSession:mfa}));
import {localPendingMembershipFixture,localPendingMembershipActor} from "./local-pending-membership-fixture";
import {localRosterReviewActor} from "./local-roster-review-fixture";
const run="0123456789abcdef",id=(n:number)=>"a0000000-0000-4000-8000-"+String(n).padStart(12,"0");
const tenants=[{id:id(6),slug:"roster-alpha-"+run,admissionYears:[2026],schedules:[]},{id:id(7),slug:"roster-beta-"+run,admissionYears:[2026],schedules:[]}];
const plan={subjects:[id(1),id(2),id(3),id(4)],tenants,rosterReviews:[...tenants,tenants[0]].map((t,i)=>({tenantId:t.id,tenantSlug:t.slug,applicantSubjectId:id(i+1),reviewerSubjectId:id(10+i),reviewerMembershipId:id(20+i)}))};
const url="postgresql://campushub_local_roster_review_"+run+":"+"a".repeat(64)+"@127.0.0.1:61234/campushub_local_roster_review_"+run+"_auth_test";
function env(){return {NODE_ENV:"development",CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP:"1",CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_TEST_INTEGRATION:"1",DATABASE_URL:url,DATABASE_MIGRATION_URL:url,CAMPUSHUB_AUTH_TEST_DATABASE_URL:url,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:61345",CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP_PLAN:JSON.stringify(plan)}}
afterEach(()=>{vi.unstubAllEnvs();getSession.mockReset();mfa.mockReset()});
describe("distinct exact fictional roster fixture and independent reviewer identity",()=>{
 it("requires all disjoint pairs in exact owned mode and rejects extra self-review/shared or live configuration",()=>{
  expect(localPendingMembershipFixture(env())?.plan).toEqual(plan);
  expect(localPendingMembershipFixture(env())?.claimEnabled).toBe(false);
  const claimPlan={...plan,tenants:plan.tenants.map(t=>({...t,slug:t.slug.replace("roster-","claim-")})),rosterReviews:plan.rosterReviews.map(p=>({...p,tenantSlug:p.tenantSlug.replace("roster-","claim-")}))};
  const claimUrl=url.replaceAll("roster_review","roster_claim"),claimEnv={...env(),DATABASE_URL:claimUrl,DATABASE_MIGRATION_URL:claimUrl,CAMPUSHUB_AUTH_TEST_DATABASE_URL:claimUrl,CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP_PLAN:JSON.stringify(claimPlan)};
  expect(localPendingMembershipFixture(claimEnv)?.claimEnabled).toBe(true);
  expect(localPendingMembershipFixture({...claimEnv,CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP_PLAN:JSON.stringify(plan)})).toBeNull();
  expect(localPendingMembershipFixture({...claimEnv,NODE_ENV:"production"})).toBeNull();
  const bad=[{...plan,rosterReviews:undefined},{...plan,rosterReviews:[{...plan.rosterReviews[0],reviewerSubjectId:id(1)},plan.rosterReviews[1],plan.rosterReviews[2]]},{...plan,rosterReviews:[{...plan.rosterReviews[0],tenantId:id(7)},plan.rosterReviews[1],plan.rosterReviews[2]]},{...plan,rosterReviews:[plan.rosterReviews[0],{...plan.rosterReviews[1],reviewerMembershipId:id(20)},plan.rosterReviews[2]]}];
  for(const config of bad)expect(localPendingMembershipFixture({...env(),CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP_PLAN:JSON.stringify(config)})).toBeNull();
  for(const v of [{...env(),NODE_ENV:"production"},{...env(),CAMPUSHUB_LOCAL_PROFILE:"1"},{...env(),DATABASE_URL:"postgresql://localhost:5432/db"},{...env(),CAMPUSHUB_AUTH_ENGINEERING_MODE:"false"}])expect(localPendingMembershipFixture(v)).toBeNull();
 });
 it("student own status only, reviewers need matching current MFA and cannot submit own pending sample",async()=>{
  for(const [k,v] of Object.entries(env()))vi.stubEnv(k,v);
  const headers=new Headers({host:"127.0.0.1:61345"}),current=(n:number)=>({user:{id:id(n),email:"person@example.invalid",emailVerified:true},session:{id:id(40+n),userId:id(n)}});
  getSession.mockResolvedValue(current(1));expect((await localRosterReviewActor(headers))?.kind).toBe("student");expect(await localRosterReviewActor(headers,tenants[1].slug)).toBeNull();
  expect(await localPendingMembershipActor(headers)).not.toBeNull();
  getSession.mockResolvedValue(current(4));expect(await localRosterReviewActor(headers)).toBeNull();
  getSession.mockResolvedValue(current(10));expect(await localPendingMembershipActor(headers)).toBeNull();
  expect(await localRosterReviewActor(headers)).toBeNull();
  mfa.mockResolvedValue({identitySubjectId:id(10),sessionId:id(51)});expect(await localRosterReviewActor(headers)).toBeNull();
  mfa.mockResolvedValue({identitySubjectId:id(10),sessionId:id(50)});expect((await localRosterReviewActor(headers))?.kind).toBe("reviewer");
  expect(await localRosterReviewActor(headers,tenants[1].slug)).toBeNull();
 });
});
