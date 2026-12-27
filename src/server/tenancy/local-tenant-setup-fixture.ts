import "server-only";
import {isUuid} from "@/domain/identifiers/uuid";
type Plan=Readonly<{tenantId:string;tenantSlug:string;operatorSubjectId:string;campusId:string;facultyId:string;programmeId:string}>;
const exact=(x:unknown,keys:string[]):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export function localTenantSetupFixture(env:Readonly<Record<string,string|undefined>>=process.env){
 if(env.NODE_ENV!=="development"||env.CAMPUSHUB_LOCAL_TENANT_SETUP!=="1"||env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||!env.DATABASE_URL||env.DATABASE_URL!==env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||env.DATABASE_URL!==env.DATABASE_MIGRATION_URL||!env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL)||Object.entries(env).some(([k,v])=>k.startsWith("CAMPUSHUB_LOCAL_")&&k!=="CAMPUSHUB_LOCAL_TENANT_SETUP"&&v==="1"))return null;
 try{
 const db=new URL(env.DATABASE_URL),origin=new URL(env.CAMPUSHUB_AUTH_URL),run=/^\/campushub_local_tenant_setup_([a-f0-9]{16})_auth_test$/.exec(db.pathname)?.[1];
 if(!run||db.protocol!=="postgresql:"||db.hostname!=="127.0.0.1"||Number(db.port)<1024||["5432","55435",origin.port].includes(db.port)||db.username!=="campushub_local_tenant_setup_"+run||!/^[a-f0-9]{64}$/.test(db.password)||db.search||db.hash)return null;
 const raw:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_TENANT_SETUP_PLAN??"null");
 if(!Array.isArray(raw)||raw.length!==2)return null;const plans:Plan[]=[];
 for(const p of raw){if(!exact(p,["tenantId","tenantSlug","operatorSubjectId","campusId","facultyId","programmeId"])||![p.tenantId,p.operatorSubjectId,p.campusId,p.facultyId,p.programmeId].every(isUuid)||!["setup-alpha-"+run,"setup-beta-"+run].includes(String(p.tenantSlug)))return null;plans.push(p as Plan)}
 if(new Set(plans.map(p=>p.tenantSlug)).size!==2||new Set(plans.flatMap(p=>[p.tenantId,p.operatorSubjectId,p.campusId,p.facultyId,p.programmeId])).size!==10)return null;
 return {origin:origin.origin,database:db.pathname.slice(1),role:db.username,plans};
 }catch{return null}
}
export async function localTenantSetupActor(headers:Headers,tenant?:string){
 try{
 const f=localTenantSetupFixture();if(!f||headers.get("host")!==new URL(f.origin).host)return null;
 const {getAuth,readCurrentMfaSession}=await import("@/server/auth/auth"),auth=getAuth();if(!auth)return null;
 const s=await auth.api.getSession({headers,query:{disableCookieCache:true}});if(!s||!s.user.email.endsWith("@example.invalid")||!s.user.emailVerified||s.session.userId!==s.user.id)return null;
 const plan=f.plans.find(p=>p.operatorSubjectId===s.user.id&&(tenant===undefined||p.tenantSlug===tenant));if(!plan)return null;
 const proof=await readCurrentMfaSession(headers);if(!proof||proof.identitySubjectId!==s.user.id||proof.sessionId!==s.session.id)return null;
 return {plan,proof,database:f.database,role:f.role,sessionId:s.session.id};
 }catch{return null}
}
