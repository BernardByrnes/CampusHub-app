import assert from "node:assert/strict";
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { currentHostedTestReadiness } from "./hosted-test-preflight.mjs";
const path = fileURLToPath(new URL("./hosted-test-preflight.mjs", import.meta.url));
const run = (args, env = {}) => spawnSync(process.execPath, [path, ...args], { env, encoding: "utf8" });
test("unqualified source has explicit HOLD and blocker list", () => {
  const r = currentHostedTestReadiness();
  assert.equal(r.ready, false);
  assert.equal(r.blockers.length, 4);
});
test("read-only report works and does not expose environment values", () => {
  const r = run(["--report"], { DATABASE_URL: "never-print-this-fixture-value", CAMPUSHUB_AUTH_SECRET: "another-invented-fixture-value" });
  assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout), currentHostedTestReadiness());
  assert.equal(r.stderr, "");
});
test("deployment assertion fails closed even with environment overrides", () => {
  const r = run(["--assert-ready"], { NODE_ENV: "production", CAMPUSHUB_AUTH_ENGINEERING_MODE: "true", CAMPUSHUB_HOSTED_TEST: "true", NETLIFY: "true" });
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).ready, false);
});
test("unknown or missing flags do not imply permission", () => {
  assert.equal(run([]).status, 2);
  assert.equal(run(["--deploy"]).status, 2);
});
test("prospective Netlify build invokes HOLD before Next, pins Node24 and has no migration or secret configuration", () => {
  const c = readFileSync(new URL("../netlify.toml", import.meta.url), "utf8");
  assert.match(c, /command = "node scripts\/hosted-test-preflight\.mjs --assert-ready && npm run build"/);
  assert.match(c, /publish = "\.next"/);
  assert.match(c, /NODE_VERSION = "24"/);
  assert.doesNotMatch(c, /DATABASE_URL|SECRET|db:migrate|NODE_ENV\s*=/);
});
