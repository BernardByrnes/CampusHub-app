import {afterEach,describe,expect,it,vi} from "vitest";
const fake=vi.hoisted(()=>({ordinary:vi.fn(),local:vi.fn(),remote:vi.fn(),handler:vi.fn()}));
vi.mock("@/server/auth/auth",()=>({getAuth:fake.ordinary,getLocalHostedStudentAuth:fake.local,getRemoteHostedStudentAuth:fake.remote}));
vi.mock("better-auth/next-js",()=>({toNextJsHandler:fake.handler}));
import {POST} from "./route";
afterEach(()=>{vi.unstubAllEnvs();vi.clearAllMocks()});
describe("unqualified remote deployment request path",()=>{
 it("rejects every requested auth path before any provider is called even with plausible deploy metadata",async()=>{
  const origin="https://campushub-test.netlify.app",run="0123456789abcdef";
  for(const [k,v] of Object.entries({NODE_ENV:"production",CAMPUSHUB_HOSTED_TEST_MODE:"remote-proof",CAMPUSHUB_AUTH_ENGINEERING_MODE:"false",
    CAMPUSHUB_AUTH_URL:origin,CAMPUSHUB_AUTH_SECRET:"c".repeat(64),SITE_ID:"c7c26be6-b6dd-43f9-a980-af0694b2a556",SITE_NAME:"campushub-test",URL:origin,
    DATABASE_URL:"postgresql://campushub_stage_student_"+run+":"+"b".repeat(64)+"@db.example.invalid:6543/postgres?sslmode=verify-full"}))vi.stubEnv(k,v);
  for(const suffix of ["sign-in/email","sign-up/email","two-factor/verify-totp","request-password-reset","sign-in/social"]){
   const r=await POST(new Request(origin+"/api/auth/"+suffix,{method:"POST",headers:{"host":"campushub-test.netlify.app","origin":origin,"content-type":"application/json"},
    body:JSON.stringify({email:"alpha-"+run+"@example.invalid",password:"fictional-test-only",rememberMe:false})}));
   expect(r.status).toBe(503);expect(await r.json()).toEqual({message:"Authentication is unavailable"});
   expect(r.headers.get("cache-control")).toContain("no-store");expect(r.headers.has("set-cookie")).toBe(false);
  }
  for(const callable of Object.values(fake))expect(callable).not.toHaveBeenCalled();
 });
});
