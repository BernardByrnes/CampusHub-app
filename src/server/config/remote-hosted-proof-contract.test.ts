import {Pool,type ClientBase} from "pg";
import {createHash,X509Certificate} from "node:crypto";
import {rootCertificates} from "node:tls";
import {reviewedRemoteHostedBuild} from "./remote-hosted-build-identity";
import {readHostedStudentProofContract} from "./hosted-read-proof-contract";
import {describe,it,expect,vi} from "vitest";
import {readRemoteHostedTestContract,readRemoteHostedPoolConfig} from "./remote-hosted-proof-contract";
const run="0123456789abcdef";
const identity={origin:"https://campushub-test.netlify.app",siteName:"campushub-test",siteId:"c7c26be6-b6dd-43f9-a980-af0694b2a556",
 sourceCommit:"a".repeat(40),stageId:run,providerProject:"fictional-provider",database:"postgres",role:"campushub_stage_student_"+run,
 login:"campushub_stage_student_"+run+".fictional-provider",hostname:"db.example.invalid",port:6543,tls:"system" as const};
const base=()=>({NODE_ENV:"production",CAMPUSHUB_AUTH_ENGINEERING_MODE:"false",CAMPUSHUB_HOSTED_TEST_MODE:"remote-proof",
 CAMPUSHUB_AUTH_URL:identity.origin,CAMPUSHUB_AUTH_SECRET:"c".repeat(64),URL:identity.origin,SITE_NAME:identity.siteName,SITE_ID:identity.siteId,
 DATABASE_URL:"postgresql://"+identity.login+":"+"d".repeat(64)+"@"+identity.hostname+":6543/postgres?sslmode=verify-full"});
describe("reviewed hosted read-only contract, no environment-only admission",()=>{
 it("admits only exact independently reviewed build identity with reserved host metadata",()=>{
  expect(readRemoteHostedTestContract(base(),identity)).toEqual({run,origin:identity.origin,siteId:identity.siteId,sourceCommit:identity.sourceCommit,providerProject:identity.providerProject,database:identity.database,role:identity.role,login:identity.login,hostname:identity.hostname,port:identity.port,tls:"system"});
 });
 it("absent reviewed build admission stays closed regardless of env flags",()=>expect(readRemoteHostedTestContract(base(),null)).toBeNull());
 it("rejects ordinary mode, local flags, mismatched site/origin and migration secret",()=>{
  for(const f of [{NODE_ENV:"development"},{CAMPUSHUB_AUTH_ENGINEERING_MODE:"true"},{CAMPUSHUB_HOSTED_TEST_MODE:"local-proof"},{CAMPUSHUB_LOCAL_EVENT_PUBLISH:"1"},{CAMPUSHUB_AUTH_TEST_INTEGRATION:"1"},
   {CAMPUSHUB_AUTH_URL:"https://other.invalid"},{URL:"https://other.invalid"},{SITE_NAME:"other"},{SITE_ID:"wrong"},{DATABASE_MIGRATION_URL:base().DATABASE_URL},{CAMPUSHUB_AUTH_SECRET:"weak"}])
   expect(readRemoteHostedTestContract({...base(),...f},identity)).toBeNull();
 });
 it("rejects wrong DB/login/host/port, weak password, insecure or ambiguous TLS settings",()=>{
  for(const d of [base().DATABASE_URL.replace(identity.hostname,"127.0.0.1"),base().DATABASE_URL.replace(identity.hostname,"wrong.example.invalid"),base().DATABASE_URL.replace("6543","5432"),base().DATABASE_URL.replace(identity.login,"postgres"),base().DATABASE_URL.replace("/postgres?","/other?"),base().DATABASE_URL.replace("d".repeat(64),"weak"),base().DATABASE_URL.replace("verify-full","require"),base().DATABASE_URL+"&sslmode=disable",base().DATABASE_URL.replace("?sslmode=verify-full","")])
   expect(readRemoteHostedTestContract({...base(),DATABASE_URL:d},identity)).toBeNull();
 });
 it("accepts dedicated named database when exact independent identity agrees",()=>{
  const db="campushub_stage_"+run,id={...identity,database:db};
  expect(readRemoteHostedTestContract({...base(),DATABASE_URL:base().DATABASE_URL.replace("/postgres?","/"+db+"?")},id)).toMatchObject({database:db});
 });
 it("rejects malformed review identity even if ambient config matches",()=>{
  for(const q of [{sourceCommit:"short"},{stageId:"short"},{role:"postgres"},{providerProject:""},{origin:"http://campushub-test.netlify.app"},{hostname:"localhost"},{database:"live"}])
   expect(readRemoteHostedTestContract(base(),{...identity,...q})).toBeNull();
 });
});

