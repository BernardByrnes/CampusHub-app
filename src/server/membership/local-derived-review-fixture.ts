import "server-only";
import {localProfileFixture} from "./local-profile-fixture";
import {localAffiliationReviewActor} from "./local-affiliation-fixture";
/** Fixed test-only synthetic actors. This is never a canonical role, and only the exact profile-review local mode may use it. */
export async function localDerivedReviewActor(requestHeaders:Headers,tenantSlug?:string){
 try{
  const fixture=localProfileFixture();if(!fixture?.reviewEnabled)return localAffiliationReviewActor(requestHeaders,tenantSlug);if(!process.env.CAMPUSHUB_AUTH_URL||requestHeaders.get("host")!==new URL(process.env.CAMPUSHUB_AUTH_URL).host)return null;
  const {getAuth}=await import("@/server/auth/auth"),auth=getAuth();if(!auth)return null;
  const current=await auth.api.getSession({headers:requestHeaders,query:{disableCookieCache:true}});
  if(!current||!current.user.email.endsWith("@example.invalid")||!current.user.emailVerified||current.session.userId!==current.user.id||typeof current.session.id!=="string"||!current.session.id)return null;
  const plan=fixture.reviewPlans.find(p=>(p.studentId===current.user.id||p.reviewerSubjectId===current.user.id)&&(tenantSlug===undefined||p.tenantSlug===tenantSlug));
  if(!plan)return null;
  return {kind:plan.studentId===current.user.id?"student" as const:"reviewer" as const,subjectId:current.user.id,sessionId:current.session.id,plan,integrated:false as const};
 }catch{return null}
}
