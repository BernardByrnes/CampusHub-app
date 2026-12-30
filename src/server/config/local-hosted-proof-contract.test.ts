import { describe, it, expect } from "vitest";
import { readLocalHostedTestContract } from "./local-hosted-proof-contract";
const run="abcdef0123456789";
const base=()=>({NODE_ENV:"production",CAMPUSHUB_AUTH_ENGINEERING_MODE:"false",CAMPUSHUB_HOSTED_TEST_MODE:"local-proof",
 CAMPUSHUB_AUTH_URL:"https://127.0.0.1:41799",CAMPUSHUB_AUTH_SECRET:"a".repeat(64),
 DATABASE_URL:"postgresql://campushub_hosted_student_"+run+":"+"b".repeat(64)+"@127.0.0.1:57891/campushub_hosted_local_"+run+"_auth_test"});
describe("local production-mode hosted testing contract",()=>{
 it("returns only a narrow, non-secret local proof configuration",()=>expect(readLocalHostedTestContract(base())).toEqual({run,database:"campushub_hosted_local_"+run+"_auth_test",role:"campushub_hosted_student_"+run,origin:"https://127.0.0.1:41799"}));
 it("does not support remote origins or managed databases before qualification",()=>{
  expect(readLocalHostedTestContract({...base(),CAMPUSHUB_AUTH_URL:"https://campushub-test.netlify.app"})).toBeNull();
  expect(readLocalHostedTestContract({...base(),DATABASE_URL:base().DATABASE_URL.replace("127.0.0.1","db.example.invalid")})).toBeNull();
  expect(readLocalHostedTestContract({...base(),CAMPUSHUB_HOSTED_TEST_MODE:"netlify"})).toBeNull();
 });
 it("keeps ordinary production and all local engineering fixture combinations closed",()=>{
  for(const modification of [{CAMPUSHUB_HOSTED_TEST_MODE:""},{NODE_ENV:"development"},{CAMPUSHUB_AUTH_ENGINEERING_MODE:"true"},{CAMPUSHUB_LOCAL_EVENT_PUBLISH:"1"},{CAMPUSHUB_AUTH_TEST_INTEGRATION:"1"},{DATABASE_MIGRATION_URL:base().DATABASE_URL},{CAMPUSHUB_AUTH_URL:"http://127.0.0.1:41799"}]) expect(readLocalHostedTestContract({...base(),...modification})).toBeNull();
 });
 it("rejects mismatching names, default/shared ports, origin components or weak credentials",()=>{
  for(const d of [base().DATABASE_URL.replace(run,"0000000000000000"),base().DATABASE_URL.replace("57891","55435"),base().DATABASE_URL+"?sslmode=disable",base().DATABASE_URL.replace("b".repeat(64),"bad")])expect(readLocalHostedTestContract({...base(),DATABASE_URL:d})).toBeNull();
  for(const u of ["https://127.0.0.1:41799/path","https://127.0.0.1:41799?x=1","https://127.0.0.1:57891","https://user@127.0.0.1:41799"])expect(readLocalHostedTestContract({...base(),CAMPUSHUB_AUTH_URL:u})).toBeNull();
  expect(readLocalHostedTestContract({...base(),CAMPUSHUB_AUTH_SECRET:"weak"})).toBeNull();
 });
});

it("explicit broader fictional learner rehearsal is still local-only and rejects Netlify context",()=>{
 const learner={...base(),CAMPUSHUB_HOSTED_TEST_MODE:"local-learner-proof"};
 expect(readLocalHostedTestContract(learner)).toMatchObject({learnerReadOnly:true,run});
 expect(readLocalHostedTestContract(base())).not.toHaveProperty("learnerReadOnly");
 for(const extra of [{SITE_ID:"anything"},{NETLIFY:"true"},{URL:"https://campushub-test.netlify.app"},{CAMPUSHUB_AUTH_URL:"https://campushub-test.netlify.app"},{DATABASE_URL:learner.DATABASE_URL.replace("127.0.0.1","db.example.invalid")},{DATABASE_URL:learner.DATABASE_URL.replace("57891","55435")}])expect(readLocalHostedTestContract({...learner,...extra})).toBeNull();
});

it("keeps exact V4 local-only admission isolated and requires separate fixture identity",()=>{
 const e={...base(),CAMPUSHUB_HOSTED_TEST_MODE:"local-learner-v4-proof",CAMPUSHUB_V4_LOCAL_SOURCE_COMMIT:"a".repeat(40),CAMPUSHUB_V4_LOCAL_ANCHOR_SHA256:"b".repeat(64)};
 expect(readLocalHostedTestContract(e)).toMatchObject({learnerReadOnly:true,learnerRevision:"fictional-v4",v4SourceCommit:"a".repeat(40),anchorSha256:"b".repeat(64)});
 for(const change of [{NETLIFY:"true"},{SITE_ID:"fake"},{URL:"https://example.invalid"},{CAMPUSHUB_V4_LOCAL_SOURCE_COMMIT:"wrong"},{CAMPUSHUB_V4_LOCAL_ANCHOR_SHA256:"wrong"},{CAMPUSHUB_HOSTED_TEST_MODE:"local-learner-proof"},{CAMPUSHUB_HOSTED_TEST_MODE:"remote-learner-v4-proof"}])expect(readLocalHostedTestContract({...e,...change})).toBeNull();
});
