import "server-only";
import {sql} from "drizzle-orm";
import {db} from "@/server/db/client";
import {getAuth,readCurrentMfaSession} from "@/server/auth/auth";
import {resolveStudentHomeContext} from "@/server/context/student-home-context";
import {createCampusHomeService} from "@/server/home/create-campus-home-service";
import {isUuid} from "@/domain/identifiers/uuid";
import {parseLocalModerationInput} from "@/domain/content/local-moderation";
import {localModerationFixture} from "./local-moderation-fixture";
async function exactDatabase(f:NonNullable<ReturnType<typeof localModerationFixture>>){const row=(await db.execute<{db:string;role:string;login:string}>(sql`SELECT current_database() db,current_user role,session_user login`)).rows;return row.length===1&&row[0].db===f.database&&row[0].role===f.role&&row[0].login===f.role}
type Status="pending"|"closed"|"held_content"|"held_independent";
type Case={caseId:string;kind:"notice"|"complaint";version:1;receivedAt:string;publicationTitle:string|null;publicationVersion:number|null;currentVersion:number|null;category:string;target:"primary"|"alternate"|null;status:Status;canHold:boolean;decisionReason:"no_action_needed"|"not_substantiated"|"content_requires_review"|null};
export type LocalModerationResult="received"|"resolved"|"existing"|"invalid"|"stale"|"unavailable";
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
function cases(value:unknown,admin:boolean):Case[]|null{
 if(!Array.isArray(value)||value.length>20)return null;
 const keys=["caseId","kind","version","receivedAt","publicationTitle","publicationVersion","currentVersion","category","target","status","canHold","decisionReason"];
 if(value.some(v=>!record(v)||Object.keys(v).length!==keys.length||!keys.every(k=>Object.hasOwn(v,k))||!isUuid(v.caseId)||v.version!==1||typeof v.receivedAt!=="string"||!Number.isFinite(Date.parse(v.receivedAt))||
 !["pending","closed","held_content","held_independent"].includes(String(v.status))||typeof v.canHold!=="boolean"||(!admin&&v.canHold!==false)||(!admin&&v.decisionReason!==null)||(admin&&(v.status==="closed"?!["no_action_needed","not_substantiated"].includes(String(v.decisionReason)):v.status==="held_content"?v.decisionReason!=="content_requires_review":v.decisionReason!==null))||(!admin&&(v.publicationTitle!==null||v.currentVersion!==null))||
 !(v.kind==="notice"&&v.target===null&&["incorrect_information","inappropriate_content","other"].includes(String(v.category))&&Number.isSafeInteger(v.publicationVersion)&&Number(v.publicationVersion)>0&&(!admin||typeof v.publicationTitle==="string"&&Number.isSafeInteger(v.currentVersion)&&Number(v.currentVersion)>0)||
 v.kind==="complaint"&&["primary","alternate"].includes(String(v.target))&&["unfair_treatment","conflict_of_interest","other"].includes(String(v.category))&&v.publicationTitle===null&&v.publicationVersion===null&&v.currentVersion===null&&v.canHold===false)))return null;
 return value as Case[];
}
async function actor(headers:Headers,tenant?:string){
 const f=localModerationFixture();if(!f||headers.get("host")!==new URL(f.origin).host||!await exactDatabase(f))return null;
 const auth=getAuth(),s=await auth?.api.getSession({headers,query:{disableCookieCache:true}});if(!s||s.session.userId!==s.user.id)return null;
 for(const p of f.plans){
  if(tenant!==undefined&&tenant!==p.tenantSlug)continue;
  for(const kind of ["student","primary","alternate"] as const){
   const expected=p[kind];if(expected.subjectId!==s.user.id)continue;
   if(kind!=="student"){const proof=await readCurrentMfaSession(headers);if(!proof||proof.identitySubjectId!==s.user.id||proof.sessionId!==s.session.id)return null;}
   else{const access=await resolveStudentHomeContext({mode:"current",expectedTenantSlug:p.tenantSlug});if(access.status!=="READY"||access.request.context.identitySubjectId!==s.user.id||access.request.context.membershipId!==expected.membershipId||access.request.context.tenantId!==p.tenantId)return null;}
   return {p,kind,subject:s.user.id,membership:expected.membershipId,session:s.session.id};
  }
 }
 return null;
}
type Actor=NonNullable<Awaited<ReturnType<typeof actor>>>;
async function view(a:Actor){
 const admin=a.kind!=="student";
 const result=await db.execute<{result:unknown}>(sql`SELECT public.local_moderation_view(${a.p.tenantId}::uuid,${a.subject},${a.membership}::uuid,${a.session},${admin}) result`);
 const rows=result.rows.length===1?cases(result.rows[0].result,admin):null;
 if(!rows||rows.some(c=>admin&&c.target===a.kind))return null;
 return rows;
}
export async function readLocalModerationView(headers:Headers,tenant?:string,kind?:"student"|"admin"){
 try{
 const a=await actor(headers,tenant);if(!a||kind==="student"&&a.kind!=="student"||kind==="admin"&&a.kind==="student")return null;
 const rows=await view(a);if(!rows)return null;
 return {tenant:a.p.tenantSlug,label:a.p.tenantSlug.startsWith("moderation-alpha-")?"Fictional University Alpha":"Fictional University Beta",kind:a.kind,rows};
 }catch{return null}
}
/** Same actual canonical notice reader and configured current student; return only own scoped receipt. */
export async function readLocalModerationNotice(headers:Headers,tenant:string,publicationId:string){
 try{
 const a=await actor(headers,tenant);if(!a||a.kind!=="student"||!isUuid(publicationId)||!a.p.noticeIds.includes(publicationId))return null;
 const r=await db.execute<{version:number;status:Status|null}>(sql`SELECT * FROM public.local_moderation_read_notice(${a.p.tenantId}::uuid,${a.subject},${a.membership}::uuid,${a.session},${publicationId}::uuid)`);
 const v=r.rows[0];return r.rows.length===1&&Number.isSafeInteger(v.version)&&v.version>0&&(v.status===null||["pending","closed","held_content"].includes(v.status))?v:null;
 }catch{return null}
}
export async function actLocalModeration(headers:Headers,raw:unknown):Promise<LocalModerationResult>{
 const input=parseLocalModerationInput(raw);if(!input)return "invalid";
 try{
 const a=await actor(headers,input.tenant);if(!a||input.kind==="decision"&&a.kind==="student"||input.kind!=="decision"&&a.kind!=="student")return "unavailable";
 if(input.kind==="notice"){
  if(!a.p.noticeIds.includes(input.publication))return "unavailable";
  const access=await resolveStudentHomeContext({mode:"current",expectedTenantSlug:a.p.tenantSlug});
  if(access.status!=="READY"||access.request.context.tenantId!==a.p.tenantId||access.request.context.membershipId!==a.membership)return "unavailable";
  if((await createCampusHomeService().getDetail({...access.request,publicationId:input.publication,now:new Date()})).outcome!=="FOUND")return "stale";
 }
 const target=input.kind==="notice"?input.publication:input.kind==="decision"?input.caseId:null;
 const r=await db.execute<{result:unknown}>(sql`SELECT public.local_moderation_submit(${a.p.tenantId}::uuid,${a.subject},${a.membership}::uuid,${a.session},${input.kind},${target}::uuid,${"version" in input?input.version:null}::int,${input.reason},${input.kind==="notice"?input.note:null}::text,${input.kind==="complaint"?input.target:null}::text,${input.kind==="decision"?input.action:null}::text,${input.kind==="decision"?true:null}::boolean) result`);
 const result=r.rows[0]?.result;return r.rows.length===1&&["received","resolved","existing","invalid","stale","unavailable"].includes(String(result))?result as LocalModerationResult:"unavailable";
 }catch{return "unavailable"}
}
export async function readLocalModerationExposure(tenantId:string,publicationId:string):Promise<boolean>{
 const f=localModerationFixture(),p=f?.plans.find(v=>v.tenantId===tenantId);if(!p?.noticeIds.includes(publicationId))return true;
 try{
 if(!f||!await exactDatabase(f))return false;
 const r=await db.execute<{readable:boolean}>(sql`SELECT public.local_moderation_exposure(${tenantId}::uuid,${publicationId}::uuid) readable`);
 return r.rows.length===1&&r.rows[0].readable===true;
 }catch{return false}
}
