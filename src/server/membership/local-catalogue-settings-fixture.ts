import "server-only";
import {localPendingMembershipFixture} from "./local-pending-membership-fixture";
export async function localCatalogueSettingsActor(headers:Headers,tenantSlug?:string){
 try{
  const f=localPendingMembershipFixture();if(!f?.catalogueEnabled||!f.plan.catalogueAdmins||headers.get("host")!==new URL(f.origin).host)return null;
  const {getAuth,readCurrentMfaSession}=await import("@/server/auth/auth"),auth=getAuth();if(!auth)return null;
  const current=await auth.api.getSession({headers,query:{disableCookieCache:true}});
  if(!current||!current.user.email.endsWith("@example.invalid")||!current.user.emailVerified||current.session.userId!==current.user.id||typeof current.session.id!=="string"||!current.session.id)return null;
  const plan=f.plan.catalogueAdmins.find(a=>a.adminSubjectId===current.user.id&&(tenantSlug===undefined||a.tenantSlug===tenantSlug));
  if(!plan)return null;
  const proof=await readCurrentMfaSession(headers);if(!proof||proof.identitySubjectId!==current.user.id||proof.sessionId!==current.session.id)return null;
  return {subjectId:current.user.id,sessionId:current.session.id,plan,proof};
 }catch{return null}
}
