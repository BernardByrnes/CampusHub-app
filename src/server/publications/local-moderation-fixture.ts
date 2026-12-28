import "server-only";
import {isUuid} from "@/domain/identifiers/uuid";
type Actor=Readonly<{subjectId:string;membershipId:string}>;
type Plan=Readonly<{tenantId:string;tenantSlug:string;student:Actor;primary:Actor;alternate:Actor;noticeIds:readonly string[]}>;
const exact=(x:unknown,k:string[]):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(key=>Object.hasOwn(x,key));
function isActor(x:unknown):x is Actor{return exact(x,["subjectId","membershipId"])&&isUuid(x.subjectId)&&isUuid(x.membershipId)}
function isPlan(x:unknown):x is Plan{return exact(x,["tenantId","tenantSlug","student","primary","alternate","noticeIds"])&&isUuid(x.tenantId)&&typeof x.tenantSlug==="string"&&isActor(x.student)&&isActor(x.primary)&&isActor(x.alternate)&&Array.isArray(x.noticeIds)&&x.noticeIds.length===2&&x.noticeIds.every(isUuid)&&new Set(x.noticeIds).size===2}
export function localModerationConfigured(env:Readonly<Record<string,string|undefined>>=process.env){
 if(env.NODE_ENV!=="development")return false;
 try{return env.CAMPUSHUB_LOCAL_MODERATION==="1"||/^\/campushub_local_moderation_[a-f0-9]{16}_auth_test$/.test(new URL(env.DATABASE_URL??"").pathname)}catch{return env.CAMPUSHUB_LOCAL_MODERATION==="1"}
}
export function localModerationFixture(env:Readonly<Record<string,string|undefined>>=process.env){
 if(env.NODE_ENV!=="development"||env.CAMPUSHUB_LOCAL_MODERATION!=="1"||env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||!env.DATABASE_URL||env.DATABASE_URL!==env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||env.DATABASE_URL!==env.DATABASE_MIGRATION_URL||!env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL)||Object.entries(env).some(([key,v])=>key.startsWith("CAMPUSHUB_LOCAL_")&&key!=="CAMPUSHUB_LOCAL_MODERATION"&&v==="1"))return null;
 try{
  const db=new URL(env.DATABASE_URL),origin=new URL(env.CAMPUSHUB_AUTH_URL),run=/^\/campushub_local_moderation_([a-f0-9]{16})_auth_test$/.exec(db.pathname)?.[1];
  if(!run||db.protocol!=="postgresql:"||db.hostname!=="127.0.0.1"||Number(db.port)<1024||["5432","55435",origin.port].includes(db.port)||db.username!=="campushub_local_moderation_"+run||!/^[a-f0-9]{64}$/.test(db.password)||db.search||db.hash)return null;
  const raw:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_MODERATION_PLAN??"null");
  if(!Array.isArray(raw)||raw.length!==2||!raw.every(isPlan)||!raw.every(p=>["moderation-alpha-"+run,"moderation-beta-"+run].includes(p.tenantSlug))||new Set(raw.map(p=>p.tenantId)).size!==2||new Set(raw.map(p=>p.tenantSlug)).size!==2||new Set(raw.flatMap(p=>p.noticeIds)).size!==4)return null;
  const people=raw.flatMap(p=>[p.student,p.primary,p.alternate]);
  if(new Set(people.map(a=>a.subjectId)).size!==6||new Set(people.map(a=>a.membershipId)).size!==6)return null;
  return {origin:origin.origin,database:db.pathname.slice(1),role:db.username,plans:raw};
 }catch{return null}
}
