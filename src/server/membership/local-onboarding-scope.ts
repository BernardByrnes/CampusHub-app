import "server-only";
import {sql} from "drizzle-orm";
import type {CampusHubDatabase} from "@/server/db/client";
import {localOnboardingFixture,type LocalOnboardingPlan} from "./local-onboarding-fixture";
type Reader=Pick<CampusHubDatabase,"execute">;
type Fixture=NonNullable<ReturnType<typeof localOnboardingFixture>>;
async function exactDatabase(r:Reader,f:Fixture){
 const rows=(await r.execute<{db:string;login:string;role:string}>(sql`SELECT current_database() db,session_user login,current_user role`)).rows;
 return rows.length===1&&rows[0].db===f.database&&rows[0].login===f.role&&rows[0].role===f.role;
}
export async function localOnboardingApplicantScope(r:Reader,subject:string,session:string){
 const f=localOnboardingFixture(),p=f?.plans.find(v=>v.applicantSubjectId===subject);if(!f||!p||!session)return null;
 try{
  if(!await exactDatabase(r,f))return null;
  const rows=(await r.execute<{tenant_id:string;slug:string}>(sql`SELECT * FROM public.local_onboarding_applicant_scope(${subject},${session})`)).rows;
  return rows.length===1&&rows[0].tenant_id===p.tenantId&&rows[0].slug===p.tenantSlug?{tenantId:p.tenantId,tenantSlug:p.tenantSlug}:null;
 }catch{return null}
}
type Pair=Pick<LocalOnboardingPlan,"tenantId"|"tenantSlug"|"applicantSubjectId"|"reviewerSubjectId"|"reviewerMembershipId">;
/** Exact fixture reviewer scope, with own current provider session and a verified
 * applicant signup tenant; existing canonical MFA, member and review checks still apply. */
export async function localOnboardingReviewerScope(r:Reader,pair:Pair,subject:string,session:string){
 const f=localOnboardingFixture();
 if(!f||subject!==pair.reviewerSubjectId||!session||!f.plans.some(p=>p.tenantId===pair.tenantId&&p.tenantSlug===pair.tenantSlug&&p.applicantSubjectId===pair.applicantSubjectId&&p.reviewerSubjectId===pair.reviewerSubjectId&&p.reviewerMembershipId===pair.reviewerMembershipId))return false;
 try{
  if(!await exactDatabase(r,f))return false;
  const rows=(await r.execute<{allowed:boolean}>(sql`SELECT public.local_onboarding_reviewer_scope(${pair.tenantId}::uuid,${pair.applicantSubjectId},${subject},${pair.reviewerMembershipId}::uuid,${session}) allowed`)).rows;
  return rows.length===1&&rows[0].allowed===true;
 }catch{return false}
}
