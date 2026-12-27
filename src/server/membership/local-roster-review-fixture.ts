import "server-only";
import {localPendingMembershipFixture} from "./local-pending-membership-fixture";
export async function localRosterReviewActor(headers:Headers,tenantSlug?:string,bulkReviewer=false){
 try{
  const f=localPendingMembershipFixture();
  if(!f?.plan.rosterReviews||headers.get("host")!==new URL(f.origin).host||bulkReviewer&&!f.bulkEnabled)return null;
  const {getAuth,readCurrentMfaSession}=await import("@/server/auth/auth"),auth=getAuth();if(!auth)return null;
  const current=await auth.api.getSession({headers,query:{disableCookieCache:true}});
  if(!current||!current.user.email.endsWith("@example.invalid")||!current.user.emailVerified||current.session.userId!==current.user.id||typeof current.session.id!=="string"||!current.session.id)return null;
  const pair=f.plan.rosterReviews.find(p=>(p.applicantSubjectId===current.user.id||p.reviewerSubjectId===current.user.id)&&(tenantSlug===undefined||p.tenantSlug===tenantSlug));
  if(!pair)return null;
  const kind=pair.applicantSubjectId===current.user.id?"student" as const:"reviewer" as const;
  // Existing individual review entry points are not a second bulk admin path.
  if(bulkReviewer&&kind!=="reviewer"||f.bulkEnabled&&kind==="reviewer"&&!bulkReviewer)return null;
  const proof=kind==="reviewer"?await readCurrentMfaSession(headers):null;
  if(kind==="reviewer"&&(!proof||proof.identitySubjectId!==current.user.id||proof.sessionId!==current.session.id))return null;
  const bulkPlans=bulkReviewer?f.plan.rosterReviews.filter(p=>p.tenantId===pair.tenantId&&p.reviewerSubjectId===pair.reviewerSubjectId&&p.reviewerMembershipId===pair.reviewerMembershipId):[];
  if(bulkReviewer&&bulkPlans.length!==5)return null;
  if(f.onboarding&&kind==="student"){
     const {db}=await import("@/server/db/client"),{localOnboardingApplicantScope}=await import("./local-onboarding-scope");
     const bound=await localOnboardingApplicantScope(db,current.user.id,current.session.id);if(bound?.tenantId!==pair.tenantId||bound.tenantSlug!==pair.tenantSlug)return null;
    }
    return {kind,subjectId:current.user.id,sessionId:current.session.id,plan:pair,proof,claimEnabled:f.claimEnabled,bulkPlans,onboarding:f.onboarding,governance:f.governance};
 }catch{return null}
}
