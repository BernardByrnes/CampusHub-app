import "server-only";
import {isUuid} from "@/domain/identifiers/uuid";

export type LocalEventAttributionPlan=Readonly<{tenantSlug:string;tenantId:string;publisherId:string;publisherMembershipId:string;campusId:string;eventId:string;organiserId:string}>;
function validPlan(value:unknown):value is LocalEventAttributionPlan {
  if(!value||typeof value!=="object"||Array.isArray(value))return false;
  const p=value as Record<string,unknown>;
  return Object.keys(p).length===7&&typeof p.tenantSlug==="string"&&isUuid(p.tenantId)&&isUuid(p.publisherId)&&isUuid(p.publisherMembershipId)&&isUuid(p.campusId)&&isUuid(p.eventId)&&isUuid(p.organiserId);
}
/** Exact two fictional event and existing attribution labels; no organiser management. */
export function localEventAttributionFixture(env:Readonly<Record<string,string|undefined>>=process.env) {
  if(env.NODE_ENV!=="development"||env.CAMPUSHUB_LOCAL_EVENT_ATTRIBUTION!=="1"||
     env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||
     Object.entries(env).some(([key,value])=>key.startsWith("CAMPUSHUB_LOCAL_")&&key!=="CAMPUSHUB_LOCAL_EVENT_ATTRIBUTION"&&value==="1")||
     !env.DATABASE_URL||env.DATABASE_URL!==env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||env.DATABASE_URL!==env.DATABASE_MIGRATION_URL||
     !env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL))return null;
  try{
    const db=new URL(env.DATABASE_URL),origin=new URL(env.CAMPUSHUB_AUTH_URL);
    const run=/^\/campushub_event_([a-f0-9]{16})_auth_test$/.exec(db.pathname)?.[1];
    if(!run||db.protocol!=="postgresql:"||db.hostname!=="127.0.0.1"||Number(db.port)<1024||
       ["5432","55435",origin.port].includes(db.port)||db.username!=="campushub_event_browser_"+run||
       !/^[a-f0-9]{64}$/.test(db.password)||db.search||db.hash)return null;
    const value:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_EVENT_ATTRIBUTION_PLAN??"null");
    if(!Array.isArray(value)||value.length!==2||!value.every(validPlan)||
       ["tenantId","publisherId","publisherMembershipId","campusId","eventId","organiserId"].some(key=>new Set(value.map(p=>p[key as keyof LocalEventAttributionPlan])).size!==2))return null;
    const plans=["alpha","beta"].map(tag=>value.find(p=>p.tenantSlug==="event-"+tag+"-"+run));
    return plans[0]&&plans[1]?{plans:[plans[0],plans[1]] as const}:null;
  }catch{return null}
}