import "server-only";
import type { ReviewedRemoteHostedIdentity } from "./remote-hosted-proof-contract";
// Deliberately unqualified. A separately reviewed hosted build may generate
// this server-only receipt from pinned actual source and verified provider/site.
// No env variable, request field, or local fixture can replace this boundary.
export function reviewedRemoteHostedBuild(): ReviewedRemoteHostedIdentity|null { return null; }
