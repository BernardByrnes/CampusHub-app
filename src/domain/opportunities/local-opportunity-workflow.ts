import {isUuid} from "@/domain/identifiers/uuid";
export const localOpportunityOperations=["assess","soft_override","publish","recheck"] as const;
export type LocalOpportunityOperation=typeof localOpportunityOperations[number];
export type LocalOpportunityOutcome="recorded"|"approved"|"published"|"held"|"unchanged"|"existing"|"blocked"|"incomplete"|"review_required"|"stale"|"invalid"|"unavailable"|"failed";
export const softReasons=["WEAK_PROVIDER_EVIDENCE","UNVERIFIABLE_CONTACT","DOMAIN_MISMATCH","REDIRECT"] as const;
export const localOverrideReasons=["independent_confirmation","known_redirect_verified"] as const;
export type LocalOverrideReason=typeof localOverrideReasons[number];
export function localFictionalDestination(value:unknown):value is string{
 if(typeof value!=="string"||value.length>160)return false;
 try{const u=new URL(value);return u.protocol==="https:"&&/^[a-z0-9-]+\.example\.invalid$/.test(u.hostname)&&u.port===""&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/[a-z0-9-]+$/.test(u.pathname)&&u.href===value}catch{return false}
}
export function parseLocalOpportunityInput(v:unknown){
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 const x=v as Record<string,unknown>,keys=x.operation==="soft_override"?["operation","tenant","id","version","confirm","reason"]:["operation","tenant","id","version","confirm"];
 if(Object.keys(x).length!==keys.length||!keys.every(k=>Object.hasOwn(x,k))||typeof x.tenant!=="string"||!/^opportunity-(alpha|beta)-[a-f0-9]{16}$/.test(x.tenant)||!isUuid(x.id)||typeof x.version!=="number"||!Number.isSafeInteger(x.version)||x.version<1||x.version>=2147483647||x.confirm!==true||!localOpportunityOperations.includes(x.operation as LocalOpportunityOperation))return null;
 if(x.operation==="soft_override"&&!localOverrideReasons.includes(x.reason as LocalOverrideReason))return null;
 return {operation:x.operation as LocalOpportunityOperation,tenant:x.tenant,id:x.id,version:x.version,reason:x.operation==="soft_override"?x.reason as LocalOverrideReason:null};
}
export const opportunityOperationLabels:Record<LocalOpportunityOperation,string>={assess:"Record fictional assessment",soft_override:"Approve exact soft flags",publish:"Publish checked version",recheck:"Recheck current publication"};
