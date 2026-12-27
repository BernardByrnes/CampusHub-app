import {afterEach,describe,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
const {getSession,execute}=vi.hoisted(()=>({getSession:vi.fn(),execute:vi.fn()}));
vi.mock("@/server/auth/auth",()=>({getAuth:()=>({api:{getSession}})}));
vi.mock("@/server/db/client",()=>({db:{execute}}));
import {localOnboardingConfigured,localOnboardingFixture} from "./local-onboarding-fixture";
import {localPendingMembershipFixture,localPendingMembershipActor} from "./local-pending-membership-fixture";
import {localRegistrationConfigured,localRegistrationFixture} from "@/server/auth/local-registration-fixture";
import {localOnboardingApplicantScope,localOnboardingReviewerScope} from "./local-onboarding-scope";
const run="0123456789abcdef",id=(n:number)=>"a0000000-0000-4000-8000-"+String(n).padStart(12,"0");
const plans=[{tenantId:id(1),tenantSlug:"registration-alpha-"+run,applicantSubjectId:id(2),reviewerSubjectId:id(3),reviewerMembershipId:id(4),admissionYears:[2024,2025],schedules:[{programmeId:id(5),values:["day","evening"]}]},{tenantId:id(6),tenantSlug:"registration-beta-"+run,applicantSubjectId:id(7),reviewerSubjectId:id(8),reviewerMembershipId:id(9),admissionYears:[2025,2026],schedules:[{programmeId:id(10),values:["day"]}]}];
const role="campushub_local_onboarding_"+run,database=role+"_auth_test",url="postgresql://"+role+":"+"a".repeat(64)+"@127.0.0.1:61234/"+database;
const env=()=>({NODE_ENV:"development",CAMPUSHUB_LOCAL_ONBOARDING:"1",CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_TEST_INTEGRATION:"1",DATABASE_URL:url,DATABASE_MIGRATION_URL:url,CAMPUSHUB_AUTH_TEST_DATABASE_URL:url,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:61345",CAMPUSHUB_LOCAL_ONBOARDING_PLAN:JSON.stringify(plans)});
const stub=()=>Object.entries(env()).forEach(([k,v])=>vi.stubEnv(k,v));
const dbRow=()=>({rows:[{db:database,login:role,role}]});
const row=(index=0)=>({rows:[{tenant_id:plans[index].tenantId,slug:plans[index].tenantSlug}]});
const hdr=new Headers({host:"127.0.0.1:61345"});
afterEach(()=>{vi.unstubAllEnvs();getSession.mockReset();execute.mockReset()});
describe("combined exact fictional onboarding mode",()=>{
 it("admits only an explicit separate local database and two disjoint fixture pairs",()=>{
  expect(localOnboardingFixture(env())?.plans).toEqual(plans);
  expect(localRegistrationFixture(env())?.plans).toEqual(plans.map(p=>({tenantId:p.tenantId,tenantSlug:p.tenantSlug})));
  expect(localPendingMembershipFixture(env())).toMatchObject({onboarding:true,claimEnabled:false,catalogueEnabled:false,bulkEnabled:false,plan:{subjects:[id(2),id(7)]}});
 });
 it("sets fail-closed configured state even with malformed mode or database and rejects mixed/production/foreign identities",()=>{
  for(const e of [{...env(),CAMPUSHUB_LOCAL_ONBOARDING:"0"},{...env(),CAMPUSHUB_LOCAL_REGISTRATION:"1"},{...env(),DATABASE_MIGRATION_URL:"wrong"},{...env(),CAMPUSHUB_LOCAL_ONBOARDING_PLAN:JSON.stringify([plans[0],{...plans[1],reviewerSubjectId:id(2)}])},{...env(),CAMPUSHUB_LOCAL_ONBOARDING_PLAN:JSON.stringify([plans[0],{...plans[1],tenantSlug:plans[0].tenantSlug}])}]){
   expect(localOnboardingConfigured(e)).toBe(true);expect(localRegistrationConfigured(e)).toBe(true);
   expect(localOnboardingFixture(e)).toBeNull();expect(localPendingMembershipFixture(e)).toBeNull();expect(localRegistrationFixture(e)).toBeNull();
  }
  expect(localOnboardingFixture({...env(),NODE_ENV:"production"})).toBeNull();
 });
 it("requires exact projected own signup tenant, current session and runtime database",async()=>{
  stub();const reader={execute} as unknown as Parameters<typeof localOnboardingApplicantScope>[0];
  execute.mockResolvedValueOnce(dbRow()).mockResolvedValueOnce(row());
  expect(await localOnboardingApplicantScope(reader,id(2),id(11))).toEqual({tenantId:id(1),tenantSlug:plans[0].tenantSlug});
  execute.mockResolvedValueOnce(dbRow()).mockResolvedValueOnce(row(1));
  expect(await localOnboardingApplicantScope(reader,id(2),id(11))).toBeNull();
  execute.mockResolvedValueOnce({rows:[{db:database,login:role,role:"wrong"}]});
  expect(await localOnboardingApplicantScope(reader,id(2),id(11))).toBeNull();
  expect(await localOnboardingApplicantScope(reader,id(3),id(11))).toBeNull();
 });
 it("binds actual verified applicant request actor to one server-owned signup tenant",async()=>{
  stub();getSession.mockResolvedValue({user:{id:id(2),email:"fixture@example.invalid",emailVerified:true},session:{id:id(11),userId:id(2)}});
  execute.mockResolvedValueOnce(dbRow()).mockResolvedValueOnce(row());
  expect(await localPendingMembershipActor(hdr)).toMatchObject({subjectId:id(2),sessionId:id(11),boundTenant:{tenantId:id(1),tenantSlug:plans[0].tenantSlug},plan:{tenants:[{id:id(1),slug:plans[0].tenantSlug}]}});
  execute.mockResolvedValueOnce(dbRow()).mockResolvedValueOnce({rows:[]});expect(await localPendingMembershipActor(hdr)).toBeNull();
 });
 it("reviewer requires exact disjoint pair and positive database scope",async()=>{
  stub();const reader={execute} as unknown as Parameters<typeof localOnboardingReviewerScope>[0];
  execute.mockResolvedValueOnce(dbRow()).mockResolvedValueOnce({rows:[{allowed:true}]});
  expect(await localOnboardingReviewerScope(reader,plans[0],id(3),id(11))).toBe(true);
  expect(await localOnboardingReviewerScope(reader,plans[0],id(8),id(11))).toBe(false);
  execute.mockResolvedValueOnce(dbRow()).mockResolvedValueOnce({rows:[{allowed:false}]});
  expect(await localOnboardingReviewerScope(reader,plans[0],id(3),id(11))).toBe(false);
 });
});
