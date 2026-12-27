import "server-only";
import {and,eq,gt,sql} from "drizzle-orm";
import {db,type CampusHubDatabase} from "@/server/db/client";
import {authSessions,memberships} from "@/server/db/schema";
import {classifyLocalAffiliation,classifyLocalRenewalDecision,parseLocalAffiliationRenewal,parseLocalRenewalDecision} from "@/domain/membership/local-affiliation-currentness";
import type {TrustedRequestContext} from "@/domain/authorization/trusted-request-context";
import type {PublicationContentExposure} from "@/domain/authorization/publication-read-contract";
import {ListPublicationsService} from "@/application/content/list-publications";
import {DrizzlePublicationRepository} from "@/server/repositories/publication-repository";
import {localAffiliationConfigured,localAffiliationFixture,localAffiliationActor,type LocalAffiliationReviewPlan} from "./local-affiliation-fixture";
type Actor=NonNullable<Awaited<ReturnType<typeof localAffiliationActor>>>;
type Plan=Actor["plans"][number];
type Reader=Pick<CampusHubDatabase,"select"|"execute">;
type LocalFacts={admission_year:number;reference_year:number;source:string;label:string;db_now_ms:number;expiry_admission_year:number|null;expiry_reference_year:number|null;previous_version:string|null;expiry_version:string|null;renewal_version:string|null;decision?:string|null;decision_previous_version?:string|null;decision_new_version?:string|null;decision_year?:number|null;decision_assurance?:string|null};
type LocalState={id:string;version:string;assurance:string;lifecycle:string;admissionYear:number;referenceYear:number;label:string;state:"current"|"due"|"expired"|"review_due_again";renewal:boolean;decision:"accepted"|"declined"|null;now:Date};
function versionSql(){return sql<string>`to_char(${memberships.updatedAt} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;}
const where=(p:Plan)=>and(eq(memberships.id,p.membershipId),eq(memberships.tenantId,p.tenantId),eq(memberships.identitySubjectId,p.subjectId));
async function memberFor(r:Reader,p:Plan,lock=false){
 const q=r.select({id:memberships.id,version:versionSql(),assurance:memberships.assuranceLevel,lifecycle:memberships.lifecycle}).from(memberships).where(where(p)).limit(1);
 return (await(lock?q.for("update"):q))[0]??null;
}
async function factsFor(r:Reader,p:Plan):Promise<LocalFacts|null>{
 const integrated=localAffiliationFixture()?.integrated===true;
 const result=await r.execute<LocalFacts>(sql`SELECT a.admission_year,${integrated?sql`greatest(c.reference_year,c.highest_reference_year)`:sql`c.reference_year`} reference_year,a.source,t.display_name label,floor(extract(epoch FROM clock_timestamp())*1000)::float8 db_now_ms,
   e.admission_year expiry_admission_year,e.reference_year expiry_reference_year,
   to_char(e.previous_updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') previous_version,
   to_char(e.new_updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') expiry_version,
   to_char(n.expiry_updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') renewal_version
    ${integrated?sql`,d.decision,to_char(d.previous_updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') decision_previous_version,
       to_char(d.new_updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') decision_new_version,d.reviewed_year decision_year,d.assurance::text decision_assurance`:sql``}
 FROM local_affiliation_admissions a JOIN local_affiliation_clock c ON c.tenant_id=a.tenant_id
 JOIN tenants t ON t.id=a.tenant_id AND t.status='active' AND t.slug=${p.tenantSlug}
 JOIN tenant_module_states ms ON ms.tenant_id=t.id AND ms.module='verification' AND ms.enabled=true
 LEFT JOIN local_affiliation_expiries e ON e.tenant_id=a.tenant_id AND e.membership_id=a.membership_id
 LEFT JOIN local_affiliation_renewals n ON n.tenant_id=a.tenant_id AND n.membership_id=a.membership_id
   ${integrated?sql`LEFT JOIN local_affiliation_renewal_decisions d ON d.tenant_id=a.tenant_id AND d.membership_id=a.membership_id`:sql``}
 WHERE a.tenant_id=${p.tenantId} AND a.membership_id=${p.membershipId} LIMIT 2`);
 const f=result.rows[0];return result.rows.length===1&&f.source==="fictional_admission"&&typeof f.label==="string"&&!!f.label.trim()&&Number.isSafeInteger(f.db_now_ms)&&Number.isFinite(new Date(f.db_now_ms).getTime())?f:null;
}
function project(m:NonNullable<Awaited<ReturnType<typeof memberFor>>>,f:LocalFacts):LocalState|null{
 const expired=f.expiry_version!==null;
 const base={...m,admissionYear:f.admission_year,referenceYear:f.reference_year,label:f.label,renewal:f.renewal_version!==null,now:new Date(f.db_now_ms)};
 const hasDecision=f.decision!==undefined&&f.decision!==null,decisionMarker=[f.decision_previous_version,f.decision_new_version,f.decision_year,f.decision_assurance].some(x=>x!==undefined&&x!==null);
 if(expired&&(f.expiry_admission_year!==f.admission_year||typeof f.expiry_reference_year!=="number"||f.expiry_reference_year-f.admission_year<6||!f.previous_version||!f.expiry_version||f.expiry_version<=f.previous_version)||!expired&&(f.previous_version!==null||f.expiry_admission_year!==null||f.expiry_reference_year!==null)||f.renewal_version!==null&&f.renewal_version!==f.expiry_version||!hasDecision&&decisionMarker)return null;
 if(hasDecision){
  if(!expired||!f.renewal_version||typeof f.expiry_reference_year!=="number"||!f.expiry_version)return null;
  const reviewed=classifyLocalRenewalDecision({admissionYear:f.admission_year,referenceYear:f.reference_year,expiryYear:f.expiry_reference_year,expiryVersion:f.expiry_version,renewalVersion:f.renewal_version,decision:f.decision,previousVersion:f.decision_previous_version,newVersion:f.decision_new_version,reviewedYear:f.decision_year,assurance:f.decision_assurance},m);
  return reviewed?{...base,...reviewed}:null;
 }
 if(expired&&f.expiry_version!==m.version)return null;
 const state=classifyLocalAffiliation(f.admission_year,f.reference_year,m.lifecycle,expired);
 return state?{...base,state,decision:null}:null;
}
async function sessionFor(r:Reader,a:Actor,lock=false){
 const q=r.select({id:authSessions.id}).from(authSessions).where(and(eq(authSessions.id,a.sessionId),eq(authSessions.userId,a.subjectId),gt(authSessions.expiresAt,sql`clock_timestamp()`))).limit(1);
 return (await(lock?q.for("share"):q)).length===1;
}
/** Exact local read cutoff enforced even before lazy reconciliation. No new private context on clock rollback. */
export async function localAffiliationContextCode(context:TrustedRequestContext):Promise<"MEMBERSHIP_RENEWAL_DUE"|"TENANT_SCOPE_NOT_FOUND"|null>{
 if(!localAffiliationConfigured())return null;
 try{
  const f=localAffiliationFixture(),p=f?.plans.find(x=>x.tenantId===context.tenantId&&x.membershipId===context.membershipId&&x.subjectId===context.identitySubjectId);
  if(!p)return "TENANT_SCOPE_NOT_FOUND";const m=await memberFor(db,p),facts=await factsFor(db,p);
  if(!m||!facts||m.assurance!==context.assuranceLevel||m.lifecycle!==context.membershipStatus)return "TENANT_SCOPE_NOT_FOUND";
  const state=project(m,facts);if(!state)return "TENANT_SCOPE_NOT_FOUND";
  return state.state==="current"?null:"MEMBERSHIP_RENEWAL_DUE";
 }catch{return "TENANT_SCOPE_NOT_FOUND"}
}
/** Separate bounded derived-review path only for current members before first expiry. */
export async function localAffiliationPreExpiryCurrent(reader:Reader,plan:LocalAffiliationReviewPlan):Promise<boolean>{
 try{
  const fixture=localAffiliationFixture();if(!fixture?.integrated)return false;
  const p=fixture.plans.find(p=>p.tenantId===plan.tenantId&&p.tenantSlug===plan.tenantSlug&&p.subjectId===plan.studentId&&p.membershipId===plan.membershipId);
  if(!p)return false;const m=await memberFor(reader,p),f=await factsFor(reader,p);
  return !!(m&&f&&f.expiry_version===null&&project(m,f)?.state==="current");
 }catch{return false}
}
/** Exact fictional automatic own expiry reconciliation on signed status page; never invoked in ordinary runtime. */
async function reconcileOwn(a:Actor,p:Plan):Promise<LocalState|null>{
 try{return await db.transaction(async tx=>{
  if(p.subjectId!==a.subjectId||!await sessionFor(tx,a,true))return null;
  const m=await memberFor(tx,p,true),f=await factsFor(tx,p);if(!m||!f||!await sessionFor(tx,a,true))return null;
  const state=project(m,f);if(!state||state.state!=="due")return state;
  const next=await tx.update(memberships).set({lifecycle:"stale",updatedAt:sql`greatest(clock_timestamp(),${memberships.updatedAt}+interval '1 microsecond')`}).where(and(where(p),eq(memberships.lifecycle,"verified"),sql`${memberships.updatedAt}=${state.version}::timestamptz`)).returning({id:memberships.id,version:versionSql(),assurance:memberships.assuranceLevel,lifecycle:memberships.lifecycle});
  if(next.length!==1||next[0].version<=state.version||next[0].assurance!==state.assurance||next[0].lifecycle!=="stale")throw Error("Local currentness expiry did not persist exactly");
  const written=await tx.execute(sql`INSERT INTO local_affiliation_expiries(tenant_id,membership_id,admission_year,reference_year,previous_updated_at,new_updated_at,reason)
   VALUES(${p.tenantId},${p.membershipId},${state.admissionYear},${state.referenceYear},${state.version}::timestamptz,${next[0].version}::timestamptz,'six_year_review_due')`);
  if(written.rowCount!==1)throw Error("Local currentness expiry history did not persist");
  const after=await factsFor(tx,p),result=after?project(next[0],after):null;
  if(!result||result.state!=="expired"||!await sessionFor(tx,a,true))throw Error("Local expiry state inconsistent");
  return result;
 },{isolationLevel:"serializable"})}catch{return null}
}
type PublicNotice=Readonly<{title:string;body:string;publishedAt:string}>;
async function readGuestNotices(p:Plan,now:Date):Promise<readonly PublicNotice[]|null>{
 const service=new ListPublicationsService({publications:new DrizzlePublicationRepository(),exposureResolver:{async resolveExposure(rows){
  return new Map<string,PublicationContentExposure>(rows.map(r=>[r.id,r.tenantId===p.tenantId&&r.lifecycle==="published"&&r.visibility==="PUBLIC"&&r.audienceMode==="entire_tenant"&&r.type==="notice"?"READABLE" as const:"SUPPRESSED" as const]));
 }}});
 const result=await service.listPublications({tenantId:p.tenantId,surface:"ACTIVE",viewer:{kind:"anonymous",tenantId:p.tenantId},
  tenantFacts:{tenantId:p.tenantId,tenantStatus:"active",publicSurfacePermitted:true,onLeaveReadEnabled:false,alumniPublicReadEnabled:false},now,limit:20});
 if(result.outcome!=="OK"||result.items.some(r=>r.visibility!=="PUBLIC"||r.tenantId!==p.tenantId||r.audienceMode!=="entire_tenant"||r.type!=="notice"||r.lifecycle!=="published"||!r.publishAt))return null;
 return result.items.map(r=>({title:r.title,body:r.body,publishedAt:r.publishAt!.toISOString()}));
}
type OwnView={status:"unavailable"}|{status:"ready";choices:{tenant:string;label:string}[];selected:null|{tenant:string;label:string;memberId:string;version:string;admissionYear:number;referenceYear:number;assurance:string;currentness:"current"|"expired";renewal:boolean;reviewDecision:"accepted"|"declined"|null;reviewBeyond:boolean;notices:readonly PublicNotice[]}};
export async function readLocalOwnAffiliation(headers:Headers,tenant?:string):Promise<OwnView>{
 try{
  const a=await localAffiliationActor(headers);if(!a||!await sessionFor(db,a))return {status:"unavailable"};
  const choices:{tenant:string;label:string}[]=[];
  for(const p of a.plans){const f=await factsFor(db,p);if(f)choices.push({tenant:p.tenantSlug,label:f.label});}
  if(!choices.length)return {status:"unavailable"};
  if(tenant===undefined)return {status:"ready",choices,selected:null};
  const p=a.plans.find(x=>x.tenantSlug===tenant);if(!p)return {status:"unavailable"};
  const s=await reconcileOwn(a,p);if(!s||s.state==="due")return {status:"unavailable"};
  const notices=s.state==="expired"||s.state==="review_due_again"?await readGuestNotices(p,s.now):[];
  const m=await memberFor(db,p),f=await factsFor(db,p),current=m&&f?project(m,f):null;
  if(!notices||!current||current.state!==s.state||current.version!==s.version||current.decision!==s.decision||current.renewal!==s.renewal||!await sessionFor(db,a))return {status:"unavailable"};
  return {status:"ready",choices,selected:{tenant:p.tenantSlug,label:s.label,memberId:s.id,version:s.version,admissionYear:s.admissionYear,referenceYear:s.referenceYear,assurance:s.assurance,currentness:s.state==="current"?"current":"expired",renewal:s.renewal,reviewDecision:s.decision,reviewBeyond:s.state==="review_due_again",notices}};
 }catch{return {status:"unavailable"}}
}
export async function submitLocalAffiliationRenewal(headers:Headers,raw:unknown):Promise<"submitted"|"existing"|"invalid"|"stale"|"unavailable"|"failed">{
 const input=parseLocalAffiliationRenewal(raw);if(!input)return "invalid";
 try{
  const a=await localAffiliationActor(headers,input.tenant),p=a?.plans[0];if(!a||!p||p.membershipId!==input.membershipId)return "unavailable";
  return await db.transaction(async tx=>{
   if(!await sessionFor(tx,a,true))return "unavailable";
   const m=await memberFor(tx,p,true),f=await factsFor(tx,p);if(!m||!f||!await sessionFor(tx,a,true))return "unavailable";
   const s=project(m,f);if(!s||s.state!=="expired"||s.decision!==null)return "unavailable";
   if(s.version!==input.version)return "stale";if(s.renewal)return "existing";
   const result=await tx.execute(sql`INSERT INTO local_affiliation_renewals(tenant_id,membership_id,actor_membership_id,expiry_updated_at,reason)
    VALUES(${p.tenantId},${p.membershipId},${p.membershipId},${s.version}::timestamptz,'student_requested_currentness')
    ON CONFLICT(tenant_id,membership_id) DO NOTHING`);
   const after=await factsFor(tx,p),check=after?project(m,after):null;
   if(!check?.renewal||check.state!=="expired"||!await sessionFor(tx,a,true))throw Error("Local renewal receipt did not persist exactly");
   return result.rowCount===1?"submitted":"existing";
  },{isolationLevel:"serializable"});
 }catch{return "failed"}
}

type ReviewActor=NonNullable<Awaited<ReturnType<typeof import("./local-affiliation-fixture").localAffiliationReviewActor>>>;
const reviewMemberPlan=(a:ReviewActor):Plan=>({tenantId:a.plan.tenantId,tenantSlug:a.plan.tenantSlug,subjectId:a.plan.studentId,membershipId:a.plan.membershipId});
async function currentAffiliationReviewer(reader:Reader,a:ReviewActor,lock=false){
 if(a.kind!=="reviewer"||a.subjectId!==a.plan.reviewerSubjectId||a.plan.reviewerMembershipId===a.plan.membershipId)return false;
 const p=a.plan,q=reader.select({id:memberships.id}).from(memberships).where(and(eq(memberships.tenantId,p.tenantId),eq(memberships.id,p.reviewerMembershipId),eq(memberships.identitySubjectId,a.subjectId),eq(memberships.lifecycle,"verified"),eq(memberships.assuranceLevel,"L2"))).limit(1);
 if((await(lock?q.for("share"):q)).length!==1)return false;
 const result=await reader.execute<{admitted:boolean}>(sql`SELECT TRUE admitted FROM local_profile_review_authority a
  JOIN tenants t ON t.id=a.tenant_id AND t.status='active' AND t.slug=${p.tenantSlug}
  JOIN tenant_module_states ms ON ms.tenant_id=t.id AND ms.module='verification' AND ms.enabled=true
  WHERE a.tenant_id=${p.tenantId} AND a.reviewer_membership_id=${p.reviewerMembershipId} AND a.revoked_at IS NULL AND a.expires_at>clock_timestamp() LIMIT 2`);
 return result.rows.length===1&&result.rows[0].admitted===true;
}
async function currentRenewalEvidence(reader:Reader,p:Plan,s:LocalState,f:LocalFacts){
 if(s.state!=="expired"||s.decision!==null||!s.renewal||!f.expiry_version||f.expiry_version!==s.version)return null;
 const result=await reader.execute<{id:string}>(sql`SELECT id FROM local_affiliation_renewal_evidence
  WHERE tenant_id=${p.tenantId} AND membership_id=${p.membershipId} AND expiry_updated_at=${s.version}::timestamptz AND assurance=${s.assurance} AND reviewed_year=${s.referenceYear} AND outcome='current' AND valid_from<=clock_timestamp() AND expires_at>clock_timestamp() LIMIT 2`);
 return result.rows.length===1?result.rows[0].id:null;
}
type ReviewerView={status:"unavailable"}|{status:"ready";tenant:string;label:string;membershipId:string;version:string;assurance:string;phase:"not_requested"|"pending"|"accepted"|"declined"|"new_review_due";canAccept:boolean};
/** Only one owner-scoped fictional renewal case, no broad reviewer roster/pseudonyms/identity output. */
export async function readLocalCurrentnessReviewer(headers:Headers,tenant?:string):Promise<ReviewerView>{
 try{
  const {localAffiliationReviewActor}=await import("./local-affiliation-fixture"),{readCurrentMfaSession}=await import("@/server/auth/auth");
  const a=await localAffiliationReviewActor(headers,tenant);if(!a||a.kind!=="reviewer")return {status:"unavailable"};
  const proof=await readCurrentMfaSession(headers);if(!proof||proof.identitySubjectId!==a.subjectId||proof.sessionId!==a.sessionId||!await currentAffiliationReviewer(db,a))return {status:"unavailable"};
  const p=reviewMemberPlan(a),m=await memberFor(db,p),f=await factsFor(db,p),s=m&&f?project(m,f):null;if(!s||!f||!await currentAffiliationReviewer(db,a))return {status:"unavailable"};
  const phase=s.state==="review_due_again"?"new_review_due":s.decision===null?(s.state==="expired"&&s.renewal?"pending":"not_requested"):s.decision;
  return {status:"ready",tenant:p.tenantSlug,label:s.label,membershipId:p.membershipId,version:s.version,assurance:s.assurance,phase,canAccept:phase==="pending"&&!!await currentRenewalEvidence(db,p,s,f)};
 }catch{return {status:"unavailable"}}
}
/** Exact explicit independent fictional review; current assurance and academic fields never elevated or edited. */
export async function decideLocalCurrentnessRenewal(headers:Headers,raw:unknown):Promise<"accepted"|"declined"|"existing"|"stale"|"invalid"|"evidence_required"|"unavailable"|"failed">{
 const input=parseLocalRenewalDecision(raw);if(!input)return "invalid";
 try{
  const {localAffiliationReviewActor}=await import("./local-affiliation-fixture"),{readCurrentMfaSession,lockCurrentMfaSessionInTransaction}=await import("@/server/auth/auth");
  const a=await localAffiliationReviewActor(headers,input.tenant);if(!a||a.kind!=="reviewer"||input.membershipId!==a.plan.membershipId)return "unavailable";
  const proof=await readCurrentMfaSession(headers);if(!proof||proof.identitySubjectId!==a.subjectId||proof.sessionId!==a.sessionId)return "unavailable";
  const p=reviewMemberPlan(a);
  return await db.transaction(async tx=>{
   if(!await currentAffiliationReviewer(tx,a,true)||!await lockCurrentMfaSessionInTransaction(tx,proof))return "unavailable";
   const m=await memberFor(tx,p,true),f=await factsFor(tx,p),s=m&&f?project(m,f):null;
   if(!m||!f||!s||!await currentAffiliationReviewer(tx,a,true)||!await lockCurrentMfaSessionInTransaction(tx,proof))return "unavailable";
   if(s.decision!==null)return "existing";
   if(s.version!==input.version)return "stale";
   if(s.state!=="expired"||!s.renewal||!["L1","L2"].includes(s.assurance))return "unavailable";
   const evidence=input.decision==="accept"?await currentRenewalEvidence(tx,p,s,f):null;
   if(input.decision==="accept"&&!evidence)return "evidence_required";
   const accepted=input.decision==="accept",decision=accepted?"accepted":"declined";
   let updated=m;
   if(accepted){
    const next=await tx.update(memberships).set({lifecycle:"verified",updatedAt:sql`greatest(clock_timestamp(),${memberships.updatedAt}+interval '1 microsecond')`}).where(and(where(p),eq(memberships.lifecycle,"stale"),eq(memberships.assuranceLevel,m.assurance),sql`${memberships.updatedAt}=${m.version}::timestamptz`)).returning({id:memberships.id,version:versionSql(),assurance:memberships.assuranceLevel,lifecycle:memberships.lifecycle});
    if(next.length!==1||next[0].version<=m.version||next[0].assurance!==m.assurance||next[0].lifecycle!=="verified")throw Error("Exact fictional renewal did not restore current membership");updated=next[0];
   }
   const result=await tx.execute(sql`INSERT INTO local_affiliation_renewal_decisions(tenant_id,membership_id,reviewer_membership_id,previous_updated_at,new_updated_at,decision,reason,evidence_id,reviewed_year,assurance,previous_lifecycle,new_lifecycle)
    VALUES(${p.tenantId},${p.membershipId},${a.plan.reviewerMembershipId},${m.version}::timestamptz,${updated.version}::timestamptz,${decision},${accepted?"fresh_current_evidence":"not_confirmed"},${evidence},${s.referenceYear},${s.assurance},'stale',${updated.lifecycle})`);
   const current=await factsFor(tx,p),next=current?project(updated,current):null;
   if(result.rowCount!==1||!next||next.decision!==decision||next.state!==(accepted?"current":"expired")||!await currentAffiliationReviewer(tx,a,true)||!await lockCurrentMfaSessionInTransaction(tx,proof))throw Error("Exact fictional renewal decision not committed");
   return decision;
  },{isolationLevel:"serializable"});
 }catch{return "failed"}
}
