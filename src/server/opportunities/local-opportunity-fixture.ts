import "server-only";
import {isUuid} from "@/domain/identifiers/uuid";
export type LocalOpportunityPlan=Readonly<{tenantId:string;tenantSlug:string;publisherSubjectId:string;publisherMembershipId:string;adminSubjectId:string;adminMembershipId:string;opportunityIds:readonly string[]}>;
const exact=(v:unknown,k:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const dbName=/^\/campushub_local_opportunity_([a-f0-9]{16})_auth_test$/;
export function localOpportunityConfigured(env:Readonly<Record<string,string|undefined>>=process.env){
 if(env.NODE_ENV!=="development")return false;
 try{return env.CAMPUSHUB_LOCAL_OPPORTUNITY==="1"||dbName.test(new URL(env.DATABASE_URL??"").pathname)}catch{return env.CAMPUSHUB_LOCAL_OPPORTUNITY==="1"}
}
/** DEV-07 owned synthetic evidence workflow only, not actual OD07 authority. */
export function localOpportunityFixture(env:Readonly<Record<string,string|undefined>>=process.env){
 if(env.NODE_ENV!=="development"||env.CAMPUSHUB_LOCAL_OPPORTUNITY!=="1"||env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||
  Object.entries(env).some(([k,v])=>k.startsWith("CAMPUSHUB_LOCAL_")&&k!=="CAMPUSHUB_LOCAL_OPPORTUNITY"&&v==="1")||!env.DATABASE_URL||env.DATABASE_URL!==env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||env.DATABASE_URL!==env.DATABASE_MIGRATION_URL||!env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL)||!/^[a-f0-9]{64}$/.test(env.CAMPUSHUB_LOCAL_OPPORTUNITY_AUDIT_KEY??""))return null;
 try{
  const db=new URL(env.DATABASE_URL),origin=new URL(env.CAMPUSHUB_AUTH_URL),run=dbName.exec(db.pathname)?.[1];
  if(!run||db.protocol!=="postgresql:"||db.hostname!=="127.0.0.1"||Number(db.port)<1024||["5432","55435",origin.port].includes(db.port)||db.username!=="campushub_local_opportunity_"+run||!/^[a-f0-9]{64}$/.test(db.password)||db.search||db.hash)return null;
  const raw:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_OPPORTUNITY_PLAN??"null");if(!Array.isArray(raw)||raw.length!==2)return null;
  const plans:LocalOpportunityPlan[]=[];
  const idKeys=["tenantId","publisherSubjectId","publisherMembershipId","adminSubjectId","adminMembershipId"] as const;
  for(const p of raw){
   if(!exact(p,[...idKeys,"tenantSlug","opportunityIds"])||!idKeys.every(k=>isUuid(p[k]))||typeof p.tenantSlug!=="string"||!["opportunity-alpha-"+run,"opportunity-beta-"+run].includes(p.tenantSlug)||!Array.isArray(p.opportunityIds)||p.opportunityIds.length!==5||!p.opportunityIds.every(isUuid))return null;
   plans.push(p as unknown as LocalOpportunityPlan);
  }
  const all=plans.flatMap(p=>[...idKeys.map(k=>p[k]),...p.opportunityIds]);
  if(new Set(all).size!==all.length||new Set(plans.map(p=>p.tenantSlug)).size!==2)return null;
  return {origin:origin.origin,database:db.pathname.slice(1),role:db.username,plans,auditKey:env.CAMPUSHUB_LOCAL_OPPORTUNITY_AUDIT_KEY!};
 }catch{return null}
}

export function isLocalOpportunityDraftScope(tenantId:string,opportunityId:string,env:Readonly<Record<string,string|undefined>>=process.env){
 const fixture=localOpportunityFixture(env);
 return fixture?.plans.some(p=>p.tenantId===tenantId&&p.opportunityIds.includes(opportunityId))===true;
}