describe("held artifact and explicit client configuration",()=>{
 it("ordinary deployed environment cannot manufacture a reviewed receipt",()=>{
   expect(reviewedRemoteHostedBuild()).toBeNull();
   expect(readHostedStudentProofContract(base())).toBeNull();
   expect(readRemoteHostedPoolConfig(base(),reviewedRemoteHostedBuild())).toBeNull();
 });
 it("constructed pg pool uses explicit strict TLS and bounded connections without URI overrides",async()=>{
   const config=readRemoteHostedPoolConfig(base(),identity);
   expect(config).toMatchObject({host:identity.hostname,port:6543,user:identity.login,database:"postgres",max:2,ssl:{rejectUnauthorized:true}});
   expect(config).not.toHaveProperty("connectionString");
   const pool=new Pool(config!);
   try{expect(pool.options).toMatchObject({max:2,connectionTimeoutMillis:5000,idleTimeoutMillis:10000,ssl:{rejectUnauthorized:true}});expect(pool.totalCount).toBe(0);}
   finally{await pool.end()}
 });
 it("never accepts disabled certificate validation or unreviewed pinned CA material",()=>{
   expect(readRemoteHostedPoolConfig({...base(),NODE_TLS_REJECT_UNAUTHORIZED:"0"},identity)).toBeNull();
   const pinned={...identity,tls:"pinned-ca" as const,caSha256:"c".repeat(64)};
   expect(readRemoteHostedPoolConfig(base(),pinned)).toBeNull();
   expect(readRemoteHostedPoolConfig({...base(),CAMPUSHUB_DATABASE_CA:"not a certificate"},pinned)).toBeNull();
 });
});

