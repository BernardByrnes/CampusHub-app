import "server-only";
import { isUuid } from "@/domain/identifiers/uuid";
type Plan=Readonly<{tenantSlug:string;tenantId:string;publisherId:string;publisherMembershipId:string;fixtureId:string}>;
function isPlan(value:unknown):value is Plan {
  if(!value||typeof value!=="object"||Array.isArray(value))return false;
  const p=value as Record<string,unknown>;
  return Object.keys(p).length===5&&typeof p.tenantSlug==="string"&&isUuid(p.tenantId)&&isUuid(p.publisherId)&&
    isUuid(p.publisherMembershipId)&&isUuid(p.fixtureId);
}
/** A complementary exact disposable fixture boundary, never an authorization grant. */
export function localSportsLifecycleFixture(env:Readonly<Record<string,string|undefined>>=process.env) {
  if(env.NODE_ENV!=="development"||env.CAMPUSHUB_LOCAL_SPORTS_LIFECYCLE!=="1"||
     env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||
     ["CAMPUSHUB_LOCAL_SAVE","CAMPUSHUB_LOCAL_SPONSOR","CAMPUSHUB_LOCAL_MFA","CAMPUSHUB_LOCAL_L1_JOIN","CAMPUSHUB_LOCAL_PUBLICATION"].some(key=>env[key]==="1")||
     !env.DATABASE_URL||env.DATABASE_URL!==env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||
     env.DATABASE_URL!==env.DATABASE_MIGRATION_URL||
     !env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL))return null;
  try{
    const database=new URL(env.DATABASE_URL),origin=new URL(env.CAMPUSHUB_AUTH_URL);
    const run=/^\/campushub_sports_([a-f0-9]{16})_auth_test$/.exec(database.pathname)?.[1];
    if(!run||database.protocol!=="postgresql:"||database.hostname!=="127.0.0.1"||
       Number(database.port)<1024||["5432","55435",origin.port].includes(database.port)||
       database.username!=="campushub_sports_browser_"+run||!/^[a-f0-9]{64}$/.test(database.password)||database.search||database.hash)return null;
    const value:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_SPORTS_LIFECYCLE_PLAN??"null");
    if(!Array.isArray(value)||value.length!==2||!value.every(isPlan)||
       ["tenantId","publisherId","publisherMembershipId","fixtureId"].some(key=>new Set(value.map(plan=>plan[key as keyof Plan])).size!==2))return null;
    const plans=["alpha","beta"].map(tag=>value.find(plan=>plan.tenantSlug==="sports-"+tag+"-"+run));
    if(!plans[0]||!plans[1])return null;
    return {plans:[plans[0],plans[1]] as const};
  }catch{return null}
}
