import {describe,it,expect,vi,afterEach} from "vitest";
vi.mock("server-only",()=>({}));
const {session,context}=vi.hoisted(()=>({session:vi.fn(),context:vi.fn()}));
vi.mock("@/server/auth/auth",()=>({getAuth:()=>({api:{getSession:session}})}));
vi.mock("@/server/context/student-home-context",()=>({resolveStudentHomeContext:context}));
import {localPollFixture,localPollActor} from "./local-poll-fixture";
const id=(n:number)=>"a0000000-0000-4000-8000-"+String(n).padStart(12,"0"),run="0123456789abcdef";
const plans=["alpha","beta"].flatMap((tag,i)=>["publisher","admin","student","student","student","student"].map((kind,j)=>({tenantId:id(i+1),tenantSlug:"poll-"+tag+"-"+run,subjectId:id(10+i*6+j),membershipId:id(30+i*6+j),kind})));
const db="postgresql://campushub_local_poll_"+run+":"+"a".repeat(64)+"@127.0.0.1:61234/campushub_local_poll_"+run+"_auth_test";
const env=()=>({NODE_ENV:"development",CAMPUSHUB_LOCAL_POLL:"1",CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_TEST_INTEGRATION:"1",DATABASE_URL:db,DATABASE_MIGRATION_URL:db,CAMPUSHUB_AUTH_TEST_DATABASE_URL:db,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:61345",CAMPUSHUB_LOCAL_POLL_PLAN:JSON.stringify(plans),CAMPUSHUB_LOCAL_POLL_RECEIPT_KEY:"b".repeat(64),CAMPUSHUB_LOCAL_POLL_FLOOR:"2"});
afterEach(()=>{vi.unstubAllEnvs();session.mockReset();context.mockReset()});
describe("isolated local poll plan and authenticated canonical current scope",()=>{
 it("rejects real, wrong DB, overlap, missing floor or mixed mode",()=>{
  expect(localPollFixture(env())?.plans).toEqual(plans);
  for(const x of [{...env(),NODE_ENV:"production"},{...env(),CAMPUSHUB_LOCAL_POLL:"0"},{...env(),CAMPUSHUB_LOCAL_POLL_FLOOR:"1"},{...env(),CAMPUSHUB_LOCAL_POLL_RECEIPT_KEY:"bad"},{...env(),DATABASE_MIGRATION_URL:"bad"},{...env(),CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP:"1"},{...env(),CAMPUSHUB_LOCAL_POLL_PLAN:JSON.stringify(plans.map((p,i)=>i===3?{...p,subjectId:plans[0].subjectId}:p))}])expect(localPollFixture(x)).toBeNull();
 });
 it("only fixed verified subject and selected current tenant with exact assurance",async()=>{
  for(const[k,v]of Object.entries(env()))vi.stubEnv(k,v);
  const p=plans[0],h=new Headers({host:"127.0.0.1:61345"});
  const actual={user:{id:p.subjectId,email:"fixture@example.invalid",emailVerified:true},session:{id:"session",userId:p.subjectId}};
  const ready={status:"READY",tenantSlug:p.tenantSlug,request:{tenantDisplayName:"Fictional",context:{tenantId:p.tenantId,membershipId:p.membershipId,identitySubjectId:p.subjectId,assuranceLevel:"L1"}}};
  session.mockResolvedValue(actual);context.mockResolvedValue(ready);expect((await localPollActor(h,p.tenantSlug))?.plan).toEqual(p);
  expect(await localPollActor(new Headers({host:"outside"}),p.tenantSlug)).toBeNull();
  context.mockResolvedValue({status:"DENIED"});expect(await localPollActor(h,p.tenantSlug)).toBeNull();
  context.mockResolvedValue({...ready,tenantSlug:plans[6].tenantSlug});expect(await localPollActor(h,p.tenantSlug)).toBeNull();
  context.mockResolvedValue({...ready,request:{...ready.request,context:{...ready.request.context,assuranceLevel:"L2"}}});expect(await localPollActor(h,p.tenantSlug)).toBeNull();
  context.mockResolvedValue(ready);session.mockResolvedValue({...actual,user:{...actual.user,emailVerified:false}});expect(await localPollActor(h,p.tenantSlug)).toBeNull();
 });
});