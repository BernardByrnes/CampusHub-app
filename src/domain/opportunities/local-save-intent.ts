import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
export type LocalSaveIntent=Readonly<{subject:string;session:string;tenantId:string;membershipId:string;opportunityId:string;
  resourceVersion:number;revision:number;desiredSaved:boolean}>;
export type LocalSaveControl=Readonly<{tenantSlug:string;opportunityId:string;resourceVersion:number;revision:number;saved:boolean;proof:string}>;
export function makeLocalSaveProof(key:string,intent:LocalSaveIntent):string {
  const tuple=[intent.subject,intent.session,intent.tenantId,intent.membershipId,intent.opportunityId,intent.resourceVersion,intent.revision,intent.desiredSaved];
  return createHmac("sha256",Buffer.from(key,"hex")).update("campushub-local-save-v1\0").update(JSON.stringify(tuple)).digest("hex");
}
export function verifyLocalSaveProof(key:string,intent:LocalSaveIntent,proof:string):boolean {
  return /^[a-f0-9]{64}$/.test(proof)&&timingSafeEqual(Buffer.from(makeLocalSaveProof(key,intent),"hex"),Buffer.from(proof,"hex"));
}