describe("verified provider connection setup and private immutable release binding",()=>{
 it("admits canonical pinned CA bytes and rejects conflicting or unreviewed values",()=>{
  const ca=rootCertificates.find(c=>new X509Certificate(c).ca)!;
  const sha=createHash("sha256").update(ca).digest("hex");
  const encoded=Buffer.from(ca).toString("base64");
  const id={...identity,tls:"pinned-ca" as const,caSha256:sha};
  expect(readRemoteHostedPoolConfig({...base(),CAMPUSHUB_DATABASE_CA_B64:encoded},id)?.ssl).toMatchObject({rejectUnauthorized:true,servername:identity.hostname,ca});
  expect(readRemoteHostedPoolConfig({...base(),CAMPUSHUB_DATABASE_CA:ca},id)?.ssl).toMatchObject({ca});
  expect(readRemoteHostedPoolConfig({...base(),CAMPUSHUB_DATABASE_CA_B64:encoded,CAMPUSHUB_DATABASE_CA:ca},id)).toBeNull();
  expect(readRemoteHostedPoolConfig({...base(),CAMPUSHUB_DATABASE_CA_B64:encoded+"\n"},id)).toBeNull();
  expect(readRemoteHostedPoolConfig({...base(),CAMPUSHUB_DATABASE_CA_B64:encoded},identity)).toBeNull();
  expect(readRemoteHostedPoolConfig({...base(),CAMPUSHUB_DATABASE_CA_B64:encoded},{...id,caSha256:"f".repeat(64)})).toBeNull();
 });
 it("sets and checks session options after authentication, awaiting each query",async()=>{
  const config=readRemoteHostedPoolConfig(base(),identity)!;
  expect(config).not.toHaveProperty("statement_timeout");
  expect(config).not.toHaveProperty("application_name");
  const query=vi.fn().mockResolvedValueOnce({rows:[]}).mockResolvedValueOnce({rows:[{timeout:"10s",name:"campushub-fictional-hosted"}]});
  await config.onConnect!({query} as unknown as ClientBase);
  expect(query.mock.calls).toEqual([["select set_config('statement_timeout',$1::text,false),set_config('application_name',$2::text,false)",["10s","campushub-fictional-hosted"]],["select current_setting('statement_timeout') timeout,current_setting('application_name') name"]]);
 });
 it("fails the awaited hook closed when limits are ignored, missing or setup rejects",async()=>{
  const hook=readRemoteHostedPoolConfig(base(),identity)!.onConnect!;
  for(const rows of [[],[{timeout:"0",name:"campushub-fictional-hosted"}],[{timeout:"10s",name:"unknown"}],[{timeout:"10s",name:"campushub-fictional-hosted"},{timeout:"10s",name:"campushub-fictional-hosted"}]]){
   const query=vi.fn().mockResolvedValueOnce({rows:[]}).mockResolvedValueOnce({rows});
   await expect(hook({query} as unknown as ClientBase)).rejects.toThrow(/session settings were not verified/);
  }
  const error=vi.fn().mockRejectedValueOnce(new Error("fixture refused"));
  await expect(hook({query:error} as unknown as ClientBase)).rejects.toThrow();
  expect(error).toHaveBeenCalledTimes(1);
 });
 it("accepts exact identity bytes only, never a caller-selected unpinned fixture",()=>{
  const encoded=Buffer.from(JSON.stringify(identity)).toString("base64");
  try{
   for(const raw of [encoded,encoded+"\n",Buffer.from(JSON.stringify({...identity,siteName:"campushub-other"})).toString("base64")]){
    vi.stubEnv("CAMPUSHUB_REVIEWED_STAGE_IDENTITY",raw);
    expect(reviewedRemoteHostedBuild()).toBeNull();
   }
  }finally{vi.unstubAllEnvs()}
 });
});

it("admits remote learner configuration only with exact reviewed build identity and leaves old v2 unchanged",()=>{
 const e={...base(),CAMPUSHUB_HOSTED_TEST_MODE:"remote-learner-proof"};
 expect(readRemoteHostedTestContract(e,identity)).toMatchObject({learnerRevision:"fictional-v3"});
 expect(readRemoteHostedTestContract(e,null)).toBeNull();
 expect(readRemoteHostedTestContract({...e,CAMPUSHUB_AUTH_ENGINEERING_MODE:"true"},identity)).toBeNull();
 expect(readRemoteHostedTestContract(base(),identity)).not.toHaveProperty("learnerRevision");
 expect(readRemoteHostedPoolConfig(e,identity)).toMatchObject({ssl:{rejectUnauthorized:true}});
});

it("admits V4 only with explicitly versioned reviewed identity and protected anchor commitment",()=>{
 const v4={...identity,learnerRevision:"fictional-v4" as const,anchorSha256:"e".repeat(64)};
 const e={...base(),CAMPUSHUB_HOSTED_TEST_MODE:"remote-learner-v4-proof"};
 expect(readRemoteHostedTestContract(e,v4)).toMatchObject({learnerRevision:"fictional-v4",anchorSha256:v4.anchorSha256});
 expect(readRemoteHostedTestContract(e,identity)).toBeNull();
 expect(readRemoteHostedTestContract(e,{...v4,anchorSha256:"bad"})).toBeNull();
 expect(readRemoteHostedTestContract({...e,CAMPUSHUB_V4_LOCAL_ANCHOR_SHA256:"e".repeat(64)},v4)).toBeNull();
 expect(readRemoteHostedTestContract({...e,CAMPUSHUB_HOSTED_TEST_MODE:"remote-learner-proof"},v4)).toBeNull();
 expect(readRemoteHostedTestContract(base(),v4)).toBeNull();
});
