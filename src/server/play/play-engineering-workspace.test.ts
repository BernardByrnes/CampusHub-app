import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const state=vi.hoisted(()=>({env:{} as Record<string, unknown>}));
vi.mock("@/server/config/env",()=>({getServerEnv:()=>state.env}));
import {isIsolatedPlayEngineeringWorkspace} from "./play-engineering-workspace";
const url="postgresql://qa:pass@127.0.0.1:59123/campushub_play_1234567890abcdef_auth_test";

describe("Play local fixture-only boundary",()=>{
 beforeEach(()=>{
  state.env={NODE_ENV:"development",CAMPUSHUB_AUTH_ENGINEERING_MODE:true,DATABASE_URL:url,DATABASE_MIGRATION_URL:url,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:39132"};
  vi.stubEnv("CAMPUSHUB_AUTH_TEST_INTEGRATION","1");vi.stubEnv("CAMPUSHUB_AUTH_TEST_DATABASE_URL",url);
 });
 afterEach(()=>vi.unstubAllEnvs());
 it("admits only the exact disposable configuration",()=>{expect(isIsolatedPlayEngineeringWorkspace()).toBe(true)});
 it.each(["production","remote","shared-default","shared-project","wrong-db","query","mismatched","without-opt-in","remote-auth","unsafe-auth-path"])("rejects %s",kind=>{
  if(kind==="production")state.env.NODE_ENV="production";
  if(kind==="remote")state.env.DATABASE_URL=url.replace("127.0.0.1","example.invalid");
  if(kind==="shared-default")state.env.DATABASE_URL=url.replace("59123","5432");
  if(kind==="shared-project")state.env.DATABASE_URL=url.replace("59123","55435");
  if(kind==="wrong-db")state.env.DATABASE_URL=url.replace("campushub_play_","campushub_event_");
  if(kind==="query")state.env.DATABASE_URL=url+"?sslmode=disable";
  if(kind==="mismatched")state.env.DATABASE_MIGRATION_URL=url.replace("59123","59124");
  if(kind==="without-opt-in")vi.stubEnv("CAMPUSHUB_AUTH_TEST_INTEGRATION","0");
  if(kind==="remote-auth")state.env.CAMPUSHUB_AUTH_URL="https://example.invalid";
  if(kind==="unsafe-auth-path")state.env.CAMPUSHUB_AUTH_URL="http://127.0.0.1:39132/path";
  if(kind!=="mismatched"&&typeof state.env.DATABASE_URL==="string"){
   state.env.DATABASE_MIGRATION_URL=state.env.DATABASE_URL;vi.stubEnv("CAMPUSHUB_AUTH_TEST_DATABASE_URL",state.env.DATABASE_URL);
  }
  expect(isIsolatedPlayEngineeringWorkspace()).toBe(false);
 });
});
