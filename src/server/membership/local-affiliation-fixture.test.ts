import {describe,it,expect,vi,afterEach} from "vitest";
vi.mock("server-only",()=>({}));
const {getSession}=vi.hoisted(()=>({getSession:vi.fn()}));
vi.mock("@/server/auth/auth",()=>({getAuth:()=>({api:{getSession}})}));
import {localAffiliationFixture,localAffiliationConfigured,localAffiliationActor,localAffiliationReviewActor} from "./local-affiliation-fixture";
const id=(n:number)=>"a0000000-0000-4000-8000-"+String(n).padStart(12,"0"),run="0123456789abcdef";
const tenants=[{tenantId:id(1),tenantSlug:"affiliation-alpha-"+run},{tenantId:id(2),tenantSlug:"affiliation-beta-"+run}],plan=tenants.flatMap((t,i)=>[id(3),id(4)].map((subjectId,j)=>({...t,subjectId,membershipId:id(5+i*2+j)})));
const db="postgresql://campushub_local_affiliation_expiry_"+run+":"+"a".repeat(64)+"@127.0.0.1:61234/campushub_local_affiliation_expiry_"+run+"_auth_test";
function env(){return {NODE_ENV:"development",CAMPUSHUB_LOCAL_AFFILIATION_EXPIRY:"1",CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_TEST_INTEGRATION:"1",DATABASE_URL:db,DATABASE_MIGRATION_URL:db,CAMPUSHUB_AUTH_TEST_DATABASE_URL:db,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:61345",CAMPUSHUB_LOCAL_AFFILIATION_EXPIRY_PLAN:JSON.stringify(plan)}}
afterEach(()=>{vi.unstubAllEnvs();getSession.mockReset()});
describe("distinct fixed dual-tenant fictional currentness fixture",()=>{
 it("recognizes exact own isolated DB and rejects malformed/disjoint/production/other-mode config",()=>{
  expect(localAffiliationFixture(env())?.plans).toEqual(plan);
  expect(localAffiliationConfigured({...env(),CAMPUSHUB_LOCAL_AFFILIATION_EXPIRY:"0"})).toBe(true);
  const invalid=[{...env(),NODE_ENV:"production"},{...env(),CAMPUSHUB_LOCAL_AFFILIATION_EXPIRY:"0"},{...env(),CAMPUSHUB_LOCAL_PENDING_MEMBERSHIP:"1"},{...env(),DATABASE_MIGRATION_URL:"bad"},{...env(),CAMPUSHUB_AUTH_URL:"http://127.0.0.1:61234"},...[plan.slice(1),[...plan.slice(0,3),plan[0]],plan.map((p,i)=>i===1?{...p,membershipId:plan[0].membershipId}:p),plan.map((p,i)=>i===1?{...p,subjectId:plan[0].subjectId}:p),plan.map((p,i)=>i===1?{...p,tenantSlug:tenants[1].tenantSlug}:p)].map(p=>({...env(),CAMPUSHUB_LOCAL_AFFILIATION_EXPIRY_PLAN:JSON.stringify(p)}))];
  for(const x of invalid)expect(localAffiliationFixture(x)).toBeNull();
 });
 it("allows only currently signed own fictional subject and fixed tenant; no cookie/claim or arbitrary membership from request",async()=>{
  for(const[k,v]of Object.entries(env()))vi.stubEnv(k,v);
  const h=new Headers({host:"127.0.0.1:61345"}),current={user:{id:id(3),email:"synthetic@example.invalid",emailVerified:true},session:{id:id(20),userId:id(3)}};
  getSession.mockResolvedValue(current);
  expect((await localAffiliationActor(h))?.plans).toEqual([plan[0],plan[2]]);
  expect((await localAffiliationActor(h,tenants[1].tenantSlug))?.plans).toEqual([plan[2]]);
  expect(await localAffiliationActor(h,"foreign")).toBeNull();expect(await localAffiliationActor(new Headers({host:"localhost:61345"}))).toBeNull();
  for(const x of [null,{...current,user:{...current.user,id:id(30)}},{...current,user:{...current.user,email:"outside@example.com"}},{...current,user:{...current.user,emailVerified:false}},{...current,session:{...current.session,userId:id(4)}}]){
   getSession.mockResolvedValue(x);expect(await localAffiliationActor(h)).toBeNull();
  }
 });
});

describe("distinct integrated local review scope",()=>{
 const reviewPlans=[{...tenants[0],studentId:id(3),membershipId:id(5),reviewerSubjectId:id(9),reviewerMembershipId:id(11)},{...tenants[1],studentId:id(4),membershipId:id(8),reviewerSubjectId:id(10),reviewerMembershipId:id(12)}];
 const rdb=db.replaceAll("affiliation_expiry_","affiliation_review_");
 function reviewEnv(){return {...env(),DATABASE_URL:rdb,DATABASE_MIGRATION_URL:rdb,CAMPUSHUB_AUTH_TEST_DATABASE_URL:rdb,CAMPUSHUB_LOCAL_AFFILIATION_EXPIRY:"0",CAMPUSHUB_LOCAL_AFFILIATION_REVIEW:"1",CAMPUSHUB_LOCAL_AFFILIATION_REVIEW_PLAN:JSON.stringify(reviewPlans)}}
 it("exact mode requires disjoint two campus independent reviewer plans tied to fixed applicant scope",()=>{
  expect(localAffiliationFixture(reviewEnv())?.reviewPlans).toEqual(reviewPlans);expect(localAffiliationConfigured(reviewEnv())).toBe(true);
  for(const p of [reviewPlans.slice(0,1),[reviewPlans[0],reviewPlans[0]],reviewPlans.map((p,i)=>i===1?{...p,reviewerSubjectId:id(3)}:p),reviewPlans.map((p,i)=>i===1?{...p,membershipId:id(5)}:p)])expect(localAffiliationFixture({...reviewEnv(),CAMPUSHUB_LOCAL_AFFILIATION_REVIEW_PLAN:JSON.stringify(p)})).toBeNull();
  expect(localAffiliationFixture({...reviewEnv(),CAMPUSHUB_LOCAL_AFFILIATION_EXPIRY:"1"})).toBeNull();
  expect(localAffiliationFixture({...reviewEnv(),CAMPUSHUB_LOCAL_AFFILIATION_REVIEW:"0"})).toBeNull();
 });
 it("actual current session subjects only get own mapped role, no reviewer access to own-student context",async()=>{
  for(const[k,v]of Object.entries(reviewEnv()))vi.stubEnv(k,v);
  const h=new Headers({host:"127.0.0.1:61345"}),session=(id:string)=>({user:{id,email:"fictional@example.invalid",emailVerified:true},session:{id:"session",userId:id}});
  getSession.mockResolvedValue(session(id(9)));expect((await localAffiliationReviewActor(h))?.kind).toBe("reviewer");expect(await localAffiliationReviewActor(h,tenants[1].tenantSlug)).toBeNull();expect(await localAffiliationActor(h)).toBeNull();
  getSession.mockResolvedValue(session(id(3)));expect((await localAffiliationReviewActor(h))?.kind).toBe("student");expect((await localAffiliationActor(h))?.plans).toEqual([plan[0],plan[2]]);
  getSession.mockResolvedValue(session(id(99)));expect(await localAffiliationReviewActor(h)).toBeNull();
 });
});
