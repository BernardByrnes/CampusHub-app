import "server-only";
import {and,eq,gt,inArray,sql} from "drizzle-orm";
import {parsePendingMembershipInput,pendingMembershipChoicesMatch,type LocalPendingCatalogue} from "@/domain/membership/local-pending-membership-input";
import {db,type CampusHubDatabase} from "@/server/db/client";
import {academicDivisions,authSessions,campuses,memberships,programmes,tenants} from "@/server/db/schema";
import {localPendingMembershipActor} from "./local-pending-membership-fixture";
type Actor=NonNullable<Awaited<ReturnType<typeof localPendingMembershipActor>>>;
type TenantPlan=Actor["plan"]["tenants"][number];
type Reader=Pick<CampusHubDatabase,"select"|"execute">;
type Selection={id:string;slug:string;label:string};
type RequestSummary={campus:string;division:string;programme:string;admissionYear:number|null;schedule:string|null};
type View={status:"unavailable"}|{status:"ready";choices:Selection[];selected:null|{tenant:Selection;catalogue:LocalPendingCatalogue;existing:"none"|"pending"|"other";receipt:RequestSummary|null}};
async function activeChoices(reader:Reader,actor:Actor){
 const rows=await reader.select({id:tenants.id,slug:tenants.slug,label:tenants.displayName}).from(tenants)
 .where(and(inArray(tenants.id,actor.plan.tenants.map(t=>t.id)),eq(tenants.status,"active"))).limit(3);
 if(rows.length>2||rows.some(r=>!actor.plan.tenants.some(t=>t.id===r.id&&t.slug===r.slug)||!r.label.trim()))return [];
 return actor.plan.tenants.flatMap(t=>rows.filter(r=>r.id===t.id&&r.slug===t.slug));
}
async function readCatalogue(reader:Reader,plan:TenantPlan):Promise<LocalPendingCatalogue|null>{
 const locations=await reader.select({id:campuses.id,label:campuses.label}).from(campuses).where(and(eq(campuses.tenantId,plan.id),eq(campuses.status,"active"))).limit(21);
 const divisions=await reader.select({id:academicDivisions.id,label:academicDivisions.label,parent:academicDivisions.parentAcademicDivisionId}).from(academicDivisions).where(and(eq(academicDivisions.tenantId,plan.id),eq(academicDivisions.status,"active"))).limit(21);
 const courses=await reader.select({id:programmes.id,label:programmes.label,divisionId:programmes.academicDivisionId}).from(programmes).where(and(eq(programmes.tenantId,plan.id),eq(programmes.status,"active"))).limit(21);
 if(!locations.length||[locations,divisions,courses].some(list=>list.length>20||list.some(row=>!row.label.trim())))return null;
 const eligibleDivisions=divisions.filter(d=>!d.parent||divisions.some(p=>p.id===d.parent&&!p.parent)).map(({id,label})=>({id,label}));
 const sort=<T extends {id:string;label:string}>(rows:T[])=>rows.sort((a,b)=>a.label.localeCompare(b.label)||a.id.localeCompare(b.id));
 return {campuses:sort(locations),divisions:sort(eligibleDivisions),programmes:sort(courses.filter(c=>eligibleDivisions.some(d=>d.id===c.divisionId)).map(c=>({...c,schedules:plan.schedules.find(p=>p.programmeId===c.id)?.values??[]}))),admissionYears:[...plan.admissionYears].sort((a,b)=>b-a)};
}
const own=(t:string,subjectId:string)=>and(eq(memberships.tenantId,t),eq(memberships.identitySubjectId,subjectId));
async function existingMember(reader:Reader,tenantId:string,subjectId:string){
 return (await reader.select({id:memberships.id,lifecycle:memberships.lifecycle,assurance:memberships.assuranceLevel,campusId:memberships.campusId,campusProvenance:memberships.campusProvenance,divisionId:memberships.academicDivisionId,divisionProvenance:memberships.academicDivisionProvenance,programmeId:memberships.programmeId,programmeProvenance:memberships.programmeProvenance}).from(memberships).where(own(tenantId,subjectId)).limit(1))[0]??null;
}
async function receiptFor(reader:Reader,tenantId:string,member:NonNullable<Awaited<ReturnType<typeof existingMember>>>,catalogue:LocalPendingCatalogue):Promise<RequestSummary|null>{
 if(member.lifecycle!=="pending_review"||member.assurance!=="L0"||member.campusProvenance!=="self_declared")return null;
 const r=await reader.execute<{programme_not_listed:boolean;admission_year:number|null;study_schedule:"day"|"evening"|null;request_version:number}>(sql`SELECT programme_not_listed,admission_year,study_schedule,request_version FROM local_pending_membership_requests WHERE tenant_id=${tenantId} AND membership_id=${member.id} LIMIT 2`);
 if(r.rows.length!==1||r.rows[0].request_version!==1)return null;const request=r.rows[0];
 const location=catalogue.campuses.find(c=>c.id===member.campusId),d=catalogue.divisions.find(v=>v.id===member.divisionId),p=catalogue.programmes.find(v=>v.id===member.programmeId);
 return {campus:location?.label??"Previously selected campus",division:member.divisionId?(d?.label??"Previously selected academic unit"):"Not given",programme:request.programme_not_listed?"Not listed":member.programmeId?(p?.label??"Previously selected programme"):"Not given",admissionYear:request.admission_year,schedule:request.study_schedule};
}
/** Tenant choice is only a public routing hint; existing Membership lookup is exactly current own signed subject + active fixture tenant. */
export async function readLocalPendingMembership(requestHeaders:Headers,tenantSlug?:string):Promise<View>{
 try{
  const actor=await localPendingMembershipActor(requestHeaders);if(!actor)return {status:"unavailable"};
  const choices=await activeChoices(db,actor);if(!choices.length)return {status:"unavailable"};
  if(tenantSlug===undefined)return {status:"ready",choices,selected:null};
  const t=choices.find(v=>v.slug===tenantSlug),plan=actor.plan.tenants.find(v=>v.id===t?.id&&v.slug===tenantSlug);
  if(!t||!plan)return {status:"unavailable"};
  const catalogue=await readCatalogue(db,plan);if(!catalogue)return {status:"unavailable"};
  const m=await existingMember(db,plan.id,actor.subjectId);
  const receipt=m?await receiptFor(db,plan.id,m,catalogue):null;
  return {status:"ready",choices,selected:{tenant:t,catalogue,existing:m?(receipt?"pending":"other"):"none",receipt}};
 }catch{return {status:"unavailable"}}
}
type Result="submitted"|"existing"|"invalid"|"unavailable"|"stale"|"failed";
/** Current signed fictional applicant creates exactly one canonical L0/pending Membership and immutable local submission; no verification/role/XP or private access. */
export async function submitLocalPendingMembership(requestHeaders:Headers,raw:unknown):Promise<Result>{
 const input=parsePendingMembershipInput(raw);if(!input)return "invalid";
 try{
  const actor=await localPendingMembershipActor(requestHeaders);if(!actor)return "unavailable";
  const plan=actor.plan.tenants.find(t=>t.slug===input.tenant);if(!plan)return "unavailable";
  const result=await db.transaction(async tx=>{
   const session=()=>tx.select({id:authSessions.id}).from(authSessions).where(and(eq(authSessions.id,actor.sessionId),eq(authSessions.userId,actor.subjectId),gt(authSessions.expiresAt,sql`clock_timestamp()`))).for("share").limit(1);
   if((await session()).length!==1)return "unavailable" as const;
   const [t]=await tx.select({id:tenants.id}).from(tenants).where(and(eq(tenants.id,plan.id),eq(tenants.slug,plan.slug),eq(tenants.status,"active"))).limit(1);
   if(!t)return "unavailable" as const;
   if(await existingMember(tx,plan.id,actor.subjectId))return "existing" as const;
   const catalogue=await readCatalogue(tx,plan);if(!catalogue||!pendingMembershipChoicesMatch(input,catalogue))return "invalid" as const;
   if((await session()).length!==1)return "unavailable" as const;
   // List only the admitted write columns; ORM-generated DEFAULT columns would unnecessarily require wider INSERT rights.
   const result=await tx.execute<{id:string;lifecycle:string;assurance_level:string}>(sql`INSERT INTO memberships(tenant_id,identity_subject_id,assurance_level,lifecycle,campus_id,campus_provenance,academic_division_id,academic_division_provenance,programme_id,programme_provenance)
    VALUES(${plan.id},${actor.subjectId},'L0','pending_review',${input.campusId},'self_declared',${input.divisionId},${input.divisionId?"self_declared":"optional"},${input.programmeId},${input.programmeId?"self_declared":"optional"})
    ON CONFLICT(tenant_id,identity_subject_id) DO NOTHING RETURNING id,lifecycle,assurance_level`);
   if(result.rows.length===0)return "stale" as const;
   const m=result.rows[0];if(result.rows.length!==1||m.lifecycle!=="pending_review"||m.assurance_level!=="L0")throw Error("Pending membership did not persist exactly");
   const stored=await tx.execute(sql`INSERT INTO local_pending_membership_requests(tenant_id,membership_id,actor_membership_id,programme_not_listed,admission_year,study_schedule) VALUES(${plan.id},${m.id},${m.id},${input.programmeNotListed},${input.admissionYear},${input.schedule})`);
   if(stored.rowCount!==1)throw Error("Pending membership request did not persist");
   return "submitted" as const;
  },{isolationLevel:"serializable"});
  if(result!=="stale")return result;
  const current=await readLocalPendingMembership(requestHeaders,input.tenant);
  return current.status==="ready"&&current.selected&&current.selected.existing!=="none"?"existing":"stale";
 }catch(error){
  // Concurrent unique/serialization loss is a current-state read, never a second blind write.
  const e=error as {code?:string;cause?:{code?:string}};
  if([e?.code,e?.cause?.code].some(code=>code==="40001"||code==="23505")){
   const view=await readLocalPendingMembership(requestHeaders,input.tenant);
   return view.status==="ready"&&view.selected&&view.selected.existing!=="none"?"existing":"stale";
  }
  return "failed";
 }
}
