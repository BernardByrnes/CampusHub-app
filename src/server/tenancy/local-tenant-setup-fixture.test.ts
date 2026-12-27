import {describe,it,expect,vi,afterEach} from "vitest";
vi.mock("server-only",()=>({}));
const {session,proof}=vi.hoisted(()=>({session:vi.fn(),proof:vi.fn()}));
vi.mock("@/server/auth/auth",()=>({getAuth:()=>({api:{getSession:session}}),readCurrentMfaSession:proof}));
import {localTenantSetupFixture,localTenantSetupActor} from "./local-tenant-setup-fixture";
const id=(n:number)=>"a0000000-0000-4000-8000-"+String(n).padStart(12,"0"),run="0123456789abcdef";
const plans=["alpha","beta"].map((tag,i)=>({tenantId:id(i*5+1),tenantSlug:"setup-"+tag+"-"+run,operatorSubjectId:id(i*5+2),campusId:id(i*5+3),facultyId:id(i*5+4),programmeId:id(i*5+5)}));
const db="postgresql://campushub_local_tenant_setup_"+run+":"+"a".repeat(64)+"@127.0.0.1:61234/campushub_local_tenant_setup_"+run+"_auth_test";
const env=()=>({NODE_ENV:"development",CAMPUSHUB_LOCAL_TENANT_SETUP:"1",CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_TEST_INTEGRATION:"1",DATABASE_URL:db,DATABASE_MIGRATION_URL:db,CAMPUSHUB_AUTH_TEST_DATABASE_URL:db,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:61345",CAMPUSHUB_LOCAL_TENANT_SETUP_PLAN:JSON.stringify(plans)});
afterEach(()=>{vi.unstubAllEnvs();session.mockReset();proof.mockReset()});
describe("fixed pre-provision local operator, never actual platform authority",()=>{
 it("requires exact owned DB, disjoint two fictional targets and exclusive fixture",()=>{
 expect(localTenantSetupFixture(env())?.plans).toEqual(plans);
 for(const x of [{...env(),NODE_ENV:"production"},{...env(),CAMPUSHUB_LOCAL_TENANT_SETUP:"0"},{...env(),DATABASE_MIGRATION_URL:"bad"},{...env(),CAMPUSHUB_LOCAL_POLL:"1"},{...env(),CAMPUSHUB_LOCAL_TENANT_SETUP_PLAN:JSON.stringify([plans[0],{...plans[1],programmeId:plans[0].programmeId}])}])expect(localTenantSetupFixture(x)).toBeNull();
 });
 it("actual signed fixed actor and matching current MFA reference only, no foreign target",async()=>{
 for(const[k,v]of Object.entries(env()))vi.stubEnv(k,v);const h=new Headers({host:"127.0.0.1:61345"}),p=plans[0];
 const actual={user:{id:p.operatorSubjectId,email:"fixture@example.invalid",emailVerified:true},session:{id:"session",userId:p.operatorSubjectId}};
 session.mockResolvedValue(actual);proof.mockResolvedValue({identitySubjectId:p.operatorSubjectId,sessionId:"session"});
 expect((await localTenantSetupActor(h,p.tenantSlug))?.plan).toEqual(p);
 expect(await localTenantSetupActor(h,plans[1].tenantSlug)).toBeNull();expect(await localTenantSetupActor(new Headers({host:"outside"}))).toBeNull();
 proof.mockResolvedValue({identitySubjectId:p.operatorSubjectId,sessionId:"another"});expect(await localTenantSetupActor(h)).toBeNull();
 proof.mockResolvedValue({identitySubjectId:p.operatorSubjectId,sessionId:"session"});session.mockResolvedValue({...actual,user:{...actual.user,emailVerified:false}});expect(await localTenantSetupActor(h)).toBeNull();
 });
});