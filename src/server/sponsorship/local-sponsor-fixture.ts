import "server-only";
import { isUuid } from "@/domain/identifiers/uuid";
type Actor=Readonly<{id:string;email:string;membershipId:string}>;
type Plan=Readonly<{tag:"Alpha"|"Beta";tenantId:string;tenantSlug:string;creativeRef:string;startsAt:string;endsAt:string;staff:Actor;student:Actor}>;
function canonicalInstant(x:unknown):x is string {return typeof x==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x}
function actor(x:unknown):x is Actor {
  if(!x||typeof x!=="object"||Array.isArray(x)||Object.keys(x).length!==3)return false;
  const a=x as Record<string,unknown>;
  return isUuid(a.id)&&isUuid(a.membershipId)&&typeof a.email==="string"&&/^sponsor-[a-f0-9-]{36}@example[.]invalid$/.test(a.email);
}
function plan(x:unknown):x is Plan{
  if(!x||typeof x!=="object"||Array.isArray(x)||Object.keys(x).length!==8)return false;
  const v=x as Record<string,unknown>;
  return (v.tag==="Alpha"||v.tag==="Beta")&&isUuid(v.tenantId)&&isUuid(v.creativeRef)&&
    typeof v.tenantSlug==="string"&&/^sponsor-(alpha|beta)-[a-f0-9]{16}$/.test(v.tenantSlug)&&
    canonicalInstant(v.startsAt)&&canonicalInstant(v.endsAt)&&Date.parse(v.startsAt)<Date.parse(v.endsAt)&&
    Date.parse(v.endsAt)-Date.parse(v.startsAt)<=3600000&&actor(v.staff)&&actor(v.student);
}
export function localSponsorFixture(env:Readonly<Record<string,string|undefined>>=process.env){
  if(env.NODE_ENV!=="development"||env.CAMPUSHUB_LOCAL_SPONSOR!=="1"||env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||
    env.CAMPUSHUB_LOCAL_MFA==="1"||env.CAMPUSHUB_LOCAL_SAVE==="1"||env.CAMPUSHUB_LOCAL_L1_JOIN==="1"||
    !env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127[.]0[.]0[.]1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL)||
    !env.DATABASE_URL||!env.CAMPUSHUB_LOCAL_SPONSOR_WRITER||
    !/^[a-f0-9]{64}$/.test(env.CAMPUSHUB_LOCAL_SPONSOR_INTENT_KEY??"")||
    !/^[a-f0-9]{64}$/.test(env.CAMPUSHUB_LOCAL_SPONSOR_AUDIT_KEY??"")||
    env.CAMPUSHUB_LOCAL_SPONSOR_INTENT_KEY===env.CAMPUSHUB_LOCAL_SPONSOR_AUDIT_KEY)return null;
  try{
    const origin=new URL(env.CAMPUSHUB_AUTH_URL),auth=new URL(env.DATABASE_URL),writer=new URL(env.CAMPUSHUB_LOCAL_SPONSOR_WRITER);
    const run=/^\/campushub_sponsor_delivery_([a-f0-9]{16})$/.exec(auth.pathname)?.[1];
    const valid=(u:URL)=>u.protocol==="postgresql:"&&u.hostname==="127.0.0.1"&&Number(u.port)>=1024&&!["5432","55435"].includes(u.port)&&!u.search&&!u.hash&&/^[a-f0-9]{64}$/.test(u.password);
    if(!run||!valid(auth)||!valid(writer)||auth.port!==writer.port||auth.pathname!==writer.pathname||auth.port===origin.port||
       auth.username!=="campushub_sponsor_auth_"+run||writer.username!=="campushub_sponsor_delivery"||auth.password===writer.password)return null;
    const plans:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_SPONSOR_PLAN??"null");
    if(!Array.isArray(plans)||plans.length!==2||!plans.every(plan)||
      !plans.every(p=>p.tenantSlug==="sponsor-"+p.tag.toLowerCase()+"-"+run)||
      new Set(plans.map(p=>p.tag)).size!==2||new Set(plans.map(p=>p.tenantId)).size!==2||new Set(plans.map(p=>p.creativeRef)).size!==2)return null;
    const accounts=plans.flatMap(p=>[p.staff,p.student]);
    if(new Set(accounts.map(a=>a.id)).size!==4||new Set(accounts.map(a=>a.email)).size!==4||new Set(accounts.map(a=>a.membershipId)).size!==4)return null;
    return {origin:origin.origin,database:auth.pathname.slice(1),role:auth.username,writer:writer.toString(),plans,accounts,
      intentKey:env.CAMPUSHUB_LOCAL_SPONSOR_INTENT_KEY!,auditKey:env.CAMPUSHUB_LOCAL_SPONSOR_AUDIT_KEY!};
  }catch{return null}
}

/** Extra explicit synthetic report lane, never a default threshold or actual tracking flag. */
export function localSponsorReportFixture(env:Readonly<Record<string,string|undefined>>=process.env){
 const fixture=localSponsorFixture(env);
 if(!fixture||env.CAMPUSHUB_LOCAL_SPONSOR_METRICS!=="1"||env.CAMPUSHUB_LOCAL_SPONSOR_METRICS_QA_FLOOR!=="10"||
  Object.entries(env).some(([k,v])=>k.startsWith("CAMPUSHUB_LOCAL_")&&k!=="CAMPUSHUB_LOCAL_SPONSOR"&&k!=="CAMPUSHUB_LOCAL_SPONSOR_METRICS"&&v==="1"))return null;
 return {fixture,exampleFloor:10 as const};
}
