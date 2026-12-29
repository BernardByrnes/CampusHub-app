// A non-authorizing, credential-free proposal descriptor for a future private
// hosted rehearsal. This file is never a runtime authentication gate. It
// deliberately cannot make the existing Netlify build preflight ready.
const proposalKeys = Object.freeze([
  "siteSlug", "origin", "siteId", "repository", "branch", "candidateCommit",
  "plan", "visibility", "provider", "databaseName", "runtimeRole", "migrationRole",
  "stageId", "scope",
]);
const providers = new Set(["neon", "netlify-database", "supabase"]);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const stage = /^[0-9a-f]{12,24}$/;
const site = /^campushub-[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const branch = /^feature\/v14-hosted-test-[a-z0-9][a-z0-9-]{0,40}$/;
const commit = /^[0-9a-f]{40}$/;

export const hostedTestConfigurationInventory = Object.freeze({
  // Metadata and variables are a plan, not enough to admit remote auth.
  runtimeOnly: Object.freeze(["DATABASE_URL", "CAMPUSHUB_AUTH_URL", "CAMPUSHUB_AUTH_SECRET"]),
  migrationOnly: Object.freeze(["DATABASE_MIGRATION_URL"]),
  alwaysDisabled: Object.freeze(["CAMPUSHUB_AUTH_ENGINEERING_MODE", "CAMPUSHUB_HOSTED_TEST_MODE=local-proof (on a deployed host)", "CAMPUSHUB_HOSTED_TEST_MODE=local-learner-proof (on a deployed host)"]),
  pendingProviderEvidence: Object.freeze([
    "Exact identified private project and available Free-team credits",
    "Verified provider endpoint and dedicated fictional database identity",
    "Exact existing migration and ownership/ACL acceptance with separate migration login",
    "Restricted runtime role and serverless pool/session behavior",
    "Reviewed hosted-only application contract and actual deployed browser verification",
  ]),
});

export function validateHostedTestProposal(input) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    return { proposalValid: false, deploymentReady: false, problems: ["proposal_shape"] };
  const keys = Object.keys(input);
  // Do not include user-supplied field names or values in diagnostics.
  if (keys.length !== proposalKeys.length || proposalKeys.some(key => !Object.hasOwn(input,key)) || keys.some(key => !proposalKeys.includes(key)))
    return { proposalValid: false, deploymentReady: false, problems: ["proposal_fields"] };
  const problems = [];
  if (!keys.every(key => typeof input[key] === "string"))
    return { proposalValid: false, deploymentReady: false, problems: ["proposal_value_type"] };
  if (!site.test(input.siteSlug) || input.origin !== "https://" + input.siteSlug + ".netlify.app" || !uuid.test(input.siteId)) problems.push("project_identity");
  if (input.repository !== "BernardByrnes/CampusHub-app" || !branch.test(input.branch) || !commit.test(input.candidateCommit)) problems.push("source_identity");
  if (input.plan !== "free" || input.visibility !== "owner-only" || input.scope !== "fictional-read-only") problems.push("test_scope");
  if (!providers.has(input.provider)) problems.push("provider_choice");
  if (!stage.test(input.stageId) || input.databaseName !== "campushub_stage_" + input.stageId || input.runtimeRole !== "campushub_stage_student_" + input.stageId || input.migrationRole !== "campushub_stage_migrator_" + input.stageId) problems.push("dedicated_database_identities");
  return { proposalValid: problems.length === 0, deploymentReady: false, problems };
}
