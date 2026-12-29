import "server-only";

import { localGovernanceFixture } from "@/server/governance/local-governance-fixture";

/** Disposable local exercise only. Neither normal app, hosted proof, nor real data can enable this workflow. */
export function localStudentEventProposalMode(env: Readonly<Record<string,string|undefined>> = process.env) {
  return env.CAMPUSHUB_EVENT_PROPOSALS_LOCAL === "1" && !env.CAMPUSHUB_HOSTED_TEST_MODE ? localGovernanceFixture(env) : null;
}
