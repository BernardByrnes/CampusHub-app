import "server-only";
import {and,eq,sql} from "drizzle-orm";
import {db,type CampusHubDatabase} from "@/server/db/client";
import {academicDivisions,memberships,programmes,tenants,tenantModuleStates} from "@/server/db/schema";
import {lockCurrentMfaSessionInTransaction} from "@/server/auth/auth";
import {parseCatalogueChange,parseCatalogueSchedule,type CatalogueSchedule} from "@/domain/membership/local-catalogue-settings";
import {localCatalogueSettingsActor} from "./local-catalogue-settings-fixture";
type Actor=NonNullable<Awaited<ReturnType<typeof localCatalogueSettingsActor>>>;
type Reader=Pick<CampusHubDatabase,"select"|"execute">;
type Row={id:string;label:string;status:"active"|"inactive"|"merged";version:string};
type Faculty=Row&{parent:string|null;level:number};
type Programme=Row&{facultyId:string;schedule:CatalogueSchedule};
type Result="saved"|"no_change"|"duplicate"|"blocked"|"stale"|"invalid"|"unavailable"|"failed";
const versionFor=(s:typeof academicDivisions.updatedAt|typeof programmes.updatedAt)=>sql<string>`to_char(${s} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
async function authorized(r:Reader,a:Actor){
 const p=a.plan;
 const [t]=await r.select({label:tenants.displayName}).from(tenants).where(and(eq(tenants.id,p.tenantId),eq(tenants.slug,p.tenantSlug),eq(tenants.status,"active"))).limit(1);
 const [module]=await r.select({enabled:tenantModuleStates.enabled}).from(tenantModuleStates).where(and(eq(tenantModuleStates.tenantId,p.tenantId),eq(tenantModuleStates.module,"verification"))).limit(1);
 if(!t?.label.trim()||!module?.enabled)return null;
 const q=r.select({id:memberships.id}).from(memberships).where(and(eq(memberships.tenantId,p.tenantId),eq(memberships.id,p.adminMembershipId),eq(memberships.identitySubjectId,a.subjectId),eq(memberships.assuranceLevel,"L2"),eq(memberships.lifecycle,"verified"))).limit(1);
 // No membership UPDATE/row-lock entitlement: exact current fixture admin is read before and after scoped row locks in the serializable transaction; current provider MFA session is separately locked.
 if((await q).length!==1)return null;
 const auth=await r.execute<{ok:boolean}>(sql`SELECT TRUE ok FROM local_catalogue_admins WHERE tenant_id=${p.tenantId} AND admin_membership_id=${p.adminMembershipId} AND revoked_at IS NULL AND expires_at>clock_timestamp() LIMIT 2`);
 return auth.rows.length===1&&auth.rows[0].ok===true?t.label:null;
}
const facultyIdFilter=(tid:string,id:string)=>and(eq(academicDivisions.tenantId,tid),eq(academicDivisions.id,id),eq(academicDivisions.level,1));
const programmeIdFilter=(tid:string,id:string)=>and(eq(programmes.tenantId,tid),eq(programmes.id,id));
async function facultyFor(r:Reader,tid:string,id:string,lock=false):Promise<Faculty|null>{
 const q=r.select({id:academicDivisions.id,label:academicDivisions.label,status:academicDivisions.status,parent:academicDivisions.parentAcademicDivisionId,level:academicDivisions.level,version:versionFor(academicDivisions.updatedAt)}).from(academicDivisions).where(facultyIdFilter(tid,id)).limit(1);
 const x=(await(lock?q.for("update"):q))[0];return x&&x.parent===null?x:null;
}
async function scheduleFor(r:Reader,tid:string,id:string):Promise<CatalogueSchedule|null>{
 const q=await r.execute<{schedule:CatalogueSchedule}>(sql`SELECT schedule FROM local_catalogue_programme_schedules WHERE tenant_id=${tid} AND programme_id=${id} LIMIT 2`);
 return q.rows.length===0?"unspecified":q.rows.length===1?parseCatalogueSchedule(q.rows[0].schedule):null;
}
async function programmeFor(r:Reader,tid:string,id:string,lock=false):Promise<Programme|null>{
 const q=r.select({id:programmes.id,label:programmes.label,status:programmes.status,facultyId:programmes.academicDivisionId,version:versionFor(programmes.updatedAt)}).from(programmes).where(programmeIdFilter(tid,id)).limit(1);
 const x=(await(lock?q.for("update"):q))[0];if(!x)return null;
 const schedule=await scheduleFor(r,tid,id);return schedule?{...x,schedule}:null;
}
type View={status:"unavailable"}|{status:"ready";tenant:string;label:string;faculties:Faculty[];programmes:Programme[]};
export async function readLocalCatalogueSettings(headers:Headers,tenant?:string):Promise<View>{
 try{
  const a=await localCatalogueSettingsActor(headers,tenant);if(!a)return {status:"unavailable"};
  const label=await authorized(db,a);if(!label)return {status:"unavailable"};
  const tid=a.plan.tenantId;
  const fs=await db.select({id:academicDivisions.id,label:academicDivisions.label,status:academicDivisions.status,parent:academicDivisions.parentAcademicDivisionId,level:academicDivisions.level,version:versionFor(academicDivisions.updatedAt)}).from(academicDivisions).where(and(eq(academicDivisions.tenantId,tid),eq(academicDivisions.level,1))).limit(21);
  const ps=await db.select({id:programmes.id,label:programmes.label,status:programmes.status,facultyId:programmes.academicDivisionId,version:versionFor(programmes.updatedAt)}).from(programmes).where(eq(programmes.tenantId,tid)).limit(21);
  if(fs.length>20||ps.length>20||fs.some(f=>f.parent!==null||!f.label.trim())||ps.some(p=>!p.label.trim()))return {status:"unavailable"};
  const courses:Programme[]=[];
  for(const p of ps.filter(p=>p.status!=="merged"&&fs.some(f=>f.id===p.facultyId&&f.status!=="merged"))){
   const schedule=await scheduleFor(db,tid,p.id);if(!schedule)return {status:"unavailable"};courses.push({...p,schedule});
  }
  const sort=<T extends Row>(x:T[])=>x.sort((a,b)=>a.label.localeCompare(b.label)||a.id.localeCompare(b.id));
  return {status:"ready",tenant:a.plan.tenantSlug,label,faculties:sort(fs.filter(f=>f.status!=="merged")),programmes:sort(courses)};
 }catch{return {status:"unavailable"}}
}
async function duplicate(r:Reader,tid:string,facultyId:string|null,label:string,exclude:string|null){
 const q=facultyId?await r.execute<{found:boolean}>(sql`SELECT TRUE found FROM programmes WHERE tenant_id=${tid} AND academic_division_id=${facultyId} AND status<>'merged' AND lower(label)=lower(${label}) AND (${exclude}::uuid IS NULL OR id<>${exclude}::uuid) LIMIT 1`):await r.execute<{found:boolean}>(sql`SELECT TRUE found FROM academic_divisions WHERE tenant_id=${tid} AND level=1 AND status<>'merged' AND lower(label)=lower(${label}) AND (${exclude}::uuid IS NULL OR id<>${exclude}::uuid) LIMIT 1`);
 return q.rows.length>0;
}
async function hasActiveChildren(r:Reader,tid:string,id:string){
 const q=await r.execute<{found:boolean}>(sql`SELECT TRUE found WHERE EXISTS(SELECT 1 FROM programmes WHERE tenant_id=${tid} AND academic_division_id=${id} AND status='active') OR EXISTS(SELECT 1 FROM academic_divisions WHERE tenant_id=${tid} AND parent_academic_division_id=${id} AND status='active')`);
 return q.rows.length>0;
}
export async function changeLocalCatalogue(headers:Headers,raw:unknown):Promise<Result>{
 const input=parseCatalogueChange(raw);if(!input)return "invalid";
 try{
  const a=await localCatalogueSettingsActor(headers,input.tenant);if(!a)return "unavailable";
  const p=a.plan,tid=p.tenantId;const isCourse=input.operation.endsWith("programme"),create=input.operation.startsWith("create_"),retire=input.operation.startsWith("retire_");
  return await db.transaction(async tx=>{
   if(!await authorized(tx,a)||!await lockCurrentMfaSessionInTransaction(tx,a.proof))return "unavailable";
   let before:Faculty|Programme|null=null,after:Row|null=null,oldSchedule:CatalogueSchedule|null=null,newSchedule:CatalogueSchedule|null=null;
   let facultyId:string|null=null;
   if(create){
    if(isCourse){
     if(!input.facultyId)return "invalid";
     const parent=await facultyFor(tx,tid,input.facultyId,true);if(!parent||parent.status!=="active")return "unavailable";
     facultyId=parent.id;
    }
    const count=isCourse?await tx.execute<{n:number}>(sql`SELECT count(*)::int n FROM programmes WHERE tenant_id=${tid}`):await tx.execute<{n:number}>(sql`SELECT count(*)::int n FROM academic_divisions WHERE tenant_id=${tid} AND level=1`);
    if(count.rows.length!==1||count.rows[0].n>=20)return "blocked";
    if(!input.label||await duplicate(tx,tid,facultyId,input.label,null))return "duplicate";
   }else{
    if(!input.resourceId)return "invalid";
    before=isCourse?await programmeFor(tx,tid,input.resourceId,true):await facultyFor(tx,tid,input.resourceId,true);
    if(!before)return "unavailable";
    if(before.version!==input.version||before.status!=="active")return "stale";
    if(isCourse&&"facultyId" in before){facultyId=before.facultyId;oldSchedule=before.schedule;const parent=await facultyFor(tx,tid,facultyId,true);if(!parent||!retire&&parent.status!=="active")return "unavailable";}
    if(retire&&!isCourse&&await hasActiveChildren(tx,tid,before.id))return "blocked";
    if(!retire&&input.label&&await duplicate(tx,tid,facultyId,input.label,before.id))return "duplicate";
    if(!retire&&before.label===input.label&&(!isCourse||oldSchedule===input.schedule))return "no_change";
   }
   if(!await authorized(tx,a)||!await lockCurrentMfaSessionInTransaction(tx,a.proof))return "unavailable";
   if(create){
    if(isCourse){
     if(!facultyId||!input.label||!input.schedule)return "invalid";
     const q=await tx.execute<Row>(sql`INSERT INTO programmes(tenant_id,academic_division_id,label,status) VALUES(${tid},${facultyId},${input.label},'active') RETURNING id,label,status,to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') version`);
     after=q.rows.length===1?q.rows[0]:null;newSchedule=input.schedule;
    }else{
     if(!input.label)return "invalid";
     const q=await tx.execute<Row>(sql`INSERT INTO academic_divisions(tenant_id,label,status) VALUES(${tid},${input.label},'active') RETURNING id,label,status,to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') version`);
     after=q.rows.length===1?q.rows[0]:null;
    }
   }else if(before){
    if(isCourse){
     const q=await tx.update(programmes).set({...(!retire?{label:input.label!}:{status:"inactive" as const}),updatedAt:sql`greatest(clock_timestamp(),${programmes.updatedAt}+interval '1 microsecond')`}).where(and(programmeIdFilter(tid,before.id),eq(programmes.status,"active"),sql`${programmes.updatedAt}=${before.version}::timestamptz`)).returning({id:programmes.id,label:programmes.label,status:programmes.status,version:versionFor(programmes.updatedAt)});
     after=q.length===1?q[0]:null;newSchedule=retire?oldSchedule:input.schedule;
    }else{
     const q=await tx.update(academicDivisions).set({...(!retire?{label:input.label!}:{status:"inactive" as const}),updatedAt:sql`greatest(clock_timestamp(),${academicDivisions.updatedAt}+interval '1 microsecond')`}).where(and(facultyIdFilter(tid,before.id),eq(academicDivisions.status,"active"),sql`${academicDivisions.updatedAt}=${before.version}::timestamptz`)).returning({id:academicDivisions.id,label:academicDivisions.label,status:academicDivisions.status,version:versionFor(academicDivisions.updatedAt)});
     after=q.length===1?q[0]:null;
    }
   }
   if(!after||before&&(after.id!==before.id||after.version<=before.version)||after.label!==(retire?before?.label:input.label)||after.status!==(retire?"inactive":"active"))throw Error("Exact catalogue mutation did not persist");
   if(isCourse&&!retire){
    if(!newSchedule)throw Error("Missing exact programme schedule");
    const q=await tx.execute(sql`INSERT INTO local_catalogue_programme_schedules(tenant_id,programme_id,schedule) VALUES(${tid},${after.id},${newSchedule}) ON CONFLICT(tenant_id,programme_id) DO UPDATE SET schedule=EXCLUDED.schedule`);
    if(q.rowCount!==1)throw Error("Exact catalogue schedule did not persist");
   }
   const audit=await tx.execute(sql`INSERT INTO local_catalogue_history(tenant_id,admin_membership_id,faculty_id,programme_id,operation,previous_updated_at,new_updated_at,old_label,new_label,old_status,new_status,old_schedule,new_schedule) VALUES(${tid},${p.adminMembershipId},${isCourse?null:after.id},${isCourse?after.id:null},${input.operation},${before?.version??null}::timestamptz,${after.version}::timestamptz,${before?.label??null},${after.label},${before?.status??null},${after.status},${oldSchedule},${newSchedule})`);
   if(audit.rowCount!==1)throw Error("Exact catalogue history did not append");
   return "saved";
  },{isolationLevel:"serializable"});
 }catch(error){
  const e=error as {code?:string;constraint?:string;cause?:{code?:string;constraint?:string}};
  const c=e.cause??e;if(c.code==="23505"&&["local_catalogue_faculty_label","local_catalogue_programme_label"].includes(c.constraint??""))return "duplicate";
  if(c.code==="40001")return "stale";
  return "failed";
 }
}
