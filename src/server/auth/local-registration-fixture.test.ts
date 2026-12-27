import {describe,it,expect,vi,afterEach} from "vitest";
vi.mock("server-only",()=>({}));
import {localRegistrationFixture,localRegistrationConfigured,serializeLocalRegistration} from "./local-registration-fixture";
const run="0123456789abcdef",plans=["alpha","beta"].map((tag,i)=>({tenantId:"a0000000-0000-4000-8000-"+String(i+1).padStart(12,"0"),tenantSlug:"registration-"+tag+"-"+run}));
const db="postgresql://campushub_local_registration_"+run+":"+"a".repeat(64)+"@127.0.0.1:61234/campushub_local_registration_"+run+"_auth_test";
const env=()=>({NODE_ENV:"development",CAMPUSHUB_LOCAL_REGISTRATION:"1",CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_TEST_INTEGRATION:"1",DATABASE_URL:db,DATABASE_MIGRATION_URL:db,CAMPUSHUB_AUTH_TEST_DATABASE_URL:db,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:61345",CAMPUSHUB_LOCAL_REGISTRATION_PLAN:JSON.stringify(plans)});
afterEach(()=>vi.unstubAllEnvs());
describe("exact local registration fixture",()=>{
 it("only isolated same loopback DB/login/plan and exclusive development mode; malformed mode fails closed",()=>{
 expect(localRegistrationFixture(env())?.plans).toEqual(plans);
 expect(localRegistrationConfigured({...env(),CAMPUSHUB_LOCAL_REGISTRATION:"0"})).toBe(true);
 for(const x of [{...env(),NODE_ENV:"production"},{...env(),CAMPUSHUB_LOCAL_REGISTRATION:"0"},{...env(),DATABASE_MIGRATION_URL:"bad"},{...env(),CAMPUSHUB_LOCAL_POLL:"1"},{...env(),CAMPUSHUB_LOCAL_REGISTRATION_PLAN:JSON.stringify([plans[0],plans[0]])}])expect(localRegistrationFixture(x)).toBeNull();
 });
 it("serializes actual work and rejects malformed configured mode rather than executing",async()=>{
 for(const[k,v]of Object.entries(env()))vi.stubEnv(k,v);
 const order:string[]=[];let release=()=>{};const barrier=new Promise<void>(r=>{release=r});
 const first=serializeLocalRegistration(async()=>{order.push("start");await barrier;order.push("finish")});
 const second=serializeLocalRegistration(async()=>{order.push("second")});
 await Promise.resolve();expect(order).toEqual(["start"]);release();await Promise.all([first,second]);expect(order).toEqual(["start","finish","second"]);
 vi.stubEnv("CAMPUSHUB_LOCAL_REGISTRATION","0");await expect(serializeLocalRegistration(async()=>{throw Error("unexpected")})).rejects.toThrow("Local registration unavailable");
 });
});