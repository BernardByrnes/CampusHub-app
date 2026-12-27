import {describe,it,expect,vi,afterEach} from "vitest";
vi.mock("server-only",()=>({}));
const {getSession}=vi.hoisted(()=>({getSession:vi.fn()}));
vi.mock("@/server/auth/auth",()=>({getAuth:()=>({api:{getSession}})}));
import {localPendingMembershipFixture,localPendingMembershipActor} from "./local-pending-membership-fixture";
const run="0123456789abcdef",id=(n:number)=>"a0000000-0000-4000-8000-"+String(n).padStart(12,"0");
const plan={subjects:[id(1),id(2),id(3)],tenants:[{id:id(4),slug:"pending-alpha-"+run,admissionYears:[2024,2025,2026],schedules:[{programmeId:id(6),values:["day","evening"]}]},{id:id(5),slug:"pending-beta-"+run,admissionYears:[2023,2026],schedules:[{programmeId:id(7),values:["day"]}]}]};
const url="postgresql://campushub_pending_membership_"+run+":"+"a".repeat(64)+"@127.0.0.1:61234/campushub_pending_membership_"+run+"_auth_test";
function env(){return {NODE_ENV:"development",CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP:"1",CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_TEST_INTEGRATION:"1",DATABASE_URL:url,DATABASE_MIGRATION_URL:url,CAMPUSHUB_AUTH_TEST_DATABASE_URL:url,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:61345",CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP_PLAN:JSON.stringify(plan)};}
afterEach(()=>{vi.unstubAllEnvs();getSession.mockReset()});
describe("owned fictional pending membership mode, no production activation or verified identity inference",()=>{
 it("accepts exact local named DB and bounded configured identities and catalogues",()=>expect(localPendingMembershipFixture(env())?.plan).toEqual(plan));
 it("rejects production, mixed fixture, shared connection, inconsistent config and duplicate fixture identities",()=>{
  const valid=env(),badPlans=[{...plan,subjects:[id(1),id(1),id(3)]},{...plan,tenants:[plan.tenants[0],plan.tenants[0]]},{...plan,tenants:[{...plan.tenants[0],schedules:[{programmeId:id(6),values:["unknown"]}]},plan.tenants[1]]}];
  for(const invalid of [{...valid,NODE_ENV:"production"},{...valid,CAMPUSHUB_LOCAL_PROFILE:"1"},{...valid,CAMPUSHUB_AUTH_TEST_INTEGRATION:"0"},{...valid,DATABASE_MIGRATION_URL:"wrong"},{...valid,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:61234"},...badPlans.map(p=>({...valid,CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP_PLAN:JSON.stringify(p)}))])expect(localPendingMembershipFixture(invalid)).toBeNull();
 });
 it("accepts only actual currently provider-signed enrolled synthetic owner and denies wrong host, identity or fictional mailbox mismatch",async()=>{
  for(const [k,v] of Object.entries(env()))vi.stubEnv(k,v);
  const headers=new Headers({host:"127.0.0.1:61345"}),current={user:{id:id(1),email:"fixture@example.invalid",emailVerified:true},session:{id:id(8),userId:id(1)}};
  getSession.mockResolvedValue(current);
  expect(await localPendingMembershipActor(headers)).toMatchObject({subjectId:id(1),sessionId:id(8)});
  expect(getSession).toHaveBeenCalledWith({headers,query:{disableCookieCache:true}});
  expect(await localPendingMembershipActor(new Headers({host:"localhost:61345"}))).toBeNull();
  for(const value of [null,{...current,user:{...current.user,id:id(9)}},{...current,user:{...current.user,email:"fixture@example.com"}},{...current,user:{...current.user,emailVerified:false}},{...current,session:{...current.session,userId:id(2)}}]){
   getSession.mockResolvedValue(value);expect(await localPendingMembershipActor(headers)).toBeNull();
  }
 });
});
