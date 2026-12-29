import "server-only";
import { readHostedStudentProofContract } from "@/server/config/hosted-read-proof-contract";

/** A recognizable env string alone is not admission. The caller still resolves
 * fresh auth and membership inside the disposable learner proof on every read. */
export function localHostedOpportunityOrigin(env: Readonly<Record<string,string|undefined>> = process.env): string | null {
  if (env.CAMPUSHUB_HOSTED_TEST_MODE !== "local-learner-proof") return null;
  const proof = readHostedStudentProofContract(env);
  return proof?.mode === "local" && "learnerReadOnly" in proof && proof.learnerReadOnly === true ? proof.origin : null;
}

export function isLocalHostedOpportunityReadMode(): boolean {
  return localHostedOpportunityOrigin() !== null;
}
