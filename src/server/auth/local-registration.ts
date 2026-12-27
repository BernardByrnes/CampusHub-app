import "server-only";
import {createHash} from "node:crypto";
import {hashPassword} from "better-auth/crypto";
import {sql} from "drizzle-orm";
import {db,type CampusHubDatabase} from "@/server/db/client";
import {parseLocalRegistration} from "@/domain/auth/local-registration";
import {localRegistrationFixture,serializeLocalRegistration} from "./local-registration-fixture";
import {ListPublicationsService} from "@/application/content/list-publications";
import {DrizzlePublicationRepository} from "@/server/repositories/publication-repository";
import type {PublicationContentExposure} from "@/domain/authorization/publication-read-contract";
type Outcome="requested"|"verified"|"reset"|"invalid"|"unavailable";
type Reader=Pick<CampusHubDatabase,"execute">;
type LocalRateState=typeof globalThis&{campushubRegistrationRates?:Record<string,{start:number;attempts:number}>};
function boundedBeforeHash(op:string){
 const g=globalThis as LocalRateState,window=Date.now(),rates=g.campushubRegistrationRates??(g.campushubRegistrationRates={});
 const current=rates[op];if(!current||window-current.start>=60_000||window<current.start){rates[op]={start:window,attempts:1};return true}
 if(current.attempts>=40)return false;current.attempts++;return true;
}
type Fixture=NonNullable<ReturnType<typeof localRegistrationFixture>>;
async function exactDatabase(r:Reader,f:Fixture){
 const rows=(await r.execute<{db:string;login:string;role:string}>(sql`SELECT current_database() db,session_user login,current_user role`)).rows;
 return rows.length===1&&rows[0].db===f.database&&rows[0].login===f.role&&rows[0].role===f.role;
}
const ownHost=(f:Fixture,headers:Headers)=>headers.get("host")===new URL(f.origin).host;
export async function readLocalRegistrationChoices(headers:Headers){
 const f=localRegistrationFixture();if(!f||!ownHost(f,headers))return null;
 try{
 if(!await exactDatabase(db,f))return null;
 const rows=(await db.execute<{slug:string;label:string}>(sql`SELECT * FROM public.local_registration_choices()`)).rows;
 if(rows.length!==2||new Set(rows.map(r=>r.slug)).size!==2||rows.some(r=>!f.plans.some(p=>p.tenantSlug===r.slug)||typeof r.label!=="string"||!r.label.trim()))return null;
 return rows.map(r=>({slug:r.slug,label:r.label}));
 }catch{return null}
}
export async function applyLocalRegistration(headers:Headers,raw:unknown):Promise<Outcome>{
 const f=localRegistrationFixture();if(!f||!ownHost(f,headers)||headers.get("origin")!==f.origin)return "unavailable";
 const input=parseLocalRegistration(raw);if(!input)return "invalid";
 if(input.operation==="signup"&&!f.plans.some(p=>p.tenantSlug===input.tenant))return "invalid";
 try{return await serializeLocalRegistration(async()=>{
 if(!await exactDatabase(db,f))return "unavailable";
 if(!boundedBeforeHash(input.operation))return input.operation==="signup"||input.operation==="verify_request"||input.operation==="reset_request"?"requested":"invalid";
 const hash="password" in input?await hashPassword(input.password):null,digest="token" in input?createHash("sha256").update(input.token,"utf8").digest("hex"):null;
 const rows=(await db.execute<{result:string}>(sql`SELECT public.local_registration_apply(${input.operation},${"email" in input?input.email:null}::text,${"tenant" in input?input.tenant:null}::text,${hash}::text,${digest}::text) result`)).rows;
 const o=rows[0]?.result;return rows.length===1&&["requested","verified","reset","invalid"].includes(o)?o as Outcome:"unavailable";
 })}catch{return "unavailable"}
}
type Pending={tenant_id:string;slug:string;label:string};
async function pendingScope(f:Fixture,subject:string,session:string){
 if(!await exactDatabase(db,f))return null;
 const rows=(await db.execute<Pending>(sql`SELECT * FROM public.local_registration_pending(${subject},${session})`)).rows;
 const p=rows[0];return rows.length===1&&f.plans.some(v=>v.tenantId===p.tenant_id&&v.tenantSlug===p.slug)&&typeof p.label==="string"&&!!p.label.trim()?p:null;
}
export async function readLocalRegistrationPending(headers:Headers,expectedTenant?:string){
 const f=localRegistrationFixture();if(!f||!ownHost(f,headers))return null;
 try{
 const {getAuth}=await import("@/server/auth/auth"),auth=getAuth();if(!auth)return null;
 const s=await auth.api.getSession({headers,query:{disableCookieCache:true}});
 if(!s||s.user.emailVerified!==true||!s.user.email.endsWith("@example.invalid")||s.session.userId!==s.user.id)return null;
 const own=await pendingScope(f,s.user.id,s.session.id);if(!own||expectedTenant!==undefined&&own.slug!==expectedTenant)return null;
 const svc=new ListPublicationsService({publications:new DrizzlePublicationRepository(),exposureResolver:{async resolveExposure(rows){
  return new Map<string,PublicationContentExposure>(rows.map(r=>[r.id,r.tenantId===own.tenant_id&&r.lifecycle==="published"&&r.visibility==="PUBLIC"&&r.audienceMode==="entire_tenant"&&r.type==="notice"?"READABLE" as const:"SUPPRESSED" as const]));
 }}});
 const result=await svc.listPublications({tenantId:own.tenant_id,surface:"ACTIVE",viewer:{kind:"anonymous",tenantId:own.tenant_id},tenantFacts:{tenantId:own.tenant_id,tenantStatus:"active",publicSurfacePermitted:true,onLeaveReadEnabled:false,alumniPublicReadEnabled:false},now:new Date(),limit:20});
 if(result.outcome!=="OK"||result.items.some(r=>r.tenantId!==own.tenant_id||r.visibility!=="PUBLIC"||r.audienceMode!=="entire_tenant"||r.type!=="notice"||r.lifecycle!=="published"))return null;
 const again=await pendingScope(f,s.user.id,s.session.id);if(!again||again.tenant_id!==own.tenant_id||again.label!==own.label)return null;
 return {tenant:own.slug,label:own.label,notices:result.items.map(r=>({title:r.title,body:r.body}))};
 }catch{return null}
}