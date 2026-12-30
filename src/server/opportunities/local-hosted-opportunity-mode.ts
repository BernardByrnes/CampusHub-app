import "server-only";
import { readHostedStudentProofContract } from "@/server/config/hosted-read-proof-contract";

/** A recognizable env string alone is not admission. The caller still resolves
 * fresh auth and membership inside the disposable learner proof on every read. */
export function localHostedOpportunityOrigin(env: Readonly<Record<string,string|undefined>> = process.env): string | null {
  if (!["local-learner-proof","remote-learner-proof","local-learner-v4-proof","remote-learner-v4-proof"].includes(env.CAMPUSHUB_HOSTED_TEST_MODE??"")) return null;
  const proof = readHostedStudentProofContract(env);
  return ((proof?.mode === "local" && proof.learnerReadOnly === true)||(proof?.mode==="remote"&&(proof.learnerRevision==="fictional-v3"||proof.learnerRevision==="fictional-v4"))) ? proof.origin : null;
}

export function isLocalHostedOpportunityReadMode(): boolean {
  return localHostedOpportunityOrigin() !== null;
}
