import "server-only";
import {and,eq,gt,sql} from "drizzle-orm";
import {parseOwnYearCorrection,planOwnYearCorrection,profileYearOptions} from "@/domain/membership/own-profile-year-correction";
import {getAuth} from "@/server/auth/auth";
import {resolveStudentHomeContext} from "@/server/context/student-home-context";
import {db} from "@/server/db/client";
import {authSessions,memberships,tenants,tenantAcademicYearConfig} from "@/server/db/schema";
import {localProfileFixture} from "./local-profile-fixture";
function versionSql(){return sql<string>`to_char(${memberships.updatedAt} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;}
type State="invalid"|"unavailable"|"stale"|"unchanged"|"failed"|{status:"saved";version:string;value:number|null};
async function ownProfile(tenantSlug:string,requestHeaders:Headers){
 const fixture=localProfileFixture(),plan=fixture?.plans.find(p=>p.tenantSlug===tenantSlug);
 if(!fixture?.correctionEnabled||!plan)return null;
 const auth=getAuth();if(!auth)return null;
 const session=await auth.api.getSession({headers:requestHeaders,query:{disableCookieCache:true}});
 if(!session||session.user.id!==plan.studentId||typeof session.session.id!=="string"||!session.session.id)return null;
 const current=await resolveStudentHomeContext({mode:"current",expectedTenantSlug:tenantSlug});
 if(current.status!=="READY")return null;
 const context=current.request.context;
 return context.identitySubjectId===plan.studentId&&context.tenantId===plan.tenantId&&context.membershipId===plan.membershipId&&context.tenantStatus==="active"&&context.membershipStatus==="verified"
 ?{context,sessionId:session.session.id}:null;
}
function ownRow(access:NonNullable<Awaited<ReturnType<typeof ownProfile>>>){
 return and(eq(memberships.tenantId,access.context.tenantId),eq(memberships.id,access.context.membershipId),eq(memberships.identitySubjectId,access.context.identitySubjectId),eq(memberships.lifecycle,"verified"),eq(memberships.assuranceLevel,access.context.assuranceLevel));
}
/** Local-only safe form projection. Derived years stay read-only. */
export async function readLocalProfileYearEditor(requestHeaders:Headers,tenantSlug:string){
 try{
  const access=await ownProfile(tenantSlug,requestHeaders);if(!access)return null;
  const [row]=await db.select({value:memberships.academicYear,provenance:memberships.academicYearProvenance,version:versionSql()}).from(memberships).where(ownRow(access)).limit(1);
  const [config]=await db.select({minimumYear:tenantAcademicYearConfig.minimumYear,maximumYear:tenantAcademicYearConfig.maximumYear}).from(tenantAcademicYearConfig).where(eq(tenantAcademicYearConfig.tenantId,access.context.tenantId)).limit(1);
  if(!row)return null;
  const years=profileYearOptions(config??null);
  if(!years.length||planOwnYearCorrection(row.value,row.provenance,null,config??null).kind==="denied")return null;
  return {value:row.value,version:row.version,years};
 }catch{return null;}
}
/** Only the approved owned local fixture; canonical membership row plus a private local append-only revision in the same transaction. No new role/evidence/provenance claims. */
export async function correctLocalOwnProfileYear(requestHeaders:Headers,raw:unknown):Promise<State>{
 const input=parseOwnYearCorrection(raw);if(!input)return "invalid";
 try{
  const access=await ownProfile(input.tenant,requestHeaders);if(!access)return "unavailable";
  const {context,sessionId}=access;
  return await db.transaction(async tx=>{
   const activeSession=()=>tx.select({id:authSessions.id}).from(authSessions).where(and(eq(authSessions.id,sessionId),eq(authSessions.userId,context.identitySubjectId),gt(authSessions.expiresAt,sql`clock_timestamp()`))).for("share").limit(1);
   if((await activeSession()).length!==1)return "unavailable" as const;
   const [tenant]=await tx.select({id:tenants.id}).from(tenants).where(and(eq(tenants.id,context.tenantId),eq(tenants.status,"active"))).limit(1);
   if(!tenant)return "unavailable" as const;
   const [row]=await tx.select({value:memberships.academicYear,provenance:memberships.academicYearProvenance,version:versionSql()}).from(memberships).where(ownRow(access)).for("update").limit(1);
   if(!row||(await activeSession()).length!==1)return "unavailable" as const;
   if(row.version!==input.version)return "stale" as const;
   const [config]=await tx.select({minimumYear:tenantAcademicYearConfig.minimumYear,maximumYear:tenantAcademicYearConfig.maximumYear}).from(tenantAcademicYearConfig).where(eq(tenantAcademicYearConfig.tenantId,context.tenantId)).limit(1);
   const next=planOwnYearCorrection(row.value,row.provenance,input.year,config??null);
   if(next.kind==="denied")return "invalid" as const;
   if(next.kind==="unchanged")return "unchanged" as const;
   const updated=await tx.update(memberships).set({academicYear:next.value,academicYearProvenance:next.provenance,updatedAt:sql`greatest(clock_timestamp(),${memberships.updatedAt}+interval '1 microsecond')`})
    .where(and(ownRow(access),sql`${memberships.updatedAt}=${row.version}::timestamptz`)).returning({version:versionSql(),value:memberships.academicYear,provenance:memberships.academicYearProvenance});
   if(updated.length!==1||updated[0].value!==next.value||updated[0].provenance!==next.provenance||updated[0].version<=row.version)throw Error("Local profile correction did not persist exactly");
   const wrote=await tx.execute(sql`INSERT INTO local_profile_year_revisions(tenant_id,membership_id,previous_updated_at,new_updated_at,previous_year,previous_provenance,new_year,new_provenance)
    VALUES(${context.tenantId},${context.membershipId},${row.version}::timestamptz,${updated[0].version}::timestamptz,${row.value},${row.provenance},${next.value},${next.provenance})`);
   if(wrote.rowCount!==1)throw Error("Local profile history missing");
   return {status:"saved",version:updated[0].version,value:updated[0].value} as const;
  },{isolationLevel:"serializable"});
 }catch{return "failed";}
}
