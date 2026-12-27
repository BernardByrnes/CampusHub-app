import "server-only";
import {and,eq,gt,sql} from "drizzle-orm";
import {db,type CampusHubDatabase} from "@/server/db/client";
import {authSessions,memberships,tenants,tenantModuleStates} from "@/server/db/schema";
import {lockCurrentMfaSessionInTransaction} from "@/server/auth/auth";
import {parseLocalRosterDecision,localRosterTransition} from "@/domain/membership/local-roster-review";
import {localRosterReviewActor} from "./local-roster-review-fixture";
import {readLocalClaimStatus,type LocalClaimStatus} from "./local-roster-claim-status";
import {parseLocalRosterDispute} from "@/domain/membership/local-roster-claim-input";
type Actor=NonNullable<Awaited<ReturnType<typeof localRosterReviewActor>>>;
type Reader=Pick<CampusHubDatabase,"select"|"execute">;
type Decision="accepted"|"declined";
type Case={requestVersion:1;campus:string;division:string|null;programme:string|null;notListed:boolean;admissionYear:number|null;schedule:"day"|"evening"|null;decision:Decision|null;decisionVersion:string|null};
type View={status:"unavailable"}|{status:"ready";kind:"student"|"reviewer";tenant:string;label:string;member:null|{id:string;version:string;assurance:"L0"|"L2";lifecycle:"pending_review"|"verified";request:Case;canAccept:boolean;claim:LocalClaimStatus|null}};
type Result="accepted"|"declined"|"claim_held"|"existing"|"invalid"|"unavailable"|"stale"|"evidence_required"|"failed";
function versionSql(){return sql<string>`to_char(${memberships.updatedAt} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;}
const memberWhere=(p:Actor["plan"])=>and(eq(memberships.tenantId,p.tenantId),eq(memberships.identitySubjectId,p.applicantSubjectId));
async function memberFor(r:Reader,p:Actor["plan"],lock=false){
 const q=r.select({id:memberships.id,assurance:memberships.assuranceLevel,lifecycle:memberships.lifecycle,version:versionSql()}).from(memberships).where(memberWhere(p)).limit(1);
 return (await(lock?q.for("update"):q))[0]??null;
}
async function tenantFor(r:Reader,p:Actor["plan"]){
 const [t]=await r.select({label:tenants.displayName}).from(tenants).where(and(eq(tenants.id,p.tenantId),eq(tenants.slug,p.tenantSlug),eq(tenants.status,"active"))).limit(1);
 const [m]=await r.select({enabled:tenantModuleStates.enabled}).from(tenantModuleStates).where(and(eq(tenantModuleStates.tenantId,p.tenantId),eq(tenantModuleStates.module,"verification"))).limit(1);
 return t?.label.trim()&&m?.enabled?t.label:null;
}
async function sessionFor(r:Reader,a:Actor){
 return (await r.select({id:authSessions.id}).from(authSessions).where(and(eq(authSessions.id,a.sessionId),eq(authSessions.userId,a.subjectId),gt(authSessions.expiresAt,sql`clock_timestamp()`))).limit(1)).length===1;
}
async function reviewerFor(r:Reader,a:Actor,lock=false){
 if(a.kind!=="reviewer"||!a.proof||a.subjectId!==a.plan.reviewerSubjectId)return false;
 const p=a.plan,q=r.select({id:memberships.id}).from(memberships).where(and(eq(memberships.tenantId,p.tenantId),eq(memberships.id,p.reviewerMembershipId),eq(memberships.identitySubjectId,a.subjectId),eq(memberships.assuranceLevel,"L2"),eq(memberships.lifecycle,"verified"))).limit(1);
 if((await(lock?q.for("share"):q)).length!==1)return false;
 const rows=await r.execute<{admitted:boolean}>(sql`SELECT TRUE admitted FROM local_roster_review_authority WHERE tenant_id=${p.tenantId} AND reviewer_membership_id=${p.reviewerMembershipId} AND revoked_at IS NULL AND expires_at>clock_timestamp() LIMIT 2`);
 return rows.rows.length===1&&rows.rows[0].admitted===true;
}
async function requestFor(r:Reader,p:Actor["plan"],id:string):Promise<Case|null>{
 const result=await r.execute<{request_version:number;campus:string;division:string|null;programme:string|null;programme_not_listed:boolean;admission_year:number|null;study_schedule:"day"|"evening"|null;decision:Decision|null;decision_version:string|null}>(sql`
 SELECT q.request_version,c.label campus,a.label division,b.label programme,q.programme_not_listed,q.admission_year,q.study_schedule,d.decision,to_char(d.new_updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') decision_version
 FROM local_pending_membership_requests q JOIN memberships m ON m.tenant_id=q.tenant_id AND m.id=q.membership_id
 JOIN campuses c ON c.tenant_id=m.tenant_id AND c.id=m.campus_id AND c.status='active'
 LEFT JOIN academic_divisions a ON a.tenant_id=m.tenant_id AND a.id=m.academic_division_id AND a.status='active'
 LEFT JOIN programmes b ON b.tenant_id=m.tenant_id AND b.id=m.programme_id AND b.status='active'
 LEFT JOIN local_roster_review_decisions d ON d.tenant_id=q.tenant_id AND d.membership_id=q.membership_id
 WHERE q.tenant_id=${p.tenantId} AND q.membership_id=${id} AND q.actor_membership_id=m.id AND q.request_version=1 AND m.identity_subject_id=${p.applicantSubjectId} LIMIT 2`);
 const x=result.rows[0];if(result.rows.length!==1||x.request_version!==1||!x.campus.trim())return null;
 return {requestVersion:1,campus:x.campus,division:x.division,programme:x.programme,notListed:x.programme_not_listed,admissionYear:x.admission_year,schedule:x.study_schedule,decision:x.decision,decisionVersion:x.decision_version};
}
async function evidenceFor(r:Reader,p:Actor["plan"],id:string,version:string){
 const result=await r.execute<{id:string}>(sql`SELECT id FROM local_roster_review_evidence WHERE tenant_id=${p.tenantId} AND membership_id=${id} AND request_version=1 AND previous_updated_at=${version}::timestamptz AND match_kind='roster_match' AND valid_from<=clock_timestamp() AND expires_at>clock_timestamp() LIMIT 2`);
 return result.rows.length===1?result.rows[0].id:null;
}
export async function readLocalRosterReview(headers:Headers,tenant?:string):Promise<View>{
 try{
  const a=await localRosterReviewActor(headers,tenant);if(!a)return {status:"unavailable"};
  const label=await tenantFor(db,a.plan);if(!label||!await sessionFor(db,a)||a.kind==="reviewer"&&!await reviewerFor(db,a))return {status:"unavailable"};
  const member=await memberFor(db,a.plan);if(!member)return {status:"ready",kind:a.kind,tenant:a.plan.tenantSlug,label,member:null};
  const request=await requestFor(db,a.plan,member.id);if(!request)return {status:"unavailable"};
  if(!(member.assurance==="L0"&&member.lifecycle==="pending_review"&&request.decision!=="accepted"||member.assurance==="L2"&&member.lifecycle==="verified"&&request.decision==="accepted"&&request.decisionVersion===member.version))return {status:"unavailable"};
  const claim=a.claimEnabled?await readLocalClaimStatus(db,a.plan.tenantId,member.id):null;
  if(a.claimEnabled&&(!claim||claim.state==="reserved"&&request.decision!=="accepted"||request.decision==="accepted"&&claim.state!=="reserved"))return {status:"unavailable"};
  const canAccept=a.kind==="reviewer"&&!request.decision&&(!claim||claim.state===null&&!claim.frozen)&&!!await evidenceFor(db,a.plan,member.id,member.version);
  return {status:"ready",kind:a.kind,tenant:a.plan.tenantSlug,label,member:{id:member.id,version:member.version,assurance:member.assurance as "L0"|"L2",lifecycle:member.lifecycle as "pending_review"|"verified",request,canAccept,claim}};
 }catch{return {status:"unavailable"}}
}
export async function decideLocalRosterReview(headers:Headers,raw:unknown):Promise<Result>{
 const input=parseLocalRosterDecision(raw);if(!input)return "invalid";
 for(let attempt=0;attempt<2;attempt++){
 let exactClaimMode=false;
 try{
  const a=await localRosterReviewActor(headers,input.tenant);if(a?.kind!=="reviewer"||!a.proof)return "unavailable";
  exactClaimMode=a.claimEnabled;
  const proof=a.proof;
  return await db.transaction(async tx=>{
   if(!await tenantFor(tx,a.plan)||!await reviewerFor(tx,a,true)||!await lockCurrentMfaSessionInTransaction(tx,proof))return "unavailable";
   const member=await memberFor(tx,a.plan,true);
   if(!member||member.id!==input.membershipId||!await tenantFor(tx,a.plan)||!await reviewerFor(tx,a,true)||!await lockCurrentMfaSessionInTransaction(tx,proof))return "unavailable";
   const request=await requestFor(tx,a.plan,member.id);if(!request)return "unavailable";
   if(request.decision)return "existing";
   if(member.version!==input.version)return "stale";
   if(a.claimEnabled){const st=await readLocalClaimStatus(tx,a.plan.tenantId,member.id);if(!st)return "unavailable";if(st.frozen||st.state==="held")return "claim_held";if(st.state!==null)return "unavailable";}
   const evidence=await evidenceFor(tx,a.plan,member.id,member.version);
   const next=localRosterTransition(member,input.decision,!!evidence);if(!next)return "evidence_required";
   let version=member.version;
   if(next.decision==="accepted"){
    if(a.claimEnabled){
     if(!evidence)return "evidence_required";
     const reservation=await tx.execute<{state:"reserved"|"held"}>(sql`INSERT INTO local_roster_claim_attempts(tenant_id,membership_id,reviewer_membership_id,reviewer_session_id,evidence_id,previous_updated_at) VALUES(${a.plan.tenantId},${member.id},${a.plan.reviewerMembershipId},${a.sessionId},${evidence},${member.version}::timestamptz) RETURNING state`);
     if(reservation.rows.length!==1||!(reservation.rows[0].state==="held"||reservation.rows[0].state==="reserved"))throw Error("Fictional claim reservation was inconsistent");
     if(reservation.rows[0].state==="held")return "claim_held";
    }
    const rows=await tx.update(memberships).set({assuranceLevel:"L2",lifecycle:"verified",updatedAt:sql`greatest(clock_timestamp(),${memberships.updatedAt}+interval '1 microsecond')`}).where(and(memberWhere(a.plan),eq(memberships.id,member.id),eq(memberships.assuranceLevel,"L0"),eq(memberships.lifecycle,"pending_review"),sql`${memberships.updatedAt}=${member.version}::timestamptz`)).returning({version:versionSql(),assurance:memberships.assuranceLevel,lifecycle:memberships.lifecycle});
    if(rows.length!==1||rows[0].version<=member.version||rows[0].assurance!==next.assurance||rows[0].lifecycle!==next.lifecycle)throw Error("Exact fictional roster decision did not persist");
    version=rows[0].version;
   }
   const written=await tx.execute(sql`INSERT INTO local_roster_review_decisions(tenant_id,membership_id,reviewer_membership_id,request_version,previous_updated_at,new_updated_at,decision,reason,evidence_id,previous_assurance,new_assurance,previous_lifecycle,new_lifecycle) VALUES(${a.plan.tenantId},${member.id},${a.plan.reviewerMembershipId},1,${member.version}::timestamptz,${version}::timestamptz,${next.decision},${next.reason},${next.decision==="accepted"?evidence:null},'L0',${next.assurance},'pending_review',${next.lifecycle})`);
   if(written.rowCount!==1)throw Error("Exact fictional roster decision history did not persist");
   return next.decision;
  },{isolationLevel:"serializable"});
 }catch(error){
  const e=error as {code?:string;cause?:{code?:string}};
  if(!(exactClaimMode&&attempt===0&&(e.code==="40001"||e.cause?.code==="40001")))return "failed";
  // Only a known serialization-aborted transaction is rechecked once from a fresh actual actor/session and exact original request.
 }
 }
 return "failed";
}
/** Own explicit dispute only after a neutral hold; no student can unfreeze, reassign or grant membership. */
export async function requestLocalRosterDispute(headers:Headers,raw:unknown):Promise<"submitted"|"existing"|"invalid"|"unavailable"|"stale"|"failed">{
 const input=parseLocalRosterDispute(raw);if(!input)return "invalid";
 try{
  const a=await localRosterReviewActor(headers,input.tenant);if(a?.kind!=="student"||!a.claimEnabled)return "unavailable";
  return await db.transaction(async tx=>{
   const session=()=>tx.select({id:authSessions.id}).from(authSessions).where(and(eq(authSessions.id,a.sessionId),eq(authSessions.userId,a.subjectId),gt(authSessions.expiresAt,sql`clock_timestamp()`))).for("share").limit(1);
   if(!await tenantFor(tx,a.plan)||(await session()).length!==1)return "unavailable";
   const member=await memberFor(tx,a.plan,true);if(!member||member.id!==input.membershipId||member.assurance!=="L0"||member.lifecycle!=="pending_review"||(await session()).length!==1)return "unavailable";
   if(member.version!==input.version)return "stale";
   const status=await readLocalClaimStatus(tx,a.plan.tenantId,member.id);if(!status||status.state!=="held")return "unavailable";
   if(status.disputeRequested)return "existing";
   if(status.frozen)return "unavailable";
   const written=await tx.execute(sql`INSERT INTO local_roster_claim_disputes(tenant_id,membership_id,student_session_id,previous_updated_at) VALUES(${a.plan.tenantId},${member.id},${a.sessionId},${member.version}::timestamptz) ON CONFLICT(tenant_id,membership_id) DO NOTHING`);
   return written.rowCount===1?"submitted":"existing";
  },{isolationLevel:"serializable"});
 }catch(error){
  const e=error as {code?:string;cause?:{code?:string}};
  if(e.code==="40001"||e.cause?.code==="40001"){
   const view=await readLocalRosterReview(headers,input.tenant);
   if(view.status==="ready"&&view.kind==="student"&&view.member?.id===input.membershipId&&view.member.claim?.disputeRequested)return "existing";
  }
  return "failed";
 }
}
