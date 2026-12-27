import {describe,it,expect,vi} from "vitest";
vi.mock("server-only",()=>({}));
import {localSponsorReportFixture} from "./local-sponsor-fixture";
const run="0123456789abcdef",id=(n:number)=>"a0000000-0000-4000-8000-"+String(n).padStart(12,"0"),actor=(n:number)=>({id:id(n),email:"sponsor-"+id(n)+"@example.invalid",membershipId:id(n+20)});
const db="campushub_sponsor_delivery_"+run,plans=["Alpha","Beta"].map((tag,i)=>({tag,tenantId:id(i+1),tenantSlug:"sponsor-"+tag.toLowerCase()+"-"+run,creativeRef:id(i+3),startsAt:"2026-12-27T12:00:00.000Z",endsAt:"2026-12-27T12:30:00.000Z",staff:actor(5+i*2),student:actor(6+i*2)}));
const env={NODE_ENV:"development",CAMPUSHUB_LOCAL_SPONSOR:"1",CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_URL:"http://127.0.0.1:61345",DATABASE_URL:"postgresql://campushub_sponsor_auth_"+run+":"+"a".repeat(64)+"@127.0.0.1:61234/"+db,CAMPUSHUB_LOCAL_SPONSOR_WRITER:"postgresql://campushub_sponsor_delivery:"+"b".repeat(64)+"@127.0.0.1:61234/"+db,CAMPUSHUB_LOCAL_SPONSOR_INTENT_KEY:"c".repeat(64),CAMPUSHUB_LOCAL_SPONSOR_AUDIT_KEY:"d".repeat(64),CAMPUSHUB_LOCAL_SPONSOR_PLAN:JSON.stringify(plans)};
describe("strict explicit local sponsor report fixture",()=>{
 it("ordinary sponsor mode never queries fictional metrics by default",()=>expect(localSponsorReportFixture(env)).toBeNull());
 it("only exact admitted owned sponsor fixture and explicit QA example floor",()=>{
  const exact={...env,CAMPUSHUB_LOCAL_SPONSOR_METRICS:"1",CAMPUSHUB_LOCAL_SPONSOR_METRICS_QA_FLOOR:"10"};
  expect(localSponsorReportFixture(exact)?.exampleFloor).toBe(10);
  for(const x of [{...exact,NODE_ENV:"production"},{...exact,CAMPUSHUB_LOCAL_SPONSOR_METRICS:"0"},{...exact,CAMPUSHUB_LOCAL_SPONSOR_METRICS_QA_FLOOR:"9"},{...exact,CAMPUSHUB_LOCAL_AFFILIATION_REVIEW:"1"},{...exact,DATABASE_URL:exact.DATABASE_URL.replace("127.0.0.1","localhost")}])expect(localSponsorReportFixture(x)).toBeNull();
 });
});
