import "server-only";
import {and,eq,gt,sql} from "drizzle-orm";
import {db,type CampusHubDatabase} from "@/server/db/client";
import {authSessions,memberships} from "@/server/db/schema";
import {classifyLocalAffiliation,parseLocalAffiliationRenewal} from "@/domain/membership/local-affiliation-currentness";
import type {TrustedRequestContext} from "@/domain/authorization/trusted-request-context";
import type {PublicationContentExposure} from "@/domain/authorization/publication-read-contract";
import {ListPublicationsService} from "@/application/content/list-publications";
import {DrizzlePublicationRepository} from "@/server/repositories/publication-repository";
import {localAffiliationConfigured,localAffiliationFixture,localAffiliationActor} from "./local-affiliation-fixture";
type Actor=NonNullable<Awaited<ReturnType<typeof localAffiliationActor>>>;
type Plan=Actor["plans"][number];
type Reader=Pick<CampusHubDatabase,"select"|"execute">;
type LocalFacts={admission_year:number;reference_year:number;source:string;label:string;db_now_ms:number;expiry_admission_year:number|null;expiry_reference_year:number|null;previous_version:string|null;expiry_version:string|null;renewal_version:string|null};
type LocalState={id:string;version:string;assurance:string;lifecycle:string;admissionYear:number;referenceYear:number;label:string;state:"current"|"due"|"expired";renewal:boolean;now:Date};
function versionSql(){return sql<string>`to_char(${memberships.updatedAt} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;}
const where=(p:Plan)=>and(eq(memberships.id,p.membershipId),eq(memberships.tenantId,p.tenantId),eq(memberships.identitySubjectId,p.subjectId));
async function memberFor(r:Reader,p:Plan,lock=false){
 const q=r.select({id:memberships.id,version:versionSql(),assurance:memberships.assuranceLevel,lifecycle:memberships.lifecycle}).from(memberships).where(where(p)).limit(1);
 return (await(lock?q.for("update"):q))[0]??null;
}
async function factsFor(r:Reader,p:Plan):Promise<LocalFacts|null>{
 const result=await r.execute<LocalFacts>(sql`SELECT a.admission_year,c.reference_year,a.source,t.display_name label,floor(extract(epoch FROM clock_timestamp())*1000)::float8 db_now_ms,
   e.admission_year expiry_admission_year,e.reference_year expiry_reference_year,
   to_char(e.previous_updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') previous_version,
   to_char(e.new_updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') expiry_version,
   to_char(n.expiry_updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') renewal_version
 FROM local_affiliation_admissions a JOIN local_affiliation_clock c ON c.tenant_id=a.tenant_id
 JOIN tenants t ON t.id=a.tenant_id AND t.status='active' AND t.slug=${p.tenantSlug}
 JOIN tenant_module_states ms ON ms.tenant_id=t.id AND ms.module='verification' AND ms.enabled=true
 LEFT JOIN local_affiliation_expiries e ON e.tenant_id=a.tenant_id AND e.membership_id=a.membership_id
 LEFT JOIN local_affiliation_renewals n ON n.tenant_id=a.tenant_id AND n.membership_id=a.membership_id
 WHERE a.tenant_id=${p.tenantId} AND a.membership_id=${p.membershipId} LIMIT 2`);
 const f=result.rows[0];return result.rows.length===1&&f.source==="fictional_admission"&&typeof f.label==="string"&&!!f.label.trim()&&Number.isSafeInteger(f.db_now_ms)&&Number.isFinite(new Date(f.db_now_ms).getTime())?f:null;
}
function project(m:NonNullable<Awaited<ReturnType<typeof memberFor>>>,f:LocalFacts):LocalState|null{
 const expired=f.expiry_version!==null;
 const state=classifyLocalAffiliation(f.admission_year,f.reference_year,m.lifecycle,expired);
 if(!state||expired&&(f.expiry_admission_year!==f.admission_year||typeof f.expiry_reference_year!=="number"||f.expiry_reference_year-f.admission_year<6||!f.previous_version||!f.expiry_version||f.expiry_version<=f.previous_version||f.expiry_version!==m.version)||!expired&&(f.previous_version!==null||f.expiry_admission_year!==null||f.expiry_reference_year!==null)||f.renewal_version!==null&&f.renewal_version!==f.expiry_version)return null;
 return {...m,admissionYear:f.admission_year,referenceYear:f.reference_year,label:f.label,state,renewal:f.renewal_version!==null,now:new Date(f.db_now_ms)};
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
type OwnView={status:"unavailable"}|{status:"ready";choices:{tenant:string;label:string}[];selected:null|{tenant:string;label:string;memberId:string;version:string;admissionYear:number;referenceYear:number;assurance:string;currentness:"current"|"expired";renewal:boolean;notices:readonly PublicNotice[]}};
export async function readLocalOwnAffiliation(headers:Headers,tenant?:string):Promise<OwnView>{
 try{
  const a=await localAffiliationActor(headers);if(!a||!await sessionFor(db,a))return {status:"unavailable"};
  const choices:{tenant:string;label:string}[]=[];
  for(const p of a.plans){const f=await factsFor(db,p);if(f)choices.push({tenant:p.tenantSlug,label:f.label});}
  if(!choices.length)return {status:"unavailable"};
  if(tenant===undefined)return {status:"ready",choices,selected:null};
  const p=a.plans.find(x=>x.tenantSlug===tenant);if(!p)return {status:"unavailable"};
  const s=await reconcileOwn(a,p);if(!s||s.state==="due")return {status:"unavailable"};
  const notices=s.state==="expired"?await readGuestNotices(p,s.now):[];
  const m=await memberFor(db,p),f=await factsFor(db,p),current=m&&f?project(m,f):null;
  if(!notices||!current||current.state!==s.state||current.version!==s.version||!await sessionFor(db,a))return {status:"unavailable"};
  return {status:"ready",choices,selected:{tenant:p.tenantSlug,label:s.label,memberId:s.id,version:s.version,admissionYear:s.admissionYear,referenceYear:s.referenceYear,assurance:s.assurance,currentness:s.state,renewal:s.renewal,notices}};
 }catch{return {status:"unavailable"}}
}
export async function submitLocalAffiliationRenewal(headers:Headers,raw:unknown):Promise<"submitted"|"existing"|"invalid"|"stale"|"unavailable"|"failed">{
 const input=parseLocalAffiliationRenewal(raw);if(!input)return "invalid";
 try{
  const a=await localAffiliationActor(headers,input.tenant),p=a?.plans[0];if(!a||!p||p.membershipId!==input.membershipId)return "unavailable";
  return await db.transaction(async tx=>{
   if(!await sessionFor(tx,a,true))return "unavailable";
   const m=await memberFor(tx,p,true),f=await factsFor(tx,p);if(!m||!f||!await sessionFor(tx,a,true))return "unavailable";
   const s=project(m,f);if(!s||s.state!=="expired")return "unavailable";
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
