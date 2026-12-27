import "server-only";
import {isUuid} from "@/domain/identifiers/uuid";
type Kind="publisher"|"admin"|"student";
type Plan=Readonly<{tenantId:string;tenantSlug:string;subjectId:string;membershipId:string;kind:Kind}>;
const exact=(x:unknown,keys:string[]):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export function localPollFixture(env:Readonly<Record<string,string|undefined>>=process.env){
 if(env.NODE_ENV!=="development"||env.CAMPUSHUB_LOCAL_POLL!=="1"||env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||!env.DATABASE_URL||env.DATABASE_URL!==env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||env.DATABASE_URL!==env.DATABASE_MIGRATION_URL||!env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL)||!env.CAMPUSHUB_LOCAL_POLL_RECEIPT_KEY||!/^[a-f0-9]{64}$/.test(env.CAMPUSHUB_LOCAL_POLL_RECEIPT_KEY)||env.CAMPUSHUB_LOCAL_POLL_FLOOR!=="2"||Object.entries(env).some(([k,v])=>k.startsWith("CAMPUSHUB_LOCAL_")&&k!=="CAMPUSHUB_LOCAL_POLL"&&v==="1"))return null;
 try{
  const db=new URL(env.DATABASE_URL),origin=new URL(env.CAMPUSHUB_AUTH_URL),run=/^\/campushub_local_poll_([a-f0-9]{16})_auth_test$/.exec(db.pathname)?.[1];
  if(!run||db.protocol!=="postgresql:"||db.hostname!=="127.0.0.1"||Number(db.port)<1024||["5432","55435",origin.port].includes(db.port)||db.username!=="campushub_local_poll_"+run||!/^[a-f0-9]{64}$/.test(db.password)||db.search||db.hash)return null;
  const raw:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_POLL_PLAN??"null");
  if(!Array.isArray(raw)||raw.length!==12)return null;
  const plans:Plan[]=[];
  for(const p of raw){if(!exact(p,["tenantId","tenantSlug","subjectId","membershipId","kind"])||!isUuid(p.tenantId)||!isUuid(p.subjectId)||!isUuid(p.membershipId)||!["poll-alpha-"+run,"poll-beta-"+run].includes(String(p.tenantSlug))||!["publisher","admin","student"].includes(String(p.kind)))return null;plans.push(p as Plan)}
  const ids=new Set(plans.map(p=>p.tenantId)),slugs=new Set(plans.map(p=>p.tenantSlug));
  if(ids.size!==2||slugs.size!==2||new Set([...ids,...plans.flatMap(p=>[p.subjectId,p.membershipId])]).size!==26||[...ids].some(id=>{const group=plans.filter(p=>p.tenantId===id);return group.length!==6||new Set(group.map(p=>p.tenantSlug)).size!==1||group.filter(p=>p.kind==="publisher").length!==1||group.filter(p=>p.kind==="admin").length!==1||group.filter(p=>p.kind==="student").length!==4})||[...slugs].some(slug=>new Set(plans.filter(p=>p.tenantSlug===slug).map(p=>p.tenantId)).size!==1))return null;
  return {origin:origin.origin,database:db.pathname.slice(1),role:db.username,plans,receiptKey:env.CAMPUSHUB_LOCAL_POLL_RECEIPT_KEY,floor:2};
 }catch{return null}
}
export async function localPollActor(headers:Headers,tenant?:string){
 try{
  const f=localPollFixture();if(!f||headers.get("host")!==new URL(f.origin).host)return null;
  const {getAuth}=await import("@/server/auth/auth"),auth=getAuth();if(!auth)return null;
  const s=await auth.api.getSession({headers,query:{disableCookieCache:true}});
  if(!s||!s.user.email.endsWith("@example.invalid")||!s.user.emailVerified||s.session.userId!==s.user.id||typeof s.session.id!=="string"||!s.session.id)return null;
  const {resolveStudentHomeContext}=await import("@/server/context/student-home-context");
  const a=await resolveStudentHomeContext({mode:"current",expectedTenantSlug:tenant});
  if(a.status!=="READY")return null;
  const c=a.request.context;
  const plan=f.plans.find(p=>p.tenantId===c.tenantId&&p.tenantSlug===a.tenantSlug&&p.subjectId===s.user.id&&p.subjectId===c.identitySubjectId&&p.membershipId===c.membershipId);
  if(!plan||c.assuranceLevel!==(plan.kind==="admin"?"L2":"L1"))return null;
  return {plan,sessionId:s.session.id,label:a.request.tenantDisplayName,receiptKey:f.receiptKey,floor:f.floor,database:f.database,role:f.role};
 }catch{return null}
}