import {isUuid} from "@/domain/identifiers/uuid";
import {isValidTenantSlug} from "@/domain/tenancy/tenant";
const VERSION=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;
export type LocalRosterDecision="accept"|"decline";
export function parseLocalRosterDecision(raw:unknown){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
 const r=raw as Record<string,unknown>;
 if(Object.keys(r).length!==5||!["tenant","membershipId","version","decision","confirmation"].every(k=>Object.hasOwn(r,k))||typeof r.tenant!=="string"||!isValidTenantSlug(r.tenant)||!isUuid(r.membershipId)||typeof r.version!=="string"||!VERSION.test(r.version)||!Number.isFinite(Date.parse(r.version))||!(r.decision==="accept"||r.decision==="decline")||r.confirmation!=="yes")return null;
 return {tenant:r.tenant,membershipId:r.membershipId,version:r.version,decision:r.decision as LocalRosterDecision};
}
export function localRosterTransition(current:{assurance:string;lifecycle:string},decision:LocalRosterDecision,evidenceMatched:boolean){
 if(current.assurance!=="L0"||current.lifecycle!=="pending_review")return null;
 if(decision==="decline")return {assurance:"L0",lifecycle:"pending_review",reason:"no_match_confirmed",decision:"declined"} as const;
 return evidenceMatched?{assurance:"L2",lifecycle:"verified",reason:"fictional_roster_match",decision:"accepted"} as const:null;
}
