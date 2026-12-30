import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { getAuth } from "@/server/auth/auth";
import { getServerEnv } from "@/server/config/env";
import { and,eq } from "drizzle-orm";
import { DrizzleMembershipRepository } from "@/server/repositories/membership-repository";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import { readHostedStudentProofContract } from "@/server/config/hosted-read-proof-contract";
import { readOwnXpSummaryReadOnly } from "@/server/repositories/own-xp-summary-repository";
import type {OwnXpSummary} from "@/domain/xp/own-xp-summary";
import { db } from "@/server/db/client";
import { campuses } from "@/server/db/schema";
import { profileAssuranceText,profileProvenanceText } from "@/domain/membership/own-profile-display";
import type { Membership } from "@/domain/membership/membership";
import type { MembershipAudienceFacts } from "@/domain/membership/membership-audience";
import { localProfileFixture } from "./local-profile-fixture";
import { localAffiliationFixture } from "./local-affiliation-fixture";

/** One freshly resolved request and own fictional Membership projection, never an editor. */
export async function readOwnProfileRequest(expectedTenantSlug?:string) {
  try {
    const hosted=readHostedStudentProofContract(process.env);
    const profile=localProfileFixture(),affiliation=localAffiliationFixture();
    if(hosted?(profile!==null||affiliation!==null):(!profile&&!affiliation?.integrated))return {status:"UNAVAILABLE" as const};
    const input={mode:"current" as const,expectedTenantSlug};
    const access=await (hosted?resolveStudentHomeContext(input,undefined,{localHostedReadOnly:true,profileAppearance:true}):resolveStudentHomeContext(input));
    if(access.status!=="READY")return access;
    if(expectedTenantSlug!==undefined&&access.tenantSlug!==expectedTenantSlug)return {status:"DENIED" as const};
    const tenantSlug=access.tenantSlug;
    const project=async()=>{
      const current=access.request.context;
      const plan=profile?.plans.find(p=>p.tenantSlug===tenantSlug)??(affiliation?.integrated?affiliation.plans.find(p=>p.tenantSlug===tenantSlug&&p.tenantId===current.tenantId&&p.membershipId===current.membershipId&&p.subjectId===current.identitySubjectId):null);
      if(current.tenantStatus!=="active"||current.membershipStatus!=="verified")return null;
      if(!hosted&&(!plan||current.tenantId!==plan.tenantId||current.membershipId!==plan.membershipId||current.identitySubjectId!==("studentId" in plan?plan.studentId:plan.subjectId)))return null;
      const repository=new DrizzleMembershipRepository();
      let membership:Membership|null,facts:MembershipAudienceFacts|null,campusLabel:string;
      let xpPreview:OwnXpSummary|null|undefined;
      if(hosted){
        // One server request, fresh exact session/context and one additional
        // scoped SQL statement independently re-checking own identity and campus.
        const learner=(hosted.mode==="local"&&hosted.learnerReadOnly===true)||(hosted.mode==="remote"&&(hosted.learnerRevision==="fictional-v3"||hosted.learnerRevision==="fictional-v4"));
        // Both projections independently bind the same freshly verified membership; no extra auth or shared cache.
        const [joined,xp]=await Promise.all([repository.findOwnMembershipCampusProfile(current.tenantId,current.membershipId,current.identitySubjectId),learner?readOwnXpSummaryReadOnly(db,current):undefined]);
        if(!joined)return null;
        if(learner)xpPreview=xp?.kind==="OWN_XP_SUMMARY"?xp.summary:null;
        ({membership,facts,campusLabel}=joined);
      }else{
        membership=await repository.findMembershipByIdForTenant(current.tenantId,current.membershipId);
        if(!membership||membership.id!==current.membershipId||membership.tenantId!==current.tenantId||membership.identitySubjectId!==current.identitySubjectId||membership.lifecycle!==current.membershipStatus||membership.assuranceLevel!==current.assuranceLevel)return null;
        facts=await repository.findMembershipAudienceFactsByIdForTenant(current.tenantId,current.membershipId);
        if(!facts||facts.tenantId!==current.tenantId||facts.membershipId!==current.membershipId||!facts.campus.value)return null;
        const location=await db.select({label:campuses.label}).from(campuses)
          .where(and(eq(campuses.tenantId,current.tenantId),eq(campuses.id,facts.campus.value),eq(campuses.status,"active"))).limit(2);
        if(location.length!==1||!location[0]?.label.trim())return null;
        campusLabel=location[0].label;
      }
      if(!membership||membership.id!==current.membershipId||membership.tenantId!==current.tenantId||membership.identitySubjectId!==current.identitySubjectId||membership.lifecycle!==current.membershipStatus||membership.assuranceLevel!==current.assuranceLevel||!facts||facts.tenantId!==current.tenantId||facts.membershipId!==current.membershipId||!facts.campus.value||!campusLabel.trim())return null;
      const year=facts.academicYear;
      // Existing presentation-only, per-signed-session namespace; no raw identifiers exposed.
      let presetScope:string|undefined=hosted&&typeof access.profilePresetScope==="string"&&/^[a-f0-9]{64}$/.test(access.profilePresetScope)?access.profilePresetScope:undefined;
      if(!hosted)try{
        const auth=getAuth(),secret=getServerEnv().CAMPUSHUB_AUTH_SECRET;
        if(auth&&secret){
          const session=await auth.api.getSession({headers:await headers(),query:{disableCookieCache:true}});
          if(session?.user.id===current.identitySubjectId&&typeof session.session.id==="string"&&session.session.id.length>0&&session.session.id.length<=256){
            presetScope=createHmac("sha256",secret).update("campushub:private-profile-preset:v1:"+JSON.stringify([current.tenantId,current.membershipId,session.session.id])).digest("hex");
          }
        }
      }catch{/* optional private appearance unavailable; facts unchanged */}
      return {
        tenantSlug,university:access.request.tenantDisplayName,...(presetScope?{presetScope}:{}),...(xpPreview!==undefined?{xpPreview}:{}),
        membershipState:"Current membership · Verified status",
        assurance:profileAssuranceText(membership.assuranceLevel),
        campus:{value:campusLabel,provenance:profileProvenanceText(facts.campus.provenance)},
        year:{value:year?.value===undefined||year.value===null?"Not provided":"Year "+year.value,provenance:profileProvenanceText(year?.provenance??"optional")},
      };
    };
    return {status:"READY" as const,profile:await project()};
  }catch{return {status:"UNAVAILABLE" as const}}
}
/** Existing read-only projection seam; still performs exactly one fresh current request. */
export async function readLocalOwnProfile(tenantSlug:string){
  const result=await readOwnProfileRequest(tenantSlug);
  return result.status==="READY"?result.profile:null;
}
