import {describe,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
import {localModerationConfigured,localModerationFixture} from "./local-moderation-fixture";
const id=(n:number)=>"3512ad9a-81a1-4e2a-9012-"+String(n).padStart(12,"0");
const run="0123456789abcdef",url="postgresql://campushub_local_moderation_"+run+":"+"a".repeat(64)+"@127.0.0.1:6723/campushub_local_moderation_"+run+"_auth_test";
const plans=["alpha","beta"].map((tag,i)=>({tenantId:id(20*i+1),tenantSlug:"moderation-"+tag+"-"+run,student:{subjectId:id(20*i+2),membershipId:id(20*i+3)},primary:{subjectId:id(20*i+4),membershipId:id(20*i+5)},alternate:{subjectId:id(20*i+6),membershipId:id(20*i+7)},noticeIds:[id(20*i+8),id(20*i+9)]}));
const env={NODE_ENV:"development",CAMPUSHUB_LOCAL_MODERATION:"1",CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_TEST_INTEGRATION:"1",DATABASE_URL:url,DATABASE_MIGRATION_URL:url,CAMPUSHUB_AUTH_TEST_DATABASE_URL:url,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:9876",CAMPUSHUB_LOCAL_MODERATION_PLAN:JSON.stringify(plans)};
describe("exact local moderation scope",()=>{
 it("admits only two exact isolated campuses with disjoint students/admins/notices",()=>expect(localModerationFixture(env)?.plans).toEqual(plans));
 it("rejects wrong mode, wrong database or malformed authorities",()=>{
  for(const e of [{...env,NODE_ENV:"production"},{...env,CAMPUSHUB_LOCAL_MODERATION:"0"},{...env,DATABASE_URL:url.replace("6723","55435")},{...env,CAMPUSHUB_LOCAL_PUBLICATION:"1"},{...env,CAMPUSHUB_LOCAL_MODERATION_PLAN:JSON.stringify([plans[0],{...plans[1],student:plans[0].student}])},{...env,CAMPUSHUB_LOCAL_MODERATION_PLAN:JSON.stringify([plans[0],{...plans[1],noticeIds:plans[0].noticeIds}])}])expect(localModerationFixture(e)).toBeNull();
  expect(localModerationConfigured({...env,CAMPUSHUB_LOCAL_MODERATION:"0"})).toBe(true);
  expect(localModerationConfigured({...env,NODE_ENV:"production"})).toBe(false);
 });
});
