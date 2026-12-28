// Non-authorizing preflight for the unqualified hosted-testing candidate.
// No service access, account credentials, environment values, or deployment.
// A reviewed future candidate must replace this HOLD with actual provider and
// integration evidence; flags must never turn a local fixture into hosted auth.
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

export const currentHostedTestReadiness = () => ({
  scope: "isolated-hosted-test-preparation",
  ready: false,
  blockers: [
    "Private hosting and available free-team quota not verified.",
    "Actual remote-host admission and serverless session behavior not qualified.",
    "Actual managed PostgreSQL service migration and restricted runtime permissions not verified.",
    "Actual deployed owner sign-in and signed two-campus app journey not verified.",
  ],
  action: "Do not publish this candidate. See HOSTED_TEST_READINESS.md.",
});

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.length !== 1 || !["--report", "--assert-ready"].includes(args[0])) {
    console.error("Use --report or --assert-ready.");
    process.exitCode = 2;
  } else {
    const report = currentHostedTestReadiness();
    console.log(JSON.stringify(report));
    if (args[0] === "--assert-ready" && !report.ready) process.exitCode = 1;
  }
}
