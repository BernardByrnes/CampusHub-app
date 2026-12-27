import "server-only";
import {isUuid} from "@/domain/identifiers/uuid";
export type LocalAffiliationPlan=Readonly<{tenantId:string;tenantSlug:string;subjectId:string;membershipId:string}>;
export type LocalAffiliationReviewPlan=Readonly<{tenantId:string;tenantSlug:string;studentId:string;membershipId:string;reviewerSubjectId:string;reviewerMembershipId:string}>;
const exact=(x:unknown,keys:readonly string[]):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const DATABASE=/^\/campushub_local_affiliation_(expiry|review)_([a-f0-9]{16})_auth_test$/;
/** The selected exact disposal database fails closed even when its fixture mode is disabled or malformed. */
export function localAffiliationConfigured(env:Readonly<Record<string,string|undefined>>=process.env){
 try{return DATABASE.test(new URL(env.DATABASE_URL??"").pathname)}catch{return false}
}
export function localAffiliationFixture(env:Readonly<Record<string,string|undefined>>=process.env){
 if(env.NODE_ENV!=="development"||env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||!env.DATABASE_URL||env.DATABASE_URL!==env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||env.DATABASE_URL!==env.DATABASE_MIGRATION_URL||!env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL))return null;
 try{
  const db=new URL(env.DATABASE_URL),origin=new URL(env.CAMPUSHUB_AUTH_URL),match=DATABASE.exec(db.pathname);
  if(!match)return null;
  const integrated=match[1]==="review",flag=integrated?"CAMPUSHUB_LOCAL_AFFILIATION_REVIEW":"CAMPUSHUB_LOCAL_AFFILIATION_EXPIRY";
  if(env[flag]!=="1"||Object.entries(env).some(([k,v])=>k.startsWith("CAMPUSHUB_LOCAL_")&&k!==flag&&v==="1")||db.protocol!=="postgresql:"||db.hostname!=="127.0.0.1"||Number(db.port)<1024||["5432","55435",origin.port].includes(db.port)||db.username!=="campushub_local_affiliation_"+match[1]+"_"+match[2]||!/^[a-f0-9]{64}$/.test(db.password)||db.search||db.hash)return null;
  const value:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_AFFILIATION_EXPIRY_PLAN??"null");
  if(!Array.isArray(value)||value.length!==4)return null;
  const plans:LocalAffiliationPlan[]=[];
  for(const p of value){
   if(!exact(p,["tenantId","tenantSlug","subjectId","membershipId"])||!isUuid(p.tenantId)||typeof p.tenantSlug!=="string"||!["affiliation-alpha-"+match[2],"affiliation-beta-"+match[2]].includes(p.tenantSlug)||!isUuid(p.subjectId)||!isUuid(p.membershipId)||p.subjectId===p.membershipId)return null;
   plans.push(p as LocalAffiliationPlan);
  }
  const ids=new Set(plans.map(p=>p.tenantId)),slugs=new Set(plans.map(p=>p.tenantSlug)),subjects=new Set(plans.map(p=>p.subjectId)),members=new Set(plans.map(p=>p.membershipId));
  if(ids.size!==2||slugs.size!==2||subjects.size!==2||members.size!==4||new Set([...ids,...subjects,...members]).size!==8)return null;
  if([...ids].some(id=>{const group=plans.filter(p=>p.tenantId===id);return group.length!==2||new Set(group.map(p=>p.tenantSlug)).size!==1||new Set(group.map(p=>p.subjectId)).size!==2})||[...slugs].some(slug=>new Set(plans.filter(p=>p.tenantSlug===slug).map(p=>p.tenantId)).size!==1))return null;
  const reviewPlans:LocalAffiliationReviewPlan[]=[];
  if(integrated){
   const review:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_AFFILIATION_REVIEW_PLAN??"null");
   if(!Array.isArray(review)||review.length!==2)return null;
   for(const p of review){
    if(!exact(p,["tenantId","tenantSlug","studentId","membershipId","reviewerSubjectId","reviewerMembershipId"])||!isUuid(p.tenantId)||typeof p.tenantSlug!=="string"||!isUuid(p.studentId)||!isUuid(p.membershipId)||!isUuid(p.reviewerSubjectId)||!isUuid(p.reviewerMembershipId)||!plans.some(v=>v.tenantId===p.tenantId&&v.tenantSlug===p.tenantSlug&&v.subjectId===p.studentId&&v.membershipId===p.membershipId))return null;
    reviewPlans.push(p as LocalAffiliationReviewPlan);
   }
   if(new Set(reviewPlans.map(p=>p.tenantId)).size!==2||new Set(reviewPlans.map(p=>p.studentId)).size!==2||new Set([...ids,...subjects,...members,...reviewPlans.flatMap(p=>[p.reviewerSubjectId,p.reviewerMembershipId])]).size!==12)return null;
  }else if(env.CAMPUSHUB_LOCAL_AFFILIATION_REVIEW_PLAN!==undefined)return null;
  return {origin:origin.origin,plans,integrated,reviewPlans};
 }catch{return null}
}
async function ownSession(headers:Headers,origin:string){
 if(headers.get("host")!==new URL(origin).host)return null;
 const {getAuth}=await import("@/server/auth/auth"),auth=getAuth();if(!auth)return null;
 const current=await auth.api.getSession({headers,query:{disableCookieCache:true}});
 if(!current||!current.user.email.endsWith("@example.invalid")||!current.user.emailVerified||current.session.userId!==current.user.id||typeof current.session.id!=="string"||!current.session.id)return null;
 return {subjectId:current.user.id,sessionId:current.session.id};
}
export async function localAffiliationActor(headers:Headers,tenantSlug?:string){
 try{
  const f=localAffiliationFixture();if(!f)return null;const current=await ownSession(headers,f.origin);if(!current)return null;
  const plans=f.plans.filter(p=>p.subjectId===current.subjectId&&(tenantSlug===undefined||p.tenantSlug===tenantSlug));if(!plans.length)return null;
  return {...current,plans};
 }catch{return null}
}
export async function localAffiliationReviewActor(headers:Headers,tenantSlug?:string){
 try{
  const f=localAffiliationFixture();if(!f?.integrated)return null;const current=await ownSession(headers,f.origin);if(!current)return null;
  const matches=f.reviewPlans.filter(p=>(p.studentId===current.subjectId||p.reviewerSubjectId===current.subjectId)&&(tenantSlug===undefined||p.tenantSlug===tenantSlug));if(matches.length!==1)return null;
  const plan=matches[0];return {...current,plan,kind:plan.studentId===current.subjectId?"student" as const:"reviewer" as const,integrated:true as const};
 }catch{return null}
}
