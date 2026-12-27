import {describe,it,expect,vi} from "vitest";
vi.mock("server-only",()=>({}));
import {isLocalOpportunityDraftScope,localOpportunityConfigured,localOpportunityFixture} from "./local-opportunity-fixture";
import {localFictionalDestination,parseLocalOpportunityInput} from "@/domain/opportunities/local-opportunity-workflow";
const run="0123456789abcdef",id=(n:number)=>"a0000000-0000-4000-8000-"+String(n).padStart(12,"0");
const pair=(n:number,tag:string)=>({tenantSlug:"opportunity-"+tag+"-"+run,tenantId:id(n+1),publisherSubjectId:id(n+2),publisherMembershipId:id(n+3),adminSubjectId:id(n+4),adminMembershipId:id(n+5),opportunityIds:[6,7,8,9,10].map(x=>id(n+x))}),plans=[pair(0,"alpha"),pair(20,"beta")],role="campushub_local_opportunity_"+run,url="postgresql://"+role+":"+"a".repeat(64)+"@127.0.0.1:61234/"+role+"_auth_test";
const env=()=>({NODE_ENV:"development",CAMPUSHUB_LOCAL_OPPORTUNITY:"1",CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_TEST_INTEGRATION:"1",DATABASE_URL:url,DATABASE_MIGRATION_URL:url,CAMPUSHUB_AUTH_TEST_DATABASE_URL:url,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:61345",CAMPUSHUB_LOCAL_OPPORTUNITY_AUDIT_KEY:"b".repeat(64),CAMPUSHUB_LOCAL_OPPORTUNITY_PLAN:JSON.stringify(plans)});
describe("DEV-07 exact fictional opportunity review mode",()=>{
 it("admits only disjoint fixture cases and actors, no mixed or shared or live mode",()=>{
  expect(localOpportunityFixture(env())?.plans).toEqual(plans);
  for(const e of [{...env(),CAMPUSHUB_LOCAL_OPPORTUNITY:"0"},{...env(),CAMPUSHUB_LOCAL_GOVERNANCE:"1"},{...env(),DATABASE_MIGRATION_URL:"bad"},{...env(),CAMPUSHUB_LOCAL_OPPORTUNITY_PLAN:JSON.stringify([plans[0],{...plans[1],adminSubjectId:id(2)}])},{...env(),CAMPUSHUB_LOCAL_OPPORTUNITY_PLAN:JSON.stringify([plans[0],{...plans[1],opportunityIds:plans[0].opportunityIds}])}]){
   expect(localOpportunityConfigured(e)).toBe(true);expect(localOpportunityFixture(e)).toBeNull();
  }
  expect(localOpportunityFixture({...env(),NODE_ENV:"production"})).toBeNull();
 });
 it("only explicit fictional nonresolving HTTPS destination, no credentials, external real URL, ports, redirects or query",()=>{
  expect(localFictionalDestination("https://alpha.example.invalid/clean")).toBe(true);
  for(const v of ["https://example.com/clean","http://alpha.example.invalid/clean","https://alpha.example.invalid:443/clean","https://alpha.example.invalid/clean?q=x","https://alpha.example.invalid/clean#x","https://user@alpha.example.invalid/clean","https://alpha.example.invalid/","https://alpha.example.invalid/../clean"])expect(localFictionalDestination(v)).toBe(false);
 });
 it("requires exact case/version/tenant and explicit confirmation; no browser source facts or role",()=>{
  const input={operation:"publish",tenant:plans[0].tenantSlug,id:id(6),version:1,confirm:true};
  expect(parseLocalOpportunityInput(input)).toMatchObject({operation:"publish",id:id(6),version:1,reason:null});
  for(const raw of [{...input,confirm:false},{...input,version:0},{...input,tenant:"elsewhere"},{...input,facts:{paymentRequirement:"none"}},{...input,actorMembershipId:id(4)},{...input,operation:"soft_override",reason:"ignore_hard_block"},{...input,operation:"restore"}])expect(parseLocalOpportunityInput(raw)).toBeNull();
  expect(parseLocalOpportunityInput({...input,operation:"soft_override",reason:"independent_confirmation"})?.reason).toBe("independent_confirmation");
 });
});

it("only the exact local own-campus ordinary source may use the no-audience-write path",()=>{
 expect(isLocalOpportunityDraftScope(plans[0].tenantId,plans[0].opportunityIds[0],env())).toBe(true);
 expect(isLocalOpportunityDraftScope(plans[0].tenantId,plans[1].opportunityIds[0],env())).toBe(false);
 expect(isLocalOpportunityDraftScope(plans[0].tenantId,plans[0].opportunityIds[0],{...env(),NODE_ENV:"production"})).toBe(false);
 expect(isLocalOpportunityDraftScope(plans[0].tenantId,id(90),env())).toBe(false);
});
