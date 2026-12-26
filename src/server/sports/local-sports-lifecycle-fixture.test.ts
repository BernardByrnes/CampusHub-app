import { describe, expect, it } from "vitest";
import { localSportsLifecycleFixture } from "./local-sports-lifecycle-fixture";
const run="0123456789abcdef",uri="postgresql://campushub_sports_browser_"+run+":"+"a".repeat(64)+"@127.0.0.1:52341/campushub_sports_"+run+"_auth_test";
const uuid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const plans=["alpha","beta"].map((tag,i)=>({tenantSlug:"sports-"+tag+"-"+run,tenantId:uuid(i*4+1),publisherId:uuid(i*4+2),publisherMembershipId:uuid(i*4+3),fixtureId:uuid(i*4+4)}));
const env={NODE_ENV:"development",CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_TEST_INTEGRATION:"1",
  DATABASE_URL:uri,CAMPUSHUB_AUTH_TEST_DATABASE_URL:uri,DATABASE_MIGRATION_URL:uri,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:52342",
  CAMPUSHUB_LOCAL_SPORTS_LIFECYCLE:"1",CAMPUSHUB_LOCAL_SPORTS_LIFECYCLE_PLAN:JSON.stringify(plans)};
describe("exact local sports lifecycle plan",()=>{
  it("accepts only the exact dedicated two-fictional-game plan",()=>{
    expect(localSportsLifecycleFixture(env)?.plans).toEqual(plans);
    expect(localSportsLifecycleFixture({...env,CAMPUSHUB_LOCAL_SPORTS_LIFECYCLE:"0"})).toBeNull();
  });
  it("keeps ordinary draft and production workspaces unchanged",()=>{
    expect(localSportsLifecycleFixture({...env,NODE_ENV:"production"})).toBeNull();
    expect(localSportsLifecycleFixture({...env,CAMPUSHUB_LOCAL_PUBLICATION:"1"})).toBeNull();
  });
  it("rejects a duplicated fictional fixture designation",()=>{
    expect(localSportsLifecycleFixture({...env,CAMPUSHUB_LOCAL_SPORTS_LIFECYCLE_PLAN:JSON.stringify([plans[0],{...plans[1],fixtureId:plans[0]!.fixtureId}])})).toBeNull();
  });
});
