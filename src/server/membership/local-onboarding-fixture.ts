import "server-only";
import {isUuid} from "@/domain/identifiers/uuid";

export type LocalOnboardingPlan=Readonly<{
 tenantId:string;tenantSlug:string;applicantSubjectId:string;reviewerSubjectId:string;reviewerMembershipId:string;
 admissionYears:readonly number[];schedules:readonly {programmeId:string;values:readonly ("day"|"evening")[]}[];
}>;
const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const database=/^\/campushub_local_onboarding_([a-f0-9]{16})_auth_test$/;
/** Only the separately named combined fictional DEV-04/06 scope. Invalid config
 * never returns the ordinary auth/registration or membership fixture path. */
export function localOnboardingConfigured(env:Readonly<Record<string,string|undefined>>=process.env){
 if(env.NODE_ENV!=="development")return false;
 try{return env.CAMPUSHUB_LOCAL_ONBOARDING==="1"||database.test(new URL(env.DATABASE_URL??"").pathname)}catch{return env.CAMPUSHUB_LOCAL_ONBOARDING==="1"}
}
export function localOnboardingFixture(env:Readonly<Record<string,string|undefined>>=process.env){
 if(env.NODE_ENV!=="development"||env.CAMPUSHUB_LOCAL_ONBOARDING!=="1"||env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||
 Object.entries(env).some(([k,v])=>k.startsWith("CAMPUSHUB_LOCAL_")&&k!=="CAMPUSHUB_LOCAL_ONBOARDING"&&v==="1")||!env.DATABASE_URL||env.DATABASE_URL!==env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||env.DATABASE_URL!==env.DATABASE_MIGRATION_URL||!env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL))return null;
 try{
  const db=new URL(env.DATABASE_URL),origin=new URL(env.CAMPUSHUB_AUTH_URL),run=database.exec(db.pathname)?.[1];
  if(!run||db.protocol!=="postgresql:"||db.hostname!=="127.0.0.1"||Number(db.port)<1024||["5432","55435",origin.port].includes(db.port)||db.username!=="campushub_local_onboarding_"+run||!/^[a-f0-9]{64}$/.test(db.password)||db.search||db.hash)return null;
  const raw:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_ONBOARDING_PLAN??"null");if(!Array.isArray(raw)||raw.length!==2)return null;
  const plans:LocalOnboardingPlan[]=[];
  for(const p of raw){
   if(!exact(p,["tenantId","tenantSlug","applicantSubjectId","reviewerSubjectId","reviewerMembershipId","admissionYears","schedules"])||!isUuid(p.tenantId)||typeof p.tenantSlug!=="string"||!["registration-alpha-"+run,"registration-beta-"+run].includes(p.tenantSlug)||!isUuid(p.applicantSubjectId)||!isUuid(p.reviewerSubjectId)||!isUuid(p.reviewerMembershipId)||!Array.isArray(p.admissionYears)||p.admissionYears.length<1||p.admissionYears.length>10||!p.admissionYears.every(y=>Number.isInteger(y)&&y>=2000&&y<=2099)||new Set(p.admissionYears).size!==p.admissionYears.length||!Array.isArray(p.schedules)||p.schedules.length<1||p.schedules.length>12)return null;
   for(const s of p.schedules)if(!exact(s,["programmeId","values"])||!isUuid(s.programmeId)||!Array.isArray(s.values)||s.values.length<1||s.values.length>2||!s.values.every(v=>v==="day"||v==="evening")||new Set(s.values).size!==s.values.length)return null;
   if(new Set(p.schedules.map(s=>s.programmeId)).size!==p.schedules.length)return null;
   plans.push(p as unknown as LocalOnboardingPlan);
  }
  const ids=plans.flatMap(p=>[p.tenantId,p.applicantSubjectId,p.reviewerSubjectId,p.reviewerMembershipId,...p.schedules.map(s=>s.programmeId)]);
  if(new Set(ids).size!==ids.length||new Set(plans.map(p=>p.tenantSlug)).size!==2)return null;
  return {origin:origin.origin,database:db.pathname.slice(1),role:db.username,plans};
 }catch{return null}
}
