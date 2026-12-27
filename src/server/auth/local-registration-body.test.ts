import {describe,expect,it} from "vitest";
import {readLocalRegistrationBody,rebuildLocalRegistrationBody} from "./local-registration-body";
const url="http://127.0.0.1:12345/api/auth/sign-in/email";
const req=(body:string,headers:HeadersInit={"Content-Type":"application/json"})=>new Request(url,{method:"POST",headers,body});
describe("single exact local provider body",()=>{
 it("never clones the incoming body; rebuild retains origin/cookie and validated fields",async()=>{
  const raw=req(JSON.stringify({email:"fixture@example.invalid",password:"fictional-password",rememberMe:false}),{"Content-Type":"application/json","Origin":"http://127.0.0.1:12345","Cookie":"fixture=synthetic","Content-Length":"75"});
  Object.defineProperty(raw,"clone",{value:()=>{throw Error("No cloning")}});
  const data=await readLocalRegistrationBody(raw) as Record<string,unknown>;
  expect(raw.bodyUsed).toBe(true);
  const next=rebuildLocalRegistrationBody(raw,data);
  expect(next.headers.get("origin")).toBe("http://127.0.0.1:12345");expect(next.headers.get("cookie")).toBe("fixture=synthetic");expect(next.headers.get("content-length")).toBeNull();
  expect(await next.json()).toEqual(data);
 });
 it("rejects oversized declared or streamed body, malformed JSON and non-JSON",async()=>{
  for(const r of [req("{}",{"Content-Type":"application/json","Content-Length":"4097"}),req("x".repeat(4097)),req("{"),req("{}",{"Content-Type":"text/plain"})])await expect(readLocalRegistrationBody(r)).rejects.toThrow();
 });
 it("accepts exact ordinary TOTP payload as a new body",async()=>{
  const raw=req('{"code":"123456"}');expect(await rebuildLocalRegistrationBody(raw,await readLocalRegistrationBody(raw) as Record<string,unknown>).json()).toEqual({code:"123456"});
 });
});
