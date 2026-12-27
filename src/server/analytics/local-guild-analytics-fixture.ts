import "server-only";
import {isUuid} from "@/domain/identifiers/uuid";
import type {FixedAnalyticsPeriod} from "@/domain/analytics/local-analytics-projection";
type TenantPlan=Readonly<{tenantId:string;tenantSlug:string;viewerSubjectId:string;viewerMembershipId:string}>;
const exact=(v:unknown,k:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
function day(v:unknown){return typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v}
const validTenant=(v:unknown):v is TenantPlan=>exact(v,["tenantId","tenantSlug","viewerSubjectId","viewerMembershipId"])&&isUuid(v.tenantId)&&typeof v.tenantSlug==="string"&&isUuid(v.viewerSubjectId)&&isUuid(v.viewerMembershipId);
/** Exact owner-approved fictional isolated local analytics only. Explicit injected QA period/floor; never a production metric definition. */
export function localGuildAnalyticsFixture(env:Readonly<Record<string,string|undefined>>=process.env){
 if(env.NODE_ENV!=="development"||env.CAMPUSHUB_LOCAL_GUILD_ANALYTICS!=="1"||env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||
  Object.entries(env).some(([k,v])=>k.startsWith("CAMPUSHUB_LOCAL_")&&k!=="CAMPUSHUB_LOCAL_GUILD_ANALYTICS"&&v==="1")||!env.DATABASE_URL||env.DATABASE_URL!==env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||env.DATABASE_URL!==env.DATABASE_MIGRATION_URL||!env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL))return null;
 try{
  const db=new URL(env.DATABASE_URL),origin=new URL(env.CAMPUSHUB_AUTH_URL),run=/^\/campushub_local_analytics_([a-f0-9]{16})_auth_test$/.exec(db.pathname)?.[1];
  if(!run||db.protocol!=="postgresql:"||db.hostname!=="127.0.0.1"||Number(db.port)<1024||["5432","55435",origin.port].includes(db.port)||db.username!=="campushub_local_analytics_"+run||!/^[a-f0-9]{64}$/.test(db.password)||db.search||db.hash)return null;
  const value:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_GUILD_ANALYTICS_PLAN??"null");
  if(!exact(value,["period","tenants"])||!Array.isArray(value.tenants)||value.tenants.length!==2||!value.tenants.every(validTenant)||!exact(value.period,["startDay","endDay","timezone","exampleFloor"])||!day(value.period.startDay)||!day(value.period.endDay)||typeof value.period.startDay!=="string"||typeof value.period.endDay!=="string"||Date.parse(value.period.endDay)-Date.parse(value.period.startDay)!==7*86400000||value.period.timezone!=="Africa/Kampala"||value.period.exampleFloor!==10)return null;
  const plans=value.tenants as TenantPlan[],tenants=["alpha","beta"].map(tag=>plans.find((p:TenantPlan)=>p.tenantSlug==="analytics-"+tag+"-"+run));
  if(!tenants[0]||!tenants[1]||new Set([...tenants.flatMap(p=>p?[p.tenantId,p.viewerSubjectId,p.viewerMembershipId]:[])]).size!==6)return null;
  return {origin:origin.origin,period:value.period as unknown as FixedAnalyticsPeriod,tenants:[tenants[0],tenants[1]] as const};
 }catch{return null}
}
export async function localGuildAnalyticsActor(headers:Headers,tenant?:string){
 try{
  const fixture=localGuildAnalyticsFixture();if(!fixture||headers.get("host")!==new URL(fixture.origin).host)return null;
  const {getAuth,readCurrentMfaSession}=await import("@/server/auth/auth"),auth=getAuth();if(!auth)return null;
  const current=await auth.api.getSession({headers,query:{disableCookieCache:true}});
  if(!current||!current.user.emailVerified||!current.user.email.endsWith("@example.invalid")||current.session.userId!==current.user.id||typeof current.session.id!=="string"||!current.session.id)return null;
  const plan=fixture.tenants.find((p:TenantPlan)=>p.viewerSubjectId===current.user.id&&(tenant===undefined||p.tenantSlug===tenant));if(!plan)return null;
  const proof=await readCurrentMfaSession(headers);if(!proof||proof.identitySubjectId!==current.user.id||proof.sessionId!==current.session.id)return null;
  return {plan,period:fixture.period,subjectId:current.user.id,sessionId:current.session.id};
 }catch{return null;}
}
