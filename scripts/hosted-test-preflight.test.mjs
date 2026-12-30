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
 for(const change of [{NETLIFY:"false"},{CONTEXT:"deploy-preview"},{BRANCH:"main"},{COMMIT_REF:"b".repeat(40)},{SITE_ID:"wrong"},{URL:"https://other.invalid"},{CAMPUSHUB_AUTH_URL:"http://other.invalid"},{CAMPUSHUB_HOSTED_TEST_MODE:"local-proof"},{CAMPUSHUB_HOSTED_TEST_MODE:"local-learner-proof"},{CAMPUSHUB_AUTH_ENGINEERING_MODE:"true"},{DATABASE_MIGRATION_URL:env.DATABASE_URL},{CAMPUSHUB_LOCAL_EVENTS:"1"},{NODE_TLS_REJECT_UNAUTHORIZED:"0"},{CAMPUSHUB_AUTH_SECRET:"weak"},{DATABASE_URL:env.DATABASE_URL.replace("verify-full","require")},{DATABASE_URL:env.DATABASE_URL.replace(identity.login,"postgres")},{CAMPUSHUB_DATABASE_CA_B64:env.CAMPUSHUB_DATABASE_CA_B64+"\n"},{CAMPUSHUB_DATABASE_CA:ca},{CAMPUSHUB_REVIEWED_STAGE_IDENTITY:"not-the-reviewed-identity"}]){
  assert.equal(currentHostedTestReadiness({...env,...change},pin).ready,false);
 }
});
test("the actual compiled pin rejects even a well-formed different synthetic environment",()=>{const r=run(["--assert-ready"],env);assert.equal(r.status,1);assert.equal(JSON.parse(r.stdout).ready,false)});
test("unknown or missing flags fail",()=>{assert.equal(run([]).status,2);assert.equal(run(["--deploy"]).status,2)});
test("Netlify build runs the exact preflight before Next, pins Node24 and has no migration or secrets",()=>{
 const c=readFileSync(new URL("../netlify.toml",import.meta.url),"utf8");assert.match(c,/command = "node scripts\/hosted-test-preflight\.mjs --assert-ready && npm run build"/);assert.match(c,/publish = "\.next"/);assert.match(c,/NODE_VERSION = "24"/);assert.doesNotMatch(c,/DATABASE_URL|SECRET|db:migrate|NODE_ENV\s*=/);
});

test("previous reviewed V3 build rules remain strict and separate from the pinned V4 artifact",()=>{
 const previous="feature/v14-campus-print-v2-fidelity-release";
 const exactPin={...pin,branch:previous,learnerRevision:"fictional-v3"};
 const reviewedCommit=process.env.CAMPUSHUB_RELEASE_REHEARSAL_COMMIT??"d".repeat(40);
 const e={...env,BRANCH:previous,COMMIT_REF:reviewedCommit,CAMPUSHUB_REVIEWED_STAGE_RELEASE_COMMIT:reviewedCommit};
 assert.equal(currentHostedTestReadiness(e,exactPin).ready,true);
 const v3={...e,CAMPUSHUB_HOSTED_TEST_MODE:"remote-learner-proof"};
 assert.equal(currentHostedTestReadiness(v3,exactPin).ready,true);
 assert.equal(currentHostedTestReadiness(v3,{...pin,branch:previous}).ready,false);
 const priorCommit=reviewedCommit==="7f521be868e851ae68578a9eae483673d79d83cd"?"f".repeat(40):"7f521be868e851ae68578a9eae483673d79d83cd";
 for(const change of [{BRANCH:"feature/v14-governed-learner-campus-print-v2"},{BRANCH:"feature/v14-campus-print-v2-events-list"},{BRANCH:"feature/v14-governed-learner-stage-v3"},{BRANCH:"feature/v14-fresh-list-read-batch"},{BRANCH:"feature/v14-cross-region-navigation"},{BRANCH:"feature/v14-persistent-mobile-shell"},{BRANCH:"feature/v14-persistent-mobile-shell-release"},{BRANCH:"main"},{CONTEXT:"deploy-preview"},{CONTEXT:"branch-deploy"},{NETLIFY:"false"},{COMMIT_REF:priorCommit},{CAMPUSHUB_REVIEWED_STAGE_RELEASE_COMMIT:priorCommit},{COMMIT_REF:"253355f297943caea54afabad08f98f02284013b"},{COMMIT_REF:"not-a-commit",CAMPUSHUB_REVIEWED_STAGE_RELEASE_COMMIT:"not-a-commit"}]){
   const r=currentHostedTestReadiness({...e,...change},exactPin);
   assert.equal(r.ready,false);assert.deepEqual(r.blockers,["Only the exact reviewed Netlify production-branch build is admitted."]);
   const learner=currentHostedTestReadiness({...v3,...change},exactPin);assert.equal(learner.ready,false);assert.deepEqual(learner.blockers,["Only the exact reviewed Netlify production-branch build is admitted."]);
 }
 const actual=JSON.parse(readFileSync(new URL("../src/server/config/remote-hosted-review-pin.json",import.meta.url),"utf8"));
 assert.equal(actual.branch,"feature/v14-governed-demo-v4-rollback-anchor");
 assert.equal(actual.learnerRevision,"fictional-v4");assert.equal(actual.identitySha256,"9c6dd79ac6165088b83823989666eb6da744a190ba5e2d16110ed12f13eadda0");
 assert.equal(currentHostedTestReadiness(v3).ready,false);
});
test("V4 artifact pins one fixture identity and each app has its own exact release branch and commit",()=>{
 const v4={...identity,learnerRevision:"fictional-v4",anchorSha256:"e".repeat(64)},bytes=Buffer.from(JSON.stringify(v4));
 const forward={identitySha256:hash(bytes),branch:"feature/v14-governed-demo-v4",learnerRevision:"fictional-v4"};
 const rollback={...forward,branch:"feature/v14-governed-demo-v4-rollback"};
 const e={...env,BRANCH:forward.branch,CAMPUSHUB_HOSTED_TEST_MODE:"remote-learner-v4-proof",CAMPUSHUB_REVIEWED_STAGE_IDENTITY:bytes.toString("base64")};
 const old={...e,BRANCH:rollback.branch,COMMIT_REF:"d".repeat(40),CAMPUSHUB_REVIEWED_STAGE_RELEASE_COMMIT:"d".repeat(40)};
 assert.equal(currentHostedTestReadiness(e,forward).ready,true);
 assert.equal(currentHostedTestReadiness(old,rollback).ready,true);
 for(const invalid of [{...e,BRANCH:rollback.branch},{...e,COMMIT_REF:old.COMMIT_REF},{...e,CONTEXT:"deploy-preview"},{...e,CAMPUSHUB_HOSTED_TEST_MODE:"remote-learner-proof"},{...e,CAMPUSHUB_V4_LOCAL_SOURCE_COMMIT:"a".repeat(40)},{...e,CAMPUSHUB_REVIEWED_STAGE_IDENTITY:raw.toString("base64")}])assert.equal(currentHostedTestReadiness(invalid,forward).ready,false);
 assert.equal(currentHostedTestReadiness(e).ready,false); // unrelated synthetic identity remains rejected by the exact compiled pin
});
