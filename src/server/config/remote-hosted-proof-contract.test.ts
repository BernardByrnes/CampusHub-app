import {Pool} from "pg";
import {reviewedRemoteHostedBuild} from "./remote-hosted-build-identity";
import {readHostedStudentProofContract} from "./hosted-read-proof-contract";
import {describe,it,expect} from "vitest";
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
