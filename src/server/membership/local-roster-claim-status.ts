import "server-only";
import {sql} from "drizzle-orm";
import {db,type CampusHubDatabase} from "@/server/db/client";
import type {TrustedRequestContext} from "@/domain/authorization/trusted-request-context";
import {localPendingMembershipFixture} from "./local-pending-membership-fixture";
import {localRosterClaimConfigured} from "./local-roster-claim-mode";
export type LocalClaimStatus=Readonly<{state:"reserved"|"held"|null;frozen:boolean;disputeRequested:boolean}>;
type Reader=Pick<CampusHubDatabase,"execute">;
/** Only exact already-admitted local tenant/member, minimal masked own status. No slot, opponent, or raw claims. */
export async function readLocalClaimStatus(reader:Reader,tenantId:string,membershipId:string):Promise<LocalClaimStatus|null>{
 const r=await reader.execute<{state:"reserved"|"held"|null;frozen:boolean;dispute_requested:boolean}>(sql`SELECT state,frozen,dispute_requested FROM local_roster_claim_status WHERE tenant_id=${tenantId} AND membership_id=${membershipId} LIMIT 2`);
 const a=r.rows[0];if(r.rows.length!==1||!(a.state===null||a.state==="reserved"||a.state==="held")||typeof a.frozen!=="boolean"||typeof a.dispute_requested!=="boolean"||a.frozen&&a.state===null||a.dispute_requested&&(!a.frozen||a.state!=="held"))return null;
 return {state:a.state,frozen:a.frozen,disputeRequested:a.dispute_requested};
}
/** Exact claim-fixture effective context cut-off only; no canonical assurance/provenance rewrite. */
export async function localRosterClaimContextCode(context:TrustedRequestContext):Promise<"VERIFICATION_CLAIM_FROZEN"|"TENANT_SCOPE_NOT_FOUND"|null>{
 if(!localRosterClaimConfigured())return null;
 try{
  const f=localPendingMembershipFixture();if(!f?.claimEnabled||!f.plan.rosterReviews)return "TENANT_SCOPE_NOT_FOUND";
  const pair=f.plan.rosterReviews.find(p=>p.tenantId===context.tenantId&&p.applicantSubjectId===context.identitySubjectId);
  if(!pair)return f.plan.rosterReviews.some(p=>p.tenantId===context.tenantId&&p.reviewerSubjectId===context.identitySubjectId&&p.reviewerMembershipId===context.membershipId)?null:"TENANT_SCOPE_NOT_FOUND";
  const s=await readLocalClaimStatus(db,context.tenantId,context.membershipId);
  if(!s)return "TENANT_SCOPE_NOT_FOUND";
  if(s.frozen)return "VERIFICATION_CLAIM_FROZEN";
  if(context.assuranceLevel==="L2"&&(s.state!=="reserved"||context.membershipStatus!=="verified"))return "TENANT_SCOPE_NOT_FOUND";
  return null;
 }catch{return "TENANT_SCOPE_NOT_FOUND"}
}
