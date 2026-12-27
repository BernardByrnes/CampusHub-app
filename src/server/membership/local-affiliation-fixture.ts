import "server-only";
import {isUuid} from "@/domain/identifiers/uuid";
type LocalAffiliationPlan=Readonly<{tenantId:string;tenantSlug:string;subjectId:string;membershipId:string}>;
const exact=(x:unknown,keys:readonly string[]):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
/** A selected exact disposal DB must fail closed even if the fixture is disabled or malformed. */
export function localAffiliationConfigured(env:Readonly<Record<string,string|undefined>>=process.env){
 try{return /^\/campushub_local_affiliation_expiry_[a-f0-9]{16}_auth_test$/.test(new URL(env.DATABASE_URL??"").pathname)}catch{return false}
}
export function localAffiliationFixture(env:Readonly<Record<string,string|undefined>>=process.env){
 if(env.NODE_ENV!=="development"||env.CAMPUSHUB_LOCAL_AFFILIATION_EXPIRY!=="1"||env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||Object.entries(env).some(([k,v])=>k.startsWith("CAMPUSHUB_LOCAL_")&&k!=="CAMPUSHUB_LOCAL_AFFILIATION_EXPIRY"&&v==="1")||!env.DATABASE_URL||env.DATABASE_URL!==env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||env.DATABASE_URL!==env.DATABASE_MIGRATION_URL||!env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL))return null;
 try{
  const db=new URL(env.DATABASE_URL),origin=new URL(env.CAMPUSHUB_AUTH_URL),match=/^\/campushub_local_affiliation_expiry_([a-f0-9]{16})_auth_test$/.exec(db.pathname);
  if(!match||db.protocol!=="postgresql:"||db.hostname!=="127.0.0.1"||Number(db.port)<1024||["5432","55435",origin.port].includes(db.port)||db.username!=="campushub_local_affiliation_expiry_"+match[1]||!/^[a-f0-9]{64}$/.test(db.password)||db.search||db.hash)return null;
  const value:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_AFFILIATION_EXPIRY_PLAN??"null");
  if(!Array.isArray(value)||value.length!==4)return null;
  const plans:LocalAffiliationPlan[]=[];
  for(const p of value){
   if(!exact(p,["tenantId","tenantSlug","subjectId","membershipId"])||!isUuid(p.tenantId)||typeof p.tenantSlug!=="string"||!["affiliation-alpha-"+match[1],"affiliation-beta-"+match[1]].includes(p.tenantSlug)||!isUuid(p.subjectId)||!isUuid(p.membershipId)||p.subjectId===p.membershipId)return null;
   plans.push(p as LocalAffiliationPlan);
  }
  const ids=new Set(plans.map(p=>p.tenantId)),slugs=new Set(plans.map(p=>p.tenantSlug)),subjects=new Set(plans.map(p=>p.subjectId)),members=new Set(plans.map(p=>p.membershipId));
  if(ids.size!==2||slugs.size!==2||subjects.size!==2||members.size!==4||new Set([...ids,...subjects,...members]).size!==8)return null;
  if([...ids].some(id=>{const group=plans.filter(p=>p.tenantId===id);return group.length!==2||new Set(group.map(p=>p.tenantSlug)).size!==1||new Set(group.map(p=>p.subjectId)).size!==2})||[...slugs].some(slug=>new Set(plans.filter(p=>p.tenantSlug===slug).map(p=>p.tenantId)).size!==1))return null;
  return {origin:origin.origin,plans};
 }catch{return null}
}
export async function localAffiliationActor(headers:Headers,tenantSlug?:string){
 try{
  const f=localAffiliationFixture();if(!f||headers.get("host")!==new URL(f.origin).host)return null;
  const {getAuth}=await import("@/server/auth/auth"),auth=getAuth();if(!auth)return null;
  const current=await auth.api.getSession({headers,query:{disableCookieCache:true}});
  if(!current||!current.user.email.endsWith("@example.invalid")||!current.user.emailVerified||current.session.userId!==current.user.id||typeof current.session.id!=="string"||!current.session.id)return null;
  const plans=f.plans.filter(p=>p.subjectId===current.user.id&&(tenantSlug===undefined||p.tenantSlug===tenantSlug));if(!plans.length)return null;
  return {subjectId:current.user.id,sessionId:current.session.id,plans};
 }catch{return null}
}
