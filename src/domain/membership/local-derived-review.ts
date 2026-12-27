import {isUuid} from "@/domain/identifiers/uuid";
import {isValidTenantSlug} from "@/domain/tenancy/tenant";
export type ReviewKind="derived_year"|"currentness";
export type ReviewLifecycle="verified"|"stale";
export type ReviewProvenance="institution_verified"|"roster_derived";
export type ExistingReviewMember=Readonly<{version:string;year:number|null;provenance:string;lifecycle:string;assurance:string}>;
export type ReviewRequest=Readonly<{tenant:string;version:string;kind:ReviewKind;year:number|null}>;
export type ReviewDecision=Readonly<{tenant:string;requestId:string;version:string;decision:"accept"|"decline";confirm:true}>;
export type FixedReviewEvidence=Readonly<{version:string;kind:ReviewKind;outcome:"year_confirmed"|"current"|"not_current";year:number|null;assurance:string}>;
const shape=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export const isReviewVersion=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(v)&&Number.isFinite(Date.parse(v));
export function parseReviewRequest(raw:unknown):ReviewRequest|null{
 if(!shape(raw,["tenant","version","kind","year"])||typeof raw.tenant!=="string"||!isValidTenantSlug(raw.tenant)||!isReviewVersion(raw.version)||(raw.kind!=="derived_year"&&raw.kind!=="currentness")||typeof raw.year!=="string")return null;
 if(raw.kind==="derived_year"&&!/^[1-9][0-9]?$/.test(raw.year))return null;
 if(raw.kind==="currentness"&&raw.year!=="")return null;
 return {tenant:raw.tenant,version:raw.version,kind:raw.kind,year:raw.year===""?null:Number(raw.year)};
}
export function parseReviewDecision(raw:unknown):ReviewDecision|null{
 if(!shape(raw,["tenant","requestId","version","decision","confirm"])||typeof raw.tenant!=="string"||!isValidTenantSlug(raw.tenant)||!isUuid(raw.requestId)||!isReviewVersion(raw.version)||(raw.decision!=="accept"&&raw.decision!=="decline")||raw.confirm!=="yes")return null;
 return {tenant:raw.tenant,requestId:raw.requestId,version:raw.version,decision:raw.decision,confirm:true};
}
export function requestEligible(member:ExistingReviewMember,request:Pick<ReviewRequest,"version"|"kind"|"year">,years:readonly number[]){
 if(member.version!==request.version||!["L1","L2"].includes(member.assurance)||!["verified","stale"].includes(member.lifecycle))return false;
 if(request.kind==="currentness")return request.year===null;
 return member.lifecycle==="verified"&&(member.provenance==="institution_verified"||member.provenance==="roster_derived")&&member.year!==null&&request.year!==null&&request.year!==member.year&&years.includes(request.year);
}
type Transition={kind:"denied"}|{kind:"accepted"|"declined";year:number|null;lifecycle:ReviewLifecycle;reason:"year_evidence_match"|"current_evidence_match"|"not_current_evidence_match"|"evidence_not_confirmed"};
/** Only explicitly current fixed evidence already bound to the same version by the caller. No assurance/provenance mutation. */
export function reviewedTransition(member:ExistingReviewMember,request:Pick<ReviewRequest,"version"|"kind"|"year">,years:readonly number[],evidence:FixedReviewEvidence|null,choice:"accept"|"decline"):Transition{
 if(!requestEligible(member,request,years)||(member.lifecycle!=="verified"&&member.lifecycle!=="stale"))return {kind:"denied"};
 if(choice==="decline")return {kind:"declined",year:member.year,lifecycle:member.lifecycle,reason:"evidence_not_confirmed"};
 if(!evidence||evidence.version!==member.version||evidence.kind!==request.kind||evidence.assurance!==member.assurance)return {kind:"denied"};
 if(request.kind==="derived_year"){if(evidence.outcome!=="year_confirmed"||evidence.year!==request.year)return {kind:"denied"};return {kind:"accepted",year:request.year,lifecycle:"verified",reason:"year_evidence_match"};}
 if(evidence.year!==null)return {kind:"denied"};
 if(evidence.outcome==="current")return {kind:"accepted",year:member.year,lifecycle:"verified",reason:"current_evidence_match"};
 if(evidence.outcome==="not_current"&&member.lifecycle==="verified")return {kind:"accepted",year:member.year,lifecycle:"stale",reason:"not_current_evidence_match"};
 return {kind:"denied"};
}
