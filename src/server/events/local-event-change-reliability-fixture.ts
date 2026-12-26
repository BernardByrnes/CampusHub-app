import "server-only";
import {isUuid} from "@/domain/identifiers/uuid";
import type {LocalEventChangePlan,LocalChangeStudent} from "./local-event-change-fixture";
function student(value:unknown):value is LocalChangeStudent{
 if(!value||typeof value!=="object"||Array.isArray(value))return false;
 const p=value as Record<string,unknown>;
 return Object.keys(p).length===3&&isUuid(p.studentId)&&isUuid(p.membershipId)&&["going_on","interested_on","going_off","withdrawn_on"].includes(String(p.slot));
}
function plan(value:unknown):value is LocalEventChangePlan{
 if(!value||typeof value!=="object"||Array.isArray(value))return false;
 const p=value as Record<string,unknown>;
 return Object.keys(p).length===7&&typeof p.tenantSlug==="string"&&isUuid(p.tenantId)&&isUuid(p.publisherId)&&
 isUuid(p.publisherMembershipId)&&isUuid(p.campusId)&&isUuid(p.eventId)&&Array.isArray(p.students)&&p.students.length===4&&
 p.students.every(student)&&new Set(p.students.map(s=>s.slot)).size===4;
}
/** Distinct exact owned reliability exercise only; accepted v1 remains separate. */
export function localEventChangeReliabilityFixture(env:Readonly<Record<string,string|undefined>>=process.env,mode:"application"|"owned_operator"="application"){
 if((mode==="application"?env.NODE_ENV!=="development":env.NODE_ENV!=="test"||env.CAMPUSHUB_EVENT_RELIABILITY_QA_OPERATOR!=="1")||
 env.CAMPUSHUB_LOCAL_EVENT_CHANGE_RELIABILITY!=="1"||env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||
 Object.entries(env).some(([key,value])=>key.startsWith("CAMPUSHUB_LOCAL_")&&key!=="CAMPUSHUB_LOCAL_EVENT_CHANGE_RELIABILITY"&&value==="1")||
 !env.DATABASE_URL||env.DATABASE_URL!==env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||env.DATABASE_URL!==env.DATABASE_MIGRATION_URL||
 !env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL))return null;
 try{
  const url=new URL(env.DATABASE_URL),origin=new URL(env.CAMPUSHUB_AUTH_URL);
  const run=/^\/campushub_event_([a-f0-9]{16})_auth_test$/.exec(url.pathname)?.[1];
  if(!run||url.protocol!=="postgresql:"||url.hostname!=="127.0.0.1"||Number(url.port)<1024||
   ["5432","55435",origin.port].includes(url.port)||url.username!=="campushub_event_"+(mode==="application"?"browser_":"effect_")+run||
   !/^[a-f0-9]{64}$/.test(url.password)||url.search||url.hash)return null;
  const value:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_EVENT_CHANGE_RELIABILITY_PLAN??"null");
  if(!Array.isArray(value)||value.length!==2||!value.every(plan))return null;
  const plans=["alpha","beta"].map(tag=>value.find(p=>p.tenantSlug==="reliability-"+tag+"-"+run));
  if(!plans[0]||!plans[1])return null;
  const ids=value.flatMap(p=>[p.tenantId,p.publisherId,p.publisherMembershipId,p.campusId,p.eventId,...p.students.flatMap(s=>[s.studentId,s.membershipId])]);
  return new Set(ids).size===ids.length?{run,origin:origin.origin,plans:[plans[0],plans[1]] as const}:null;
 }catch{return null;}
}
