import assert from "node:assert/strict";
import {test} from "node:test";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {readFileSync} from "node:fs";
import {createHash,X509Certificate} from "node:crypto";
import {rootCertificates} from "node:tls";
import {currentHostedTestReadiness} from "./hosted-test-preflight.mjs";
const path=fileURLToPath(new URL("./hosted-test-preflight.mjs",import.meta.url));
const run=(args,env={})=>spawnSync(process.execPath,[path,...args],{env,encoding:"utf8"});
const hash=b=>createHash("sha256").update(b).digest("hex");
const ca=rootCertificates.find(c=>new X509Certificate(c).ca);
const identity={siteId:"00000000-0000-4000-8000-000000000001",siteName:"campushub-fixture",origin:"https://campushub-fixture.netlify.app",role:"campushub_stage_student_0123456789abcdef",login:"campushub_stage_student_0123456789abcdef.fictional-provider",hostname:"db.example.invalid",database:"postgres",port:5432,tls:"pinned-ca",caSha256:hash(ca)};
const raw=Buffer.from(JSON.stringify(identity)),pin={identitySha256:hash(raw),branch:"feature/fixture-stage"};
const env={NETLIFY:"true",CONTEXT:"production",BRANCH:pin.branch,COMMIT_REF:"a".repeat(40),CAMPUSHUB_REVIEWED_STAGE_RELEASE_COMMIT:"a".repeat(40),
 URL:identity.origin,SITE_ID:identity.siteId,SITE_NAME:identity.siteName,CAMPUSHUB_AUTH_URL:identity.origin,CAMPUSHUB_HOSTED_TEST_MODE:"remote-proof",CAMPUSHUB_AUTH_ENGINEERING_MODE:"false",CAMPUSHUB_AUTH_SECRET:"b".repeat(64),
 DATABASE_URL:"postgresql://"+identity.login+":"+"c".repeat(64)+"@"+identity.hostname+":"+identity.port+"/"+identity.database+"?sslmode=verify-full",CAMPUSHUB_DATABASE_CA_B64:Buffer.from(ca).toString("base64"),CAMPUSHUB_REVIEWED_STAGE_IDENTITY:raw.toString("base64")};
test("unqualified empty environment still holds",()=>{const r=currentHostedTestReadiness({});assert.equal(r.ready,false);assert.equal(r.blockers.length,3)});
test("report never prints sensitive values",{concurrency:false},()=>{const r=run(["--report"],{DATABASE_URL:"never-print-this-fixture-value",CAMPUSHUB_AUTH_SECRET:"another-invented-fixture-value"});assert.equal(r.status,0);assert.equal(JSON.parse(r.stdout).ready,false);assert.doesNotMatch(r.stdout+r.stderr,/never-print-this|another-invented/);});
test("a reviewed exact synthetic identity can pass only the strict build configuration",()=>{
 assert.equal(currentHostedTestReadiness(env,pin).ready,true);
 for(const change of [{NETLIFY:"false"},{CONTEXT:"deploy-preview"},{BRANCH:"main"},{COMMIT_REF:"b".repeat(40)},{SITE_ID:"wrong"},{URL:"https://other.invalid"},{CAMPUSHUB_AUTH_URL:"http://other.invalid"},{CAMPUSHUB_HOSTED_TEST_MODE:"local-proof"},{CAMPUSHUB_AUTH_ENGINEERING_MODE:"true"},{DATABASE_MIGRATION_URL:env.DATABASE_URL},{CAMPUSHUB_LOCAL_EVENTS:"1"},{NODE_TLS_REJECT_UNAUTHORIZED:"0"},{CAMPUSHUB_AUTH_SECRET:"weak"},{DATABASE_URL:env.DATABASE_URL.replace("verify-full","require")},{DATABASE_URL:env.DATABASE_URL.replace(identity.login,"postgres")},{CAMPUSHUB_DATABASE_CA_B64:env.CAMPUSHUB_DATABASE_CA_B64+"\n"},{CAMPUSHUB_DATABASE_CA:ca},{CAMPUSHUB_REVIEWED_STAGE_IDENTITY:"not-the-reviewed-identity"}]){
  assert.equal(currentHostedTestReadiness({...env,...change},pin).ready,false);
 }
});
test("the actual compiled pin rejects even a well-formed different synthetic environment",()=>{const r=run(["--assert-ready"],env);assert.equal(r.status,1);assert.equal(JSON.parse(r.stdout).ready,false)});
test("unknown or missing flags fail",()=>{assert.equal(run([]).status,2);assert.equal(run(["--deploy"]).status,2)});
test("Netlify build runs the exact preflight before Next, pins Node24 and has no migration or secrets",()=>{
 const c=readFileSync(new URL("../netlify.toml",import.meta.url),"utf8");assert.match(c,/command = "node scripts\/hosted-test-preflight\.mjs --assert-ready && npm run build"/);assert.match(c,/publish = "\.next"/);assert.match(c,/NODE_VERSION = "24"/);assert.doesNotMatch(c,/DATABASE_URL|SECRET|db:migrate|NODE_ENV\s*=/);
});
