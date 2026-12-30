import "server-only";
import { createHash } from "node:crypto";
import type { ReviewedRemoteHostedIdentity } from "./remote-hosted-proof-contract";
// Keep this reviewed literal in TypeScript to maintain the production import boundary.
// Exact separately verified V3 owner anchor and V4 review identity; hosted transition and publication remain separately authorized.
const REVIEWED_STAGE_IDENTITY_SHA256 = "9c6dd79ac6165088b83823989666eb6da744a190ba5e2d16110ed12f13eadda0";

// The exact identity is supplied privately as non-secret configuration, but
// authorization is compiled into this reviewed source as a SHA-256 pin. No
// unpinned environment, request value, or local fixture may create admission.
export function reviewedRemoteHostedBuild():ReviewedRemoteHostedIdentity|null {
  const raw=process.env.CAMPUSHUB_REVIEWED_STAGE_IDENTITY,sha256=REVIEWED_STAGE_IDENTITY_SHA256;
  if(sha256==="0".repeat(64)||!raw||raw.length>4096||!/^[A-Za-z0-9+/]+={0,2}$/.test(raw)||!/^[a-f0-9]{64}$/.test(sha256))return null;
  const decoded=Buffer.from(raw,"base64");
  if(decoded.toString("base64")!==raw||createHash("sha256").update(decoded).digest("hex")!==sha256)return null;
  try {
    const text=decoded.toString("utf8");
    if(!Buffer.from(text,"utf8").equals(decoded))return null;
    const id:unknown=JSON.parse(text);
    return id!==null&&typeof id==="object"&&!Array.isArray(id)?Object.freeze(id as ReviewedRemoteHostedIdentity):null;
  } catch {return null}
}
