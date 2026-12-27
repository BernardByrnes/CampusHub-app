import "server-only";
import {sql} from "drizzle-orm";
import {db,type CampusHubDatabase} from "@/server/db/client";
import {lockCurrentMfaSessionInTransaction} from "@/server/auth/auth";
import {parseLocalTenantSetup} from "@/domain/tenancy/local-tenant-setup";
import {localTenantSetupActor} from "./local-tenant-setup-fixture";
type Actor=NonNullable<Awaited<ReturnType<typeof localTenantSetupActor>>>;
type Reader=Pick<CampusHubDatabase,"execute">;
type State={version:number;name:string|null;timezone:string|null;campus:string|null;faculty:string|null;programme:string|null;minimum_year:number|null;maximum_year:number|null;suspended:boolean;modules_off:boolean;db:string;login:string;role:string};
type Outcome="created"|"saved"|"unchanged"|"stale"|"invalid"|"unavailable"|"failed";
const args=(a:Actor)=>sql`${a.plan.tenantId}::uuid,${a.plan.tenantSlug},${a.plan.operatorSubjectId},${a.sessionId},${a.plan.campusId}::uuid,${a.plan.facultyId}::uuid,${a.plan.programmeId}::uuid`;
async function state(r:Reader,a:Actor){
 const rows=(await r.execute<State>(sql`SELECT x.*,current_database() db,session_user login,current_user role FROM public.local_tenant_setup_read(${args(a)}) x`)).rows;
 const v=rows[0];if(rows.length!==1||v.db!==a.database||v.login!==a.role||v.role!==a.role||!Number.isSafeInteger(v.version)||v.version<0)return null;
 const metadata=[v.name,v.timezone,v.campus],catalogue=[v.faculty,v.programme,v.minimum_year,v.maximum_year];
 if(v.version===0){if([...metadata,...catalogue].some(x=>x!==null)||v.suspended||v.modules_off)return null;}
 else if(metadata.some(x=>typeof x!=="string"||!x.trim())||!v.suspended||!v.modules_off||!(catalogue.every(x=>x===null)||typeof v.faculty==="string"&&!!v.faculty.trim()&&typeof v.programme==="string"&&!!v.programme.trim()&&Number.isSafeInteger(v.minimum_year)&&Number.isSafeInteger(v.maximum_year)))return null;
 return v;
}
export async function readLocalTenantSetup(headers:Headers,tenant?:string){
 try{
 const a=await localTenantSetupActor(headers,tenant);if(!a)return {status:"unavailable"} as const;
 return await db.transaction(async tx=>{
 const v=await state(tx,a);if(!v||!await lockCurrentMfaSessionInTransaction(tx,a.proof))return {status:"unavailable"} as const;
 return {status:"ready",tenant:a.plan.tenantSlug,version:v.version,name:v.name,timezone:v.timezone,campus:v.campus,faculty:v.faculty,programme:v.programme,minimumYear:v.minimum_year,maximumYear:v.maximum_year,modulesOff:v.modules_off,suspended:v.suspended} as const;
 });
 }catch{return {status:"unavailable"} as const}
}
export async function applyLocalTenantSetup(headers:Headers,raw:unknown):Promise<Outcome>{
 const input=parseLocalTenantSetup(raw);if(!input)return "invalid";
 try{
 const a=await localTenantSetupActor(headers,input.tenant);if(!a)return "unavailable";
 return await db.transaction(async tx=>{
 const before=await state(tx,a);if(!before||!await lockCurrentMfaSessionInTransaction(tx,a.proof))return "unavailable";if(before.version!==input.version)return "stale";
 const rows=(await tx.execute<{outcome:string}>(sql`SELECT public.local_tenant_setup_apply(${args(a)},${input.operation},${input.version}::integer,${input.name}::text,${input.timezone}::text,${input.campus}::text,${input.faculty}::text,${input.programme}::text,${input.minimumYear}::integer,${input.maximumYear}::integer) outcome`)).rows;
 const outcome=rows[0]?.outcome;if(rows.length!==1||!["created","saved","unchanged","stale","invalid","unavailable"].includes(outcome))throw Error("Local setup receipt invalid");
 const after=await state(tx,a);if(!after||!await lockCurrentMfaSessionInTransaction(tx,a.proof))throw Error("Local setup scope changed");
 if(outcome==="created"||outcome==="saved"){if(after.version!==before.version+1||!after.suspended||!after.modules_off)throw Error("Canonical local setup state inconsistent")}
 else if(after.version!==before.version)throw Error("Unexpected local setup change");
 return outcome as Outcome;
 },{isolationLevel:"serializable"});
 }catch{return "failed"}
}
