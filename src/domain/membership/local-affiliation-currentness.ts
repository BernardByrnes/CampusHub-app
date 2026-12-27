import {isUuid} from "@/domain/identifiers/uuid";
import {isValidTenantSlug} from "@/domain/tenancy/tenant";
const VERSION=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
export type AffiliationCurrentness="current"|"due"|"expired";
export function classifyLocalAffiliation(admissionYear:unknown,referenceYear:unknown,lifecycle:unknown,expiryRecorded:boolean):AffiliationCurrentness|null{
 if(typeof admissionYear!=="number"||typeof referenceYear!=="number"||!Number.isInteger(admissionYear)||!Number.isInteger(referenceYear)||admissionYear<2000||admissionYear>2099||referenceYear<admissionYear||referenceYear>2099||typeof expiryRecorded!=="boolean")return null;
 // An immutable recorded expiry is never undone by a backwards fixture clock.
 if(expiryRecorded)return lifecycle==="stale"?"expired":null;
 if(lifecycle!=="verified")return null;
 return referenceYear-admissionYear>=6?"due":"current";
}
export function parseLocalAffiliationRenewal(raw:unknown){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
 const x=raw as Record<string,unknown>;
 if(Object.keys(x).length!==4||!["tenant","membershipId","version","confirmation"].every(k=>Object.hasOwn(x,k))||typeof x.tenant!=="string"||!isValidTenantSlug(x.tenant)||!isUuid(x.membershipId)||typeof x.version!=="string"||!VERSION.test(x.version)||!Number.isFinite(Date.parse(x.version))||x.confirmation!=="yes")return null;
 return {tenant:x.tenant,membershipId:x.membershipId,version:x.version};
}
