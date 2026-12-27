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

/** One completed fictional review cycle; a subsequent year never reuses its expired evidence. */
export function classifyLocalRenewalDecision(f:{admissionYear:number;referenceYear:number;expiryYear:number;expiryVersion:string;renewalVersion:string;decision:unknown;previousVersion:unknown;newVersion:unknown;reviewedYear:unknown;assurance:unknown},m:{version:string;lifecycle:string;assurance:string}):{state:"expired"|"current"|"review_due_again";decision:"accepted"|"declined"}|null{
 if(!Number.isInteger(f.admissionYear)||!Number.isInteger(f.referenceYear)||!Number.isInteger(f.expiryYear)||f.admissionYear<2000||f.referenceYear<f.admissionYear||f.referenceYear>2099||f.expiryYear-f.admissionYear<6||f.expiryVersion!==f.renewalVersion||f.previousVersion!==f.expiryVersion||f.assurance!==m.assurance||!["L1","L2"].includes(m.assurance)||typeof f.reviewedYear!=="number"||!Number.isInteger(f.reviewedYear)||f.reviewedYear<f.expiryYear||f.referenceYear<f.reviewedYear||f.reviewedYear>2099||typeof f.newVersion!=="string"||!VERSION.test(f.newVersion)||m.version!==f.newVersion)return null;
 if(f.decision==="declined")return m.lifecycle==="stale"&&f.newVersion===f.expiryVersion?{state:"expired",decision:"declined"}:null;
 if(f.decision!=="accepted"||m.lifecycle!=="verified"||f.newVersion<=f.expiryVersion)return null;
 // referenceYear is the owner-fixture monotonic effective year, including its maximum observed value.
 return {state:f.referenceYear===f.reviewedYear?"current":"review_due_again",decision:"accepted"};
}
export function parseLocalRenewalDecision(raw:unknown){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
 const x=raw as Record<string,unknown>;
 if(Object.keys(x).length!==5||!["tenant","membershipId","version","decision","confirmation"].every(k=>Object.hasOwn(x,k))||typeof x.tenant!=="string"||!isValidTenantSlug(x.tenant)||!isUuid(x.membershipId)||typeof x.version!=="string"||!VERSION.test(x.version)||!Number.isFinite(Date.parse(x.version))||(x.decision!=="accept"&&x.decision!=="decline")||x.confirmation!=="yes")return null;
 return {tenant:x.tenant,membershipId:x.membershipId,version:x.version,decision:x.decision};
}
