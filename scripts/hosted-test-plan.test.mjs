import assert from "node:assert/strict";
import { test } from "node:test";
import { validateHostedTestProposal, hostedTestConfigurationInventory } from "./hosted-test-plan.mjs";
import { currentHostedTestReadiness } from "./hosted-test-preflight.mjs";
const stageId="abcdef123456";
const sample={siteSlug:"campushub-private-test",origin:"https://campushub-private-test.netlify.app",siteId:"00000000-0000-4000-8000-000000000001",repository:"BernardByrnes/CampusHub-app",branch:"feature/v14-hosted-test-candidate",candidateCommit:"a".repeat(40),plan:"free",visibility:"owner-only",provider:"neon",databaseName:"campushub_stage_"+stageId,runtimeRole:"campushub_stage_student_"+stageId,migrationRole:"campushub_stage_migrator_"+stageId,stageId,scope:"fictional-read-only"};
test("a complete metadata-only proposal can be structurally valid but is never deployment approval",()=>{
  for(const provider of ["neon","netlify-database","supabase"]) assert.deepEqual(validateHostedTestProposal({...sample,provider}),{proposalValid:true,deploymentReady:false,problems:[]});
  assert.equal(currentHostedTestReadiness().ready,false);
});
test("rejects wrong site, URL, source branch, repository or immutable identity",()=>{
  for(const change of [{origin:"http://campushub-private-test.netlify.app"},{origin:"https://unrelated.netlify.app"},{origin:"https://campushub-private-test.netlify.app/path"},{siteSlug:"unrelated"},{siteId:"unknown"},{repository:"another/project"},{branch:"main"},{branch:"codex/campus"},{candidateCommit:"main"}]) assert.equal(validateHostedTestProposal({...sample,...change}).proposalValid,false);
});
test("rejects public visibility, paid scope, unrecognized provider and non-fictional mode",()=>{
 for(const change of [{visibility:"public"},{plan:"pro"},{provider:"unknown"},{scope:"real-students"}]) assert.equal(validateHostedTestProposal({...sample,...change}).proposalValid,false);
});
test("rejects shared/default identities and same migrator/runtime or stage mismatch",()=>{
 for(const change of [{databaseName:"postgres"},{databaseName:"neondb"},{runtimeRole:"postgres"},{migrationRole:sample.runtimeRole},{stageId:"not-an-isolated-stage"},{runtimeRole:"campushub_stage_student_000000000000"}]) assert.equal(validateHostedTestProposal({...sample,...change}).proposalValid,false);
});
test("rejects arbitrary fields without echoing keys or secret material; no env values",()=>{
 const r=validateHostedTestProposal({...sample,NOT_A_REAL_SECRET:"invented-synthetic-value"});
 assert.equal(r.proposalValid,false);assert.equal(r.deploymentReady,false);assert.doesNotMatch(JSON.stringify(r),/NOT_A_REAL_SECRET|invented-synthetic-value/);
 for(const v of [null,[],{},{...sample,siteId:42}]) assert.equal(validateHostedTestProposal(v).proposalValid,false);
});
test("inventory separates credential scopes; deployed local engineering and proof modes stay disabled",()=>{
 assert.ok(hostedTestConfigurationInventory.runtimeOnly.includes("DATABASE_URL"));
 assert.ok(!hostedTestConfigurationInventory.runtimeOnly.includes("DATABASE_MIGRATION_URL"));
 assert.deepEqual(hostedTestConfigurationInventory.migrationOnly,["DATABASE_MIGRATION_URL"]);
 assert.ok(hostedTestConfigurationInventory.alwaysDisabled.some(v=>v.includes("local-proof")));
});
