import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { getAuth } from "@/server/auth/auth";
import { getServerEnv } from "@/server/config/env";
import { and,eq } from "drizzle-orm";
import { DrizzleMembershipRepository } from "@/server/repositories/membership-repository";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import { readHostedStudentProofContract } from "@/server/config/hosted-read-proof-contract";
import { db } from "@/server/db/client";
import { campuses } from "@/server/db/schema";
import { profileAssuranceText,profileProvenanceText } from "@/domain/membership/own-profile-display";
import { localProfileFixture } from "./local-profile-fixture";
import { localAffiliationFixture } from "./local-affiliation-fixture";

/** A projection of existing current own fictional Membership facts, never an editor. */
export async function readLocalOwnProfile(tenantSlug:string){
  try{
    const hosted=readHostedStudentProofContract(process.env);
    const profile=localProfileFixture(),affiliation=localAffiliationFixture();
    if(hosted?(profile!==null||affiliation!==null):(!profile&&!affiliation?.integrated))return null;
    const input={mode:"current" as const,expectedTenantSlug:tenantSlug};
    const access=await (hosted?resolveStudentHomeContext(input,undefined,{localHostedReadOnly:true}):resolveStudentHomeContext(input));
    if(access.status!=="READY"||access.tenantSlug!==tenantSlug)return null;
    const current=access.request.context;
    const plan=profile?.plans.find(p=>p.tenantSlug===tenantSlug)??(affiliation?.integrated?affiliation.plans.find(p=>p.tenantSlug===tenantSlug&&p.tenantId===current.tenantId&&p.membershipId===current.membershipId&&p.subjectId===current.identitySubjectId):null);
    // Hosted context resolves the live, separately admitted two-fictional-account
    // session and selected current membership. The engineering fixture still
    // requires its exact predeclared identity tuple. Neither accepts a client ID.
    if(current.tenantStatus!=="active"||current.membershipStatus!=="verified")return null;
    if(!hosted&&(!plan||current.tenantId!==plan.tenantId||current.membershipId!==plan.membershipId||current.identitySubjectId!==("studentId" in plan?plan.studentId:plan.subjectId)))return null;
    const repository=new DrizzleMembershipRepository();
    const membership=await repository.findMembershipByIdForTenant(current.tenantId,current.membershipId);
    if(!membership||membership.id!==current.membershipId||membership.tenantId!==current.tenantId||
      membership.identitySubjectId!==current.identitySubjectId||membership.lifecycle!==current.membershipStatus||
      membership.assuranceLevel!==current.assuranceLevel)return null;
    const facts=await repository.findMembershipAudienceFactsByIdForTenant(current.tenantId,current.membershipId);
    if(!facts||facts.tenantId!==current.tenantId||facts.membershipId!==current.membershipId||!facts.campus.value)return null;
    const location=await db.select({label:campuses.label}).from(campuses)
      .where(and(eq(campuses.tenantId,current.tenantId),eq(campuses.id,facts.campus.value),eq(campuses.status,"active"))).limit(2);
    if(location.length!==1||!location[0]?.label.trim())return null;
    const year=facts.academicYear;
    // A presentation-only, per-signed-session namespace. Uses the already
    // verified own Membership and a fresh same-subject session read. Never
    // sends the raw session ID, membership ID, auth secret or token to UI.
    let presetScope:string|undefined;
    if(!hosted)try{
      const auth=getAuth(),secret=getServerEnv().CAMPUSHUB_AUTH_SECRET;
      if(auth&&secret){
        const session=await auth.api.getSession({headers:await headers(),query:{disableCookieCache:true}});
        if(session?.user.id===current.identitySubjectId&&typeof session.session.id==="string"&&session.session.id.length>0&&session.session.id.length<=256){
          presetScope=createHmac("sha256",secret).update("campushub:private-profile-preset:v1:"+JSON.stringify([current.tenantId,current.membershipId,session.session.id])).digest("hex");
        }
      }
    }catch{/* the optional private appearance stays unavailable; profile facts remain unchanged */}
    return {
      tenantSlug,university:access.request.tenantDisplayName,...(presetScope?{presetScope}:{}),
      membershipState:"Current membership · Verified status",
      assurance:profileAssuranceText(membership.assuranceLevel),
      campus:{value:location[0].label,provenance:profileProvenanceText(facts.campus.provenance)},
      year:{value:year?.value===undefined||year.value===null?"Not provided":"Year "+year.value,
        provenance:profileProvenanceText(year?.provenance??"optional")},
    };
  }catch{return null}
}
