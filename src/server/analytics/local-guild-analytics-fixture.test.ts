import {describe,it,expect,vi} from "vitest";
vi.mock("server-only",()=>({}));
import {localGuildAnalyticsFixture} from "./local-guild-analytics-fixture";
const run="0123456789abcdef",id=(n:number)=>"a0000000-0000-4000-8000-"+String(n).padStart(12,"0");
const plan={period:{startDay:"2026-12-20",endDay:"2026-12-27",timezone:"Africa/Kampala",exampleFloor:10},tenants:["alpha","beta"].map((t,i)=>({tenantId:id(i+1),tenantSlug:"analytics-"+t+"-"+run,viewerSubjectId:id(i+3),viewerMembershipId:id(i+5)}))};
const url="postgresql://campushub_local_analytics_"+run+":"+"a".repeat(64)+"@127.0.0.1:61234/campushub_local_analytics_"+run+"_auth_test";
const valid={NODE_ENV:"development",CAMPUSHUB_LOCAL_GUILD_ANALYTICS:"1",CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_TEST_INTEGRATION:"1",DATABASE_URL:url,DATABASE_MIGRATION_URL:url,CAMPUSHUB_AUTH_TEST_DATABASE_URL:url,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:61345",CAMPUSHUB_LOCAL_GUILD_ANALYTICS_PLAN:JSON.stringify(plan)};
describe("fictional injected fixed local analytics only",()=>{
 it("accepts exact named loopback role, two distinct actors and explicit QA example",()=>expect(localGuildAnalyticsFixture(valid)?.period).toEqual(plan.period));
 it("rejects production/mixed/shared/ambiguous period/actor/floor without defaults",()=>{
  for(const e of [{...valid,NODE_ENV:"production"},{...valid,CAMPUSHUB_LOCAL_PROFILE:"1"},{...valid,CAMPUSHUB_AUTH_TEST_INTEGRATION:"0"},{...valid,DATABASE_MIGRATION_URL:"wrong"},{...valid,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:61234"},{...valid,CAMPUSHUB_LOCAL_GUILD_ANALYTICS_PLAN:JSON.stringify({...plan,period:{...plan.period,exampleFloor:9}})},{...valid,CAMPUSHUB_LOCAL_GUILD_ANALYTICS_PLAN:JSON.stringify({...plan,period:{...plan.period,endDay:"2026-12-28"}})},{...valid,CAMPUSHUB_LOCAL_GUILD_ANALYTICS_PLAN:JSON.stringify({...plan,tenants:[plan.tenants[0],{...plan.tenants[1],viewerSubjectId:plan.tenants[0].viewerSubjectId}]})}])expect(localGuildAnalyticsFixture(e)).toBeNull();
 });
});
