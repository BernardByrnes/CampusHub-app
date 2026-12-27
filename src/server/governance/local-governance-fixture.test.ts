import {describe,it,expect,vi} from "vitest";
vi.mock("server-only",()=>({}));
import {localGovernanceConfigured,localGovernanceFixture} from "./local-governance-fixture";
import {localPendingMembershipFixture} from "@/server/membership/local-pending-membership-fixture";
import {localPublicationFixture} from "@/server/publications/local-publication-fixture";
import {parseGovernanceInput,parseGovernanceView} from "@/domain/governance/local-governance";
const run="0123456789abcdef",id=(n:number)=>"a0000000-0000-4000-8000-"+String(n).padStart(12,"0");
const pair=(offset:number,tag:string)=>({tenantId:id(offset+1),tenantSlug:"governance-"+tag+"-"+run,adminSubjectId:id(offset+2),adminMembershipId:id(offset+3),alternateSubjectId:id(offset+4),alternateMembershipId:id(offset+5),delegateSubjectId:id(offset+6),delegateMembershipId:id(offset+7),applicantSubjectId:id(offset+8),initialTermId:id(offset+9),nextTermId:id(offset+10),admissionYears:[2025,2026],schedules:[{programmeId:id(offset+11),values:["day"]}]});
const plans=[pair(0,"alpha"),pair(20,"beta")],role="campushub_local_governance_"+run,url="postgresql://"+role+":"+"a".repeat(64)+"@127.0.0.1:61234/"+role+"_auth_test";
const env=()=>({NODE_ENV:"development",CAMPUSHUB_LOCAL_GOVERNANCE:"1",CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_TEST_INTEGRATION:"1",DATABASE_URL:url,DATABASE_MIGRATION_URL:url,CAMPUSHUB_AUTH_TEST_DATABASE_URL:url,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:61345",CAMPUSHUB_LOCAL_GOVERNANCE_AUDIT_KEY:"b".repeat(64),CAMPUSHUB_LOCAL_GOVERNANCE_PLAN:JSON.stringify(plans)});
describe("exact fictional admin scope with no canonical new capabilities",()=>{
 it("admits disjoint fixtures, only explicit ordinary publication delegate and independent applicant review",()=>{
  expect(localGovernanceFixture(env())?.plans).toEqual(plans);
  expect(localPublicationFixture(env())).toMatchObject({reportEnabled:false,revisionEnabled:false,retractionEnabled:false,plans:[{publisherId:id(6),publisherMembershipId:id(7)},{publisherId:id(26),publisherMembershipId:id(27)}]});
  expect(localPendingMembershipFixture(env())).toMatchObject({governance:true,claimEnabled:false,bulkEnabled:false,plan:{subjects:[id(8),id(28)]}});
 });
 it("fails closed on wrong login mode, duplicate subject or term, shared DB or any mixed mode",()=>{
  for(const e of [{...env(),CAMPUSHUB_LOCAL_GOVERNANCE:"0"},{...env(),CAMPUSHUB_LOCAL_PUBLICATION:"1"},{...env(),DATABASE_MIGRATION_URL:"wrong"},{...env(),CAMPUSHUB_LOCAL_GOVERNANCE_PLAN:JSON.stringify([plans[0],{...plans[1],delegateSubjectId:id(2)}])},{...env(),CAMPUSHUB_LOCAL_GOVERNANCE_PLAN:JSON.stringify([plans[0],{...plans[1],nextTermId:id(9)}])}]){
   expect(localGovernanceConfigured(e)).toBe(true);expect(localGovernanceFixture(e)).toBeNull();expect(localPublicationFixture(e)).toBeNull();expect(localPendingMembershipFixture(e)).toBeNull();
  }
  expect(localGovernanceFixture({...env(),NODE_ENV:"production"})).toBeNull();
 });
 it("accepts finite tenant-bound commands but not target/role/self escalation or missing affirmation",()=>{
  const tenant=plans[0].tenantSlug,prepare={operation:"prepare",tenant,command:"grant_publish",version:1};
  expect(parseGovernanceInput(prepare)).toEqual(prepare);
  for(const raw of [{...prepare,subjectId:id(2)},{...prepare,command:"grant_admin"},{...prepare,version:0},{...prepare,tenant:"other"},{operation:"apply",tenant,intent:id(9),confirm:false},{operation:"apply",tenant,intent:id(9),confirm:true,command:"grant_publish"}])expect(parseGovernanceInput(raw)).toBeNull();
  expect(parseGovernanceInput({operation:"apply",tenant,intent:id(9),confirm:true})).toMatchObject({operation:"apply",confirm:true});
  expect(parseGovernanceInput({operation:"cancel",tenant,intent:id(9)})).toMatchObject({operation:"cancel"});
 });
 it("accepts minimal settings projection, rejects scope, session/identity leakage and unknown command",()=>{
  const tenant=plans[0].tenantSlug,view={tenant,label:"Fictional",administrator:"primary",version:1,term:{id:id(9),label:"Term",ends:"2026-12-28T00:00:00Z",status:"active"},next:null,publishing:"not_granted",invites:"not_granted",pending:{id:id(12),command:"grant_publish",fresh:false,stale:false},commands:["grant_publish","grant_invite","close_term"]};
  expect(parseGovernanceView(view,tenant)).toEqual(view);
  for(const raw of [{...view,tenant:plans[1].tenantSlug},{...view,subject:id(2)},{...view,pending:{...view.pending,session:"secret"}},{...view,commands:["grant_admin"]},{...view,term:{...view.term,ends:"not timestamp"}}])expect(parseGovernanceView(raw,tenant)).toBeNull();
 });
});
