import {afterEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));const {getSession,mfa}=vi.hoisted(()=>({getSession:vi.fn(),mfa:vi.fn()}));
vi.mock("@/server/auth/auth",()=>({getAuth:()=>({api:{getSession}}),readCurrentMfaSession:mfa}));
import {localPendingMembershipFixture,localPendingMembershipActor} from "./local-pending-membership-fixture";
import {localCatalogueSettingsActor} from "./local-catalogue-settings-fixture";
const run="0123456789abcdef",id=(n:number)=>"a0000000-0000-4000-8000-"+String(n).padStart(12,"0");
const tenants=[{id:id(4),slug:"catalogue-alpha-"+run,admissionYears:[2026],schedules:[]},{id:id(5),slug:"catalogue-beta-"+run,admissionYears:[2026],schedules:[]}];
const plan={subjects:[id(1),id(2),id(3)],tenants,catalogueAdmins:tenants.map((t,i)=>({tenantId:t.id,tenantSlug:t.slug,adminSubjectId:id(10+i),adminMembershipId:id(20+i)}))};
const url="postgresql://campushub_local_catalogue_"+run+":"+"a".repeat(64)+"@127.0.0.1:61234/campushub_local_catalogue_"+run+"_auth_test";
const env=()=>({NODE_ENV:"development",CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP:"1",CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_TEST_INTEGRATION:"1",DATABASE_URL:url,DATABASE_MIGRATION_URL:url,CAMPUSHUB_AUTH_TEST_DATABASE_URL:url,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:61345",CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP_PLAN:JSON.stringify(plan)});
afterEach(()=>{vi.unstubAllEnvs();getSession.mockReset();mfa.mockReset()});
it("admits only exact disjoint named catalogue scope, no overlap with other local modes or production",()=>{
 expect(localPendingMembershipFixture(env())?.catalogueEnabled).toBe(true);expect(localPendingMembershipFixture(env())?.claimEnabled).toBe(false);
 for(const e of [{...env(),NODE_ENV:"production"},{...env(),CAMPUSHUB_LOCAL_PROFILE:"1"},{...env(),CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP_PLAN:JSON.stringify({...plan,catalogueAdmins:[{...plan.catalogueAdmins[0],adminSubjectId:id(1)},plan.catalogueAdmins[1]]})}])expect(localPendingMembershipFixture(e)).toBeNull();
});
it("exact signed separate admin MFA required, no student or foreign tenant admin",async()=>{
 for(const [k,v] of Object.entries(env()))vi.stubEnv(k,v);
 const h=new Headers({host:"127.0.0.1:61345"}),current=(n:number)=>({user:{id:id(n),email:"person@example.invalid",emailVerified:true},session:{id:id(n+40),userId:id(n)}});
 getSession.mockResolvedValue(current(1));expect(await localCatalogueSettingsActor(h)).toBeNull();expect((await localPendingMembershipActor(h))?.catalogueEnabled).toBe(true);
 getSession.mockResolvedValue(current(10));expect(await localPendingMembershipActor(h)).toBeNull();expect(await localCatalogueSettingsActor(h)).toBeNull();
 mfa.mockResolvedValue({identitySubjectId:id(10),sessionId:id(50)});expect((await localCatalogueSettingsActor(h))?.plan.tenantId).toBe(id(4));expect(await localCatalogueSettingsActor(h,tenants[1].slug)).toBeNull();
 expect(await localCatalogueSettingsActor(new Headers({host:"localhost:61345"}))).toBeNull();
});
