import "server-only";
import { readLocalHostedTestContract } from "./local-hosted-proof-contract";
import { readRemoteHostedTestContract } from "./remote-hosted-proof-contract";
import { reviewedRemoteHostedBuild } from "./remote-hosted-build-identity";
/** Only the existing narrow student read-only surfaces may consume this. */
export function readHostedStudentProofContract(env:Readonly<Record<string,string|undefined>>){
 const local=readLocalHostedTestContract(env);
 if(local)return {...local,mode:"local" as const};
 const remote=readRemoteHostedTestContract(env,reviewedRemoteHostedBuild());
 return remote?{...remote,mode:"remote" as const}:null;
}
