import "server-only";
import {localPendingMembershipFixture} from "./local-pending-membership-fixture";
export async function localRosterReviewActor(headers:Headers,tenantSlug?:string){
 try{
  const f=localPendingMembershipFixture();
  if(!f?.plan.rosterReviews||headers.get("host")!==new URL(f.origin).host)return null;
  const {getAuth,readCurrentMfaSession}=await import("@/server/auth/auth"),auth=getAuth();if(!auth)return null;
  const current=await auth.api.getSession({headers,query:{disableCookieCache:true}});
  if(!current||!current.user.email.endsWith("@example.invalid")||!current.user.emailVerified||current.session.userId!==current.user.id||typeof current.session.id!=="string"||!current.session.id)return null;
  const pair=f.plan.rosterReviews.find(p=>(p.applicantSubjectId===current.user.id||p.reviewerSubjectId===current.user.id)&&(tenantSlug===undefined||p.tenantSlug===tenantSlug));
  if(!pair)return null;
  const kind=pair.applicantSubjectId===current.user.id?"student" as const:"reviewer" as const;
  const proof=kind==="reviewer"?await readCurrentMfaSession(headers):null;
  if(kind==="reviewer"&&(!proof||proof.identitySubjectId!==current.user.id||proof.sessionId!==current.session.id))return null;
  return {kind,subjectId:current.user.id,sessionId:current.session.id,plan:pair,proof,claimEnabled:f.claimEnabled};
 }catch{return null}
}
