import "server-only";
import {isUuid} from "@/domain/identifiers/uuid";
export type LocalCancellationStudent=Readonly<{studentId:string;membershipId:string;slot:"going"|"interested"|"withdrawn"}>;
export type LocalEventCancellationPlan=Readonly<{tenantSlug:string;tenantId:string;publisherId:string;publisherMembershipId:string;campusId:string;eventId:string;students:readonly LocalCancellationStudent[]}>;
function validStudent(value:unknown):value is LocalCancellationStudent{
 if(!value||typeof value!=="object"||Array.isArray(value))return false;
 const p=value as Record<string,unknown>;
 return Object.keys(p).length===3&&isUuid(p.studentId)&&isUuid(p.membershipId)&&["going","interested","withdrawn"].includes(String(p.slot));
}
function validPlan(value:unknown):value is LocalEventCancellationPlan{
 if(!value||typeof value!=="object"||Array.isArray(value))return false;
 const p=value as Record<string,unknown>;
 return Object.keys(p).length===7&&typeof p.tenantSlug==="string"&&isUuid(p.tenantId)&&isUuid(p.publisherId)&&
 isUuid(p.publisherMembershipId)&&isUuid(p.campusId)&&isUuid(p.eventId)&&Array.isArray(p.students)&&p.students.length===3&&
 p.students.every(validStudent)&&new Set(p.students.map(s=>s.slot)).size===3;
}
/** One owned fictional local candidate, not a grant or production setting. */
export function localEventCancelFixture(env:Readonly<Record<string,string|undefined>>=process.env,mode:"application"|"owned_operator"="application"){
 if((mode==="application"?env.NODE_ENV!=="development":env.NODE_ENV!=="test"||env.CAMPUSHUB_EVENT_CANCEL_QA_OPERATOR!=="1")||env.CAMPUSHUB_LOCAL_EVENT_CANCELLATION!=="1"||
 env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||
 Object.entries(env).some(([key,value])=>key.startsWith("CAMPUSHUB_LOCAL_")&&key!=="CAMPUSHUB_LOCAL_EVENT_CANCELLATION"&&value==="1")||
 !env.DATABASE_URL||env.DATABASE_URL!==env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||env.DATABASE_URL!==env.DATABASE_MIGRATION_URL||
 !env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL))return null;
 try{
  const db=new URL(env.DATABASE_URL),origin=new URL(env.CAMPUSHUB_AUTH_URL);
  const run=/^\/campushub_event_([a-f0-9]{16})_auth_test$/.exec(db.pathname)?.[1];
  if(!run||db.protocol!=="postgresql:"||db.hostname!=="127.0.0.1"||Number(db.port)<1024||
   ["5432","55435",origin.port].includes(db.port)||db.username!=="campushub_event_"+(mode==="application"?"browser_":"effect_")+run||
   !/^[a-f0-9]{64}$/.test(db.password)||db.search||db.hash)return null;
  const value:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_EVENT_CANCELLATION_PLAN??"null");
  if(!Array.isArray(value)||value.length!==2||!value.every(validPlan))return null;
  const plans=["alpha","beta"].map(tag=>value.find(p=>p.tenantSlug==="event-"+tag+"-"+run));
  if(!plans[0]||!plans[1])return null;
  const ids=value.flatMap(p=>[p.tenantId,p.publisherId,p.publisherMembershipId,p.campusId,p.eventId,...p.students.flatMap(s=>[s.studentId,s.membershipId])]);
  if(new Set(ids).size!==ids.length)return null;
  return {run,origin:origin.origin,plans:[plans[0],plans[1]] as const};
 }catch{return null;}
}
