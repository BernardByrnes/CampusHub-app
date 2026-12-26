import "server-only";
import { isUuid } from "@/domain/identifiers/uuid";
import {localEventCancelFixture} from "@/server/events/local-event-cancel-fixture";
import {localEventChangeFixture} from "@/server/events/local-event-change-fixture";
import {localEventChangeReliabilityFixture} from "@/server/events/local-event-change-reliability-fixture";

type Plan=Readonly<{tenantSlug:string;tenantId:string;studentId:string;membershipId:string}>;
function validPlan(value:unknown):value is Plan{
  if(!value||typeof value!=="object"||Array.isArray(value))return false;
  const p=value as Record<string,unknown>;
  return Object.keys(p).length===4&&typeof p.tenantSlug==="string"&&isUuid(p.tenantId)&&isUuid(p.studentId)&&isUuid(p.membershipId);
}

/** Only this exact owned two-university synthetic consumer fixture. No delivery authority. */
export function localNotificationsFixture(env:Readonly<Record<string,string|undefined>>=process.env){
  if(env.NODE_ENV!=="development"||env.CAMPUSHUB_LOCAL_NOTIFICATIONS!=="1"||
    env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||
    Object.entries(env).some(([key,value])=>key.startsWith("CAMPUSHUB_LOCAL_")&&key!=="CAMPUSHUB_LOCAL_NOTIFICATIONS"&&value==="1")||
    !env.DATABASE_URL||env.DATABASE_URL!==env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||env.DATABASE_URL!==env.DATABASE_MIGRATION_URL||
    !env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL))return null;
  try{
    const db=new URL(env.DATABASE_URL),origin=new URL(env.CAMPUSHUB_AUTH_URL);
    const run=/^\/campushub_notifications_([a-f0-9]{16})_auth_test$/.exec(db.pathname)?.[1];
    if(!run||db.protocol!=="postgresql:"||db.hostname!=="127.0.0.1"||Number(db.port)<1024||
      ["5432","55435",origin.port].includes(db.port)||db.username!=="campushub_notifications_browser_"+run||
      !/^[a-f0-9]{64}$/.test(db.password)||db.search||db.hash)return null;
    const value:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_NOTIFICATIONS_PLAN??"null");
    if(!Array.isArray(value)||value.length!==2||!value.every(validPlan)||
      new Set(value.map(p=>p.tenantId)).size!==2||new Set(value.map(p=>p.membershipId)).size!==2)return null;
    const plans=["alpha","beta"].map(tag=>value.find(p=>p.tenantSlug==="notifications-"+tag+"-"+run));
    return plans[0]&&plans[1]?{plans:[plans[0],plans[1]] as const}:null;
  }catch{return null}
}

/** The Phase B candidate only reuses the existing read-state centre; Phase A remains separate. */
export function localNotificationCentrePlans():readonly Plan[]|null{
 const existing=localNotificationsFixture();if(existing)return existing.plans;
 const delivery=localEventCancelFixture()??localEventChangeFixture()??localEventChangeReliabilityFixture();if(!delivery)return null;
 return delivery.plans.flatMap(plan=>plan.students.map(student=>({tenantSlug:plan.tenantSlug,tenantId:plan.tenantId,
  studentId:student.studentId,membershipId:student.membershipId})));
}
