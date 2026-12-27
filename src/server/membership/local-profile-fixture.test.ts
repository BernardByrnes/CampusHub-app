import {describe,it,expect,vi} from "vitest";
vi.mock("server-only",()=>({}));
import {localProfileFixture} from "./local-profile-fixture";
const run="0123456789abcdef",studentId="a0000000-0000-4000-8000-000000000001";
const plans=["alpha","beta"].map((tag,i)=>({tenantSlug:"profile-"+tag+"-"+run,tenantId:"a0000000-0000-4000-8000-00000000000"+(i+2),membershipId:"a0000000-0000-4000-8000-00000000000"+(i+4),studentId}));
function env(correction:boolean){const role=correction?"campushub_profile_correction_":"campushub_profile_browser_",db=correction?"campushub_profile_correction_":"campushub_profile_",u="postgresql://"+role+run+":"+"a".repeat(64)+"@127.0.0.1:61234/"+db+run+"_auth_test";return {NODE_ENV:"development",CAMPUSHUB_LOCAL_PROFILE:"1",...(correction?{CAMPUSHUB_LOCAL_PROFILE_CORRECTION:"1"}:{}),CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_TEST_INTEGRATION:"1",DATABASE_URL:u,CAMPUSHUB_AUTH_TEST_DATABASE_URL:u,DATABASE_MIGRATION_URL:u,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:61345",CAMPUSHUB_LOCAL_PROFILE_PLAN:JSON.stringify(plans)};}
describe("separate read-only and exact owned correction fixture modes",()=>{
 it("retains old read-only and gates correction only to new exact mode",()=>{
  expect(localProfileFixture(env(false))?.correctionEnabled).toBe(false);expect(localProfileFixture(env(true))?.correctionEnabled).toBe(true);
  expect(localProfileFixture({...env(false),CAMPUSHUB_LOCAL_PROFILE_CORRECTION:"1"})).toBeNull();
  expect(localProfileFixture({...env(true),CAMPUSHUB_LOCAL_PROFILE_CORRECTION:"0"})).toBeNull();
 });
 it("fails closed on production, mixed fixture, shared DB or wrong credential path",()=>{
  const valid=env(true);
  for(const invalid of [{...valid,NODE_ENV:"production"},{...valid,CAMPUSHUB_LOCAL_PUBLICATION:"1"},{...valid,CAMPUSHUB_AUTH_TEST_INTEGRATION:"0"},{...valid,DATABASE_MIGRATION_URL:"wrong"},{...valid,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:61234"},{...valid,CAMPUSHUB_LOCAL_PROFILE_PLAN:"[]"}])expect(localProfileFixture(invalid)).toBeNull();
 });
});
describe("third exact review fixture never grants direct optional-year editor or mixed mode",()=>{
 it("requires two independent fixed student/reviewer scopes and exact third DB/role",()=>{
  const id=(n:number)=>"b0000000-0000-4000-8000-"+String(n).padStart(12,"0"),reviewPlans=plans.map((p,i)=>({...p,studentId:id(i+1)})),reviewers=reviewPlans.map((p,i)=>({tenantId:p.tenantId,reviewerSubjectId:id(i+3),reviewerMembershipId:id(i+5)}));
  const url="postgresql://campushub_profile_review_"+run+":"+"a".repeat(64)+"@127.0.0.1:61234/campushub_profile_review_"+run+"_auth_test";
  const valid={...env(false),DATABASE_URL:url,DATABASE_MIGRATION_URL:url,CAMPUSHUB_AUTH_TEST_DATABASE_URL:url,CAMPUSHUB_LOCAL_PROFILE_REVIEW:"1",CAMPUSHUB_LOCAL_PROFILE_PLAN:JSON.stringify(reviewPlans),CAMPUSHUB_LOCAL_PROFILE_REVIEW_PLAN:JSON.stringify(reviewers)};
  expect(localProfileFixture(valid)?.reviewEnabled).toBe(true);expect(localProfileFixture(valid)?.correctionEnabled).toBe(false);
  expect(localProfileFixture({...valid,CAMPUSHUB_LOCAL_PROFILE_CORRECTION:"1"})).toBeNull();
  expect(localProfileFixture({...valid,CAMPUSHUB_LOCAL_PROFILE_REVIEW_PLAN:JSON.stringify([{...reviewers[0],reviewerSubjectId:reviewPlans[0].studentId},reviewers[1]])})).toBeNull();
  expect(localProfileFixture({...valid,CAMPUSHUB_LOCAL_PROFILE_PLAN:JSON.stringify(plans)})).toBeNull();
  expect(localProfileFixture({...valid,DATABASE_URL:env(false).DATABASE_URL,DATABASE_MIGRATION_URL:env(false).DATABASE_URL,CAMPUSHUB_AUTH_TEST_DATABASE_URL:env(false).DATABASE_URL})).toBeNull();
 });
});
