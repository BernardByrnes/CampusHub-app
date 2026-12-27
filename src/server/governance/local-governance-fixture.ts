import "server-only";
import {isUuid} from "@/domain/identifiers/uuid";
export type GovernancePlan=Readonly<{
 tenantId:string;tenantSlug:string;adminSubjectId:string;adminMembershipId:string;alternateSubjectId:string;alternateMembershipId:string;
 delegateSubjectId:string;delegateMembershipId:string;applicantSubjectId:string;initialTermId:string;nextTermId:string;
 admissionYears:readonly number[];schedules:readonly {programmeId:string;values:readonly ("day"|"evening")[]}[];
}>;
const shape=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const dbName=/^\/campushub_local_governance_([a-f0-9]{16})_auth_test$/;
export function localGovernanceConfigured(env:Readonly<Record<string,string|undefined>>=process.env){
 if(env.NODE_ENV!=="development")return false;
 try{return env.CAMPUSHUB_LOCAL_GOVERNANCE==="1"||dbName.test(new URL(env.DATABASE_URL??"").pathname)}catch{return env.CAMPUSHUB_LOCAL_GOVERNANCE==="1"}
}
/** DEV-07 exact fictional owner-controlled disposable mode; not actual authority. */
export function localGovernanceFixture(env:Readonly<Record<string,string|undefined>>=process.env){
 if(env.NODE_ENV!=="development"||env.CAMPUSHUB_LOCAL_GOVERNANCE!=="1"||env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||
   Object.entries(env).some(([k,v])=>k.startsWith("CAMPUSHUB_LOCAL_")&&k!=="CAMPUSHUB_LOCAL_GOVERNANCE"&&v==="1")||!env.DATABASE_URL||env.DATABASE_URL!==env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||env.DATABASE_URL!==env.DATABASE_MIGRATION_URL||
   !env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL)||!/^[a-f0-9]{64}$/.test(env.CAMPUSHUB_LOCAL_GOVERNANCE_AUDIT_KEY??""))return null;
 try{
  const db=new URL(env.DATABASE_URL),origin=new URL(env.CAMPUSHUB_AUTH_URL),run=dbName.exec(db.pathname)?.[1];
  if(!run||db.protocol!=="postgresql:"||db.hostname!=="127.0.0.1"||Number(db.port)<1024||["5432","55435",origin.port].includes(db.port)||db.username!=="campushub_local_governance_"+run||!/^[a-f0-9]{64}$/.test(db.password)||db.search||db.hash)return null;
  const raw:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_GOVERNANCE_PLAN??"null");if(!Array.isArray(raw)||raw.length!==2)return null;
  const ids=["tenantId","adminSubjectId","adminMembershipId","alternateSubjectId","alternateMembershipId","delegateSubjectId","delegateMembershipId","applicantSubjectId","initialTermId","nextTermId"] as const;
  const plans:GovernancePlan[]=[];
  for(const p of raw){
   if(!shape(p,[...ids,"tenantSlug","admissionYears","schedules"])||!ids.every(k=>isUuid(p[k]))||typeof p.tenantSlug!=="string"||!["governance-alpha-"+run,"governance-beta-"+run].includes(p.tenantSlug)||!Array.isArray(p.admissionYears)||!p.admissionYears.length||p.admissionYears.length>10||!p.admissionYears.every(y=>Number.isInteger(y)&&y>=2000&&y<=2099)||new Set(p.admissionYears).size!==p.admissionYears.length||!Array.isArray(p.schedules)||!p.schedules.length||p.schedules.length>12)return null;
   for(const s of p.schedules)if(!shape(s,["programmeId","values"])||!isUuid(s.programmeId)||!Array.isArray(s.values)||!s.values.length||s.values.length>2||!s.values.every(v=>v==="day"||v==="evening")||new Set(s.values).size!==s.values.length)return null;
   if(new Set(p.schedules.map(s=>s.programmeId)).size!==p.schedules.length)return null;plans.push(p as unknown as GovernancePlan);
  }
  const all=plans.flatMap(p=>[...ids.map(k=>p[k]),...p.schedules.map(s=>s.programmeId)]);
  if(new Set(all).size!==all.length||new Set(plans.map(p=>p.tenantSlug)).size!==2)return null;
  return {origin:origin.origin,database:db.pathname.slice(1),role:db.username,plans,auditKey:env.CAMPUSHUB_LOCAL_GOVERNANCE_AUDIT_KEY!};
 }catch{return null}
}
