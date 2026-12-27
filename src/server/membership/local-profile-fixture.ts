import "server-only";
import { isUuid } from "@/domain/identifiers/uuid";

type Plan=Readonly<{tenantSlug:string;tenantId:string;studentId:string;membershipId:string}>;
type ReviewPlan=Plan&Readonly<{reviewerSubjectId:string;reviewerMembershipId:string}>;
function validPlan(value:unknown):value is Plan{
 if(!value||typeof value!=="object"||Array.isArray(value))return false;
 const p=value as Record<string,unknown>;
 return Object.keys(p).length===4&&typeof p.tenantSlug==="string"&&isUuid(p.tenantId)&&isUuid(p.studentId)&&isUuid(p.membershipId);
}
/** An exact owned disposable profile fixture only. The old reader remains read-only; the local correction mode is explicit and distinct. */
export function localProfileFixture(env:Readonly<Record<string,string|undefined>>=process.env){
 const correction=env.CAMPUSHUB_LOCAL_PROFILE_CORRECTION==="1",review=env.CAMPUSHUB_LOCAL_PROFILE_REVIEW==="1";
 if(env.NODE_ENV!=="development"||env.CAMPUSHUB_LOCAL_PROFILE!=="1"||(correction&&review)||
   env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||
   Object.entries(env).some(([key,value])=>key.startsWith("CAMPUSHUB_LOCAL_")&&key!=="CAMPUSHUB_LOCAL_PROFILE"&&key!=="CAMPUSHUB_LOCAL_PROFILE_CORRECTION"&&key!=="CAMPUSHUB_LOCAL_PROFILE_REVIEW"&&value==="1")||
   !env.DATABASE_URL||env.DATABASE_URL!==env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||env.DATABASE_URL!==env.DATABASE_MIGRATION_URL||
   !env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL))return null;
 try{
  const db=new URL(env.DATABASE_URL),origin=new URL(env.CAMPUSHUB_AUTH_URL);
  const run=(review?/^\/campushub_profile_review_([a-f0-9]{16})_auth_test$/:correction?/^\/campushub_profile_correction_([a-f0-9]{16})_auth_test$/:/^\/campushub_profile_([a-f0-9]{16})_auth_test$/).exec(db.pathname)?.[1];
  if(!run||db.protocol!=="postgresql:"||db.hostname!=="127.0.0.1"||Number(db.port)<1024||
    ["5432","55435",origin.port].includes(db.port)||db.username!==(review?"campushub_profile_review_":correction?"campushub_profile_correction_":"campushub_profile_browser_")+run||
    !/^[a-f0-9]{64}$/.test(db.password)||db.search||db.hash)return null;
  const value:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_PROFILE_PLAN??"null");
  if(!Array.isArray(value)||value.length!==2||!value.every(validPlan)||
    new Set(value.map(p=>p.tenantId)).size!==2||new Set(value.map(p=>p.membershipId)).size!==2)return null;
  const plans=["alpha","beta"].map(tag=>value.find(p=>p.tenantSlug==="profile-"+tag+"-"+run));
  if(!plans[0]||!plans[1])return null;
  const reviewPlans:ReviewPlan[]=[];
  if(review){
   const raw:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_PROFILE_REVIEW_PLAN??"null");
   if(!Array.isArray(raw)||raw.length!==2)return null;
   for(const p of [plans[0],plans[1]]){
    const r=raw.find(x=>x&&typeof x==="object"&&x.tenantId===p.tenantId);
    if(!r||Object.keys(r).length!==3||!isUuid(r.reviewerSubjectId)||!isUuid(r.reviewerMembershipId)||r.reviewerSubjectId===p.studentId||r.reviewerMembershipId===p.membershipId)return null;
    reviewPlans.push({...p,reviewerSubjectId:r.reviewerSubjectId,reviewerMembershipId:r.reviewerMembershipId});
   }
   const ids=reviewPlans.flatMap(p=>[p.studentId,p.reviewerSubjectId,p.membershipId,p.reviewerMembershipId]);
   if(new Set(ids).size!==8)return null;
  }
  return {plans:[plans[0],plans[1]] as const,correctionEnabled:correction,reviewEnabled:review,reviewPlans};
 }catch{return null}
}
