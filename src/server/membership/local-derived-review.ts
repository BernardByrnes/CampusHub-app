import "server-only";
import {and,eq,gt,sql} from "drizzle-orm";
import {db,type CampusHubDatabase} from "@/server/db/client";
import {authSessions,memberships,tenants,tenantAcademicYearConfig,tenantModuleStates} from "@/server/db/schema";
import {getAuth,readCurrentMfaSession,lockCurrentMfaSessionInTransaction} from "@/server/auth/auth";
import type {ProfileFieldProvenance} from "@/domain/membership/membership-audience-vocabulary";
import {profileYearOptions} from "@/domain/membership/own-profile-year-correction";
import {parseReviewRequest,parseReviewDecision,requestEligible,reviewedTransition,type ReviewKind,type FixedReviewEvidence} from "@/domain/membership/local-derived-review";
import {localDerivedReviewActor} from "./local-derived-review-fixture";
import {localAffiliationPreExpiryCurrent} from "./local-affiliation-currentness";
type Actor=NonNullable<Awaited<ReturnType<typeof localDerivedReviewActor>>>;
type Reader=Pick<CampusHubDatabase,"select"|"execute">;
type ReviewResult="submitted"|"existing"|"accepted"|"declined"|"invalid"|"unavailable"|"stale"|"evidence_required"|"failed";
type Case={id:string;kind:ReviewKind;requested_year:number|null;version:string;decision:"accepted"|"declined"|null};
type EvidenceRow=FixedReviewEvidence&{id:string};
function versionSql(){return sql<string>`to_char(${memberships.updatedAt} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;}
const memberWhere=(p:Actor["plan"])=>and(eq(memberships.tenantId,p.tenantId),eq(memberships.id,p.membershipId),eq(memberships.identitySubjectId,p.studentId));
async function currentMember(reader:Reader,p:Actor["plan"],lock=false){
 const q=reader.select({year:memberships.academicYear,provenance:memberships.academicYearProvenance,lifecycle:memberships.lifecycle,assurance:memberships.assuranceLevel,version:versionSql()}).from(memberships).where(memberWhere(p)).limit(1);
 return (await (lock?q.for("update"):q))[0]??null;
}
async function currentTenant(reader:Reader,actor:Actor){
 const [t]=await reader.select({label:tenants.displayName}).from(tenants).where(and(eq(tenants.id,actor.plan.tenantId),eq(tenants.slug,actor.plan.tenantSlug),eq(tenants.status,"active"))).limit(1);
 const [module]=await reader.select({enabled:tenantModuleStates.enabled}).from(tenantModuleStates).where(and(eq(tenantModuleStates.tenantId,actor.plan.tenantId),eq(tenantModuleStates.module,"verification"))).limit(1);
 return t?.label.trim()&&module?.enabled?t.label:null;
}
async function yearsFor(reader:Reader,p:Actor["plan"]){
 const [row]=await reader.select({minimumYear:tenantAcademicYearConfig.minimumYear,maximumYear:tenantAcademicYearConfig.maximumYear}).from(tenantAcademicYearConfig).where(eq(tenantAcademicYearConfig.tenantId,p.tenantId)).limit(1);
 return profileYearOptions(row??null);
}
async function currentSession(reader:Reader,actor:Actor,lock=false){
 const q=reader.select({id:authSessions.id}).from(authSessions).where(and(eq(authSessions.id,actor.sessionId),eq(authSessions.userId,actor.subjectId),gt(authSessions.expiresAt,sql`clock_timestamp()`))).limit(1);
 return (await (lock?q.for("share"):q)).length===1;
}
/** Explicit fixture-only independent reviewer scope, never canonical role authority. */
async function currentReviewer(reader:Reader,actor:Actor,lock=false){
 if(actor.kind!=="reviewer"||actor.subjectId!==actor.plan.reviewerSubjectId)return false;
 const p=actor.plan,q=reader.select({id:memberships.id}).from(memberships).where(and(eq(memberships.tenantId,p.tenantId),eq(memberships.id,p.reviewerMembershipId),eq(memberships.identitySubjectId,actor.subjectId),eq(memberships.lifecycle,"verified"),eq(memberships.assuranceLevel,"L2"))).limit(1);
 if((await (lock?q.for("share"):q)).length!==1)return false;
 const r=await reader.execute<{admitted:boolean}>(sql`SELECT TRUE admitted FROM local_profile_review_authority WHERE tenant_id=${p.tenantId} AND reviewer_membership_id=${p.reviewerMembershipId} AND revoked_at IS NULL AND expires_at>clock_timestamp() LIMIT 2`);
 return r.rows.length===1&&r.rows[0].admitted===true;
}
async function readCase(reader:Reader,p:Actor["plan"],id?:string,version?:string){
 const r=await reader.execute<Case>(sql`SELECT q.id,q.kind,q.requested_year,to_char(q.previous_updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') version,d.decision FROM local_profile_review_requests q
  LEFT JOIN local_profile_review_decisions d ON d.tenant_id=q.tenant_id AND d.request_id=q.id WHERE q.tenant_id=${p.tenantId} AND q.membership_id=${p.membershipId}
  ${id?sql`AND q.id=${id}`:sql``} ${version?sql`AND q.previous_updated_at=${version}::timestamptz`:sql``} ORDER BY q.requested_at DESC LIMIT 1`);
 return r.rows[0]??null;
}
async function readEvidence(reader:Reader,p:Actor["plan"],c:Case):Promise<EvidenceRow|null>{
 const r=await reader.execute<{id:string;outcome:FixedReviewEvidence["outcome"];year:number|null;assurance:string}>(sql`SELECT id,outcome,year,assurance::text assurance FROM local_profile_review_evidence
  WHERE tenant_id=${p.tenantId} AND membership_id=${p.membershipId} AND kind=${c.kind} AND previous_updated_at=${c.version}::timestamptz AND valid_from<=clock_timestamp() AND expires_at>clock_timestamp() LIMIT 2`);
 return r.rows.length===1?{...r.rows[0],kind:c.kind,version:c.version}:null;
}
type View={status:"unavailable"}|{status:"ready";kind:"student"|"reviewer";tenant:string;label:string;version:string;lifecycle:"verified"|"stale";assurance:"L1"|"L2";year:number|null;provenance:ProfileFieldProvenance|null;years:number[];case:Case|null;canAccept:boolean};
/** Actual signed own minimal student request/status, or exact current MFA fixture reviewer queue; no real verification claim. */
export async function readLocalDerivedReview(headers:Headers,tenant?:string):Promise<View>{
 try{
  const a=await localDerivedReviewActor(headers,tenant);if(!a)return {status:"unavailable"};
  const label=await currentTenant(db,a);if(!label||!await currentSession(db,a))return {status:"unavailable"};
  if(a.kind==="reviewer"){
   const proof=await readCurrentMfaSession(headers);
   if(!proof||proof.identitySubjectId!==a.subjectId||proof.sessionId!==a.sessionId||!await currentReviewer(db,a))return {status:"unavailable"};
  }
  const member=await currentMember(db,a.plan);if(a.integrated&&!await localAffiliationPreExpiryCurrent(db,a.plan))return {status:"unavailable"};if(!member||(member.lifecycle!=="verified"&&member.lifecycle!=="stale")||(member.assurance!=="L1"&&member.assurance!=="L2"))return {status:"unavailable"};
  const current=await readCase(db,a.plan,undefined,member.version),latest=current??await readCase(db,a.plan),years=[...await yearsFor(db,a.plan)];
  const canAccept=a.kind==="reviewer"&&!!current&&!current.decision&&reviewedTransition(member,{version:current.version,kind:current.kind,year:current.requested_year},years,await readEvidence(db,a.plan,current),"accept").kind==="accepted";
  return {status:"ready",kind:a.kind,tenant:a.plan.tenantSlug,label,version:member.version,lifecycle:member.lifecycle,assurance:member.assurance,year:member.lifecycle==="verified"||a.kind==="reviewer"?member.year:null,provenance:member.lifecycle==="verified"||a.kind==="reviewer"?member.provenance:null,years,case:latest,canAccept};
 }catch{return {status:"unavailable"}}
}
/** Student may append a request but cannot directly change reviewed facts, role, assurance or lifecycle. */
export async function requestLocalDerivedReview(headers:Headers,raw:unknown):Promise<ReviewResult>{
 const input=parseReviewRequest(raw);if(!input)return "invalid";
 try{
  const a=await localDerivedReviewActor(headers,input.tenant);if(a?.kind!=="student"||a.integrated&&input.kind!=="derived_year")return "unavailable";
  return await db.transaction(async tx=>{
   if(!await currentTenant(tx,a)||!await currentSession(tx,a,true))return "unavailable";
   const member=await currentMember(tx,a.plan,true);if(!member||!await currentSession(tx,a,true)||a.integrated&&!await localAffiliationPreExpiryCurrent(tx,a.plan))return "unavailable";
   if(member.version!==input.version)return "stale";
   if(!requestEligible(member,input,await yearsFor(tx,a.plan)))return "invalid";
   if(await readCase(tx,a.plan,undefined,member.version))return "existing";
   const result=await tx.execute(sql`INSERT INTO local_profile_review_requests(tenant_id,membership_id,previous_updated_at,kind,requested_year)
    VALUES(${a.plan.tenantId},${a.plan.membershipId},${member.version}::timestamptz,${input.kind},${input.year}) ON CONFLICT(tenant_id,membership_id,previous_updated_at) DO NOTHING`);
   return result.rowCount===1?"submitted":"existing";
  },{isolationLevel:"serializable"});
 }catch{return "failed"}
}
/** Exact isolated fixed review case only; no canonical grant or actual institution assertion. */
export async function decideLocalDerivedReview(headers:Headers,raw:unknown):Promise<ReviewResult>{
 const input=parseReviewDecision(raw);if(!input)return "invalid";
 try{
  const a=await localDerivedReviewActor(headers,input.tenant);if(a?.kind!=="reviewer"||!getAuth())return "unavailable";
  const proof=await readCurrentMfaSession(headers);if(!proof||proof.identitySubjectId!==a.subjectId||proof.sessionId!==a.sessionId)return "unavailable";
  return await db.transaction(async tx=>{
   if(!await currentTenant(tx,a)||!await currentReviewer(tx,a,true)||!await lockCurrentMfaSessionInTransaction(tx,proof))return "unavailable";
   const member=await currentMember(tx,a.plan,true);
   if(!member||!await currentTenant(tx,a)||!await currentReviewer(tx,a,true)||!await lockCurrentMfaSessionInTransaction(tx,proof)||a.integrated&&!await localAffiliationPreExpiryCurrent(tx,a.plan))return "unavailable";
   const c=await readCase(tx,a.plan,input.requestId);if(!c||a.integrated&&c.kind!=="derived_year")return "unavailable";
   if(c.decision)return "existing";
   if(member.version!==input.version||member.version!==c.version)return "stale";
   const evidence=await readEvidence(tx,a.plan,c),next=reviewedTransition(member,{version:c.version,kind:c.kind,year:c.requested_year},await yearsFor(tx,a.plan),evidence,input.decision);
   if(next.kind==="denied")return "evidence_required";
   let newVersion=member.version;
   if(next.kind==="accepted"){
    const updated=await tx.update(memberships).set({updatedAt:sql`greatest(clock_timestamp(),${memberships.updatedAt}+interval '1 microsecond')`,...(c.kind==="derived_year"?{academicYear:next.year}:{lifecycle:next.lifecycle})})
     .where(and(memberWhere(a.plan),eq(memberships.assuranceLevel,member.assurance),eq(memberships.lifecycle,member.lifecycle),eq(memberships.academicYearProvenance,member.provenance),sql`${memberships.updatedAt}=${member.version}::timestamptz`))
     .returning({version:versionSql(),year:memberships.academicYear,provenance:memberships.academicYearProvenance,lifecycle:memberships.lifecycle,assurance:memberships.assuranceLevel});
    if(updated.length!==1||updated[0].version<=member.version||updated[0].year!==next.year||updated[0].lifecycle!==next.lifecycle||updated[0].provenance!==member.provenance||updated[0].assurance!==member.assurance)throw Error("Local reviewed canonical facts did not persist exactly");
    newVersion=updated[0].version;
   }
   const written=await tx.execute(sql`INSERT INTO local_profile_review_decisions(tenant_id,request_id,membership_id,reviewer_membership_id,previous_updated_at,new_updated_at,kind,decision,reason,evidence_id,previous_year,new_year,provenance,assurance,previous_lifecycle,new_lifecycle)
    VALUES(${a.plan.tenantId},${c.id},${a.plan.membershipId},${a.plan.reviewerMembershipId},${member.version}::timestamptz,${newVersion}::timestamptz,${c.kind},${next.kind},${next.reason},${next.kind==="accepted"?evidence?.id??null:null},${member.year},${next.year},${member.provenance},${member.assurance},${member.lifecycle},${next.lifecycle})`);
   if(written.rowCount!==1)throw Error("Local review decision did not persist");
   return next.kind;
  },{isolationLevel:"serializable"});
 }catch{return "failed"}
}
