import "server-only";
import {isUuid} from "@/domain/identifiers/uuid";
import {localOnboardingConfigured,localOnboardingFixture} from "@/server/membership/local-onboarding-fixture";
type Plan=Readonly<{tenantId:string;tenantSlug:string}>;
const exact=(x:unknown,keys:string[]):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const database=/^\/campushub_local_registration_([a-f0-9]{16})_auth_test$/;
export function localRegistrationConfigured(env:Readonly<Record<string,string|undefined>>=process.env){
 if(env.NODE_ENV!=="development")return false;
 if(localOnboardingConfigured(env))return true;
 try{return env.CAMPUSHUB_LOCAL_REGISTRATION==="1"||database.test(new URL(env.DATABASE_URL??"").pathname)}catch{return env.CAMPUSHUB_LOCAL_REGISTRATION==="1"}
}
export function localRegistrationFixture(env:Readonly<Record<string,string|undefined>>=process.env){
 const onboarding=localOnboardingFixture(env);
 if(onboarding)return {origin:onboarding.origin,database:onboarding.database,role:onboarding.role,plans:onboarding.plans.map(p=>({tenantId:p.tenantId,tenantSlug:p.tenantSlug}))};
 if(localOnboardingConfigured(env))return null;
 if(env.NODE_ENV!=="development"||env.CAMPUSHUB_LOCAL_REGISTRATION!=="1"||env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="true"||env.CAMPUSHUB_AUTH_TEST_INTEGRATION!=="1"||!env.DATABASE_URL||env.DATABASE_URL!==env.CAMPUSHUB_AUTH_TEST_DATABASE_URL||env.DATABASE_URL!==env.DATABASE_MIGRATION_URL||!env.CAMPUSHUB_AUTH_URL||!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL)||Object.entries(env).some(([k,v])=>k.startsWith("CAMPUSHUB_LOCAL_")&&k!=="CAMPUSHUB_LOCAL_REGISTRATION"&&v==="1"))return null;
 try{
 const db=new URL(env.DATABASE_URL),origin=new URL(env.CAMPUSHUB_AUTH_URL),run=database.exec(db.pathname)?.[1];
 if(!run||db.protocol!=="postgresql:"||db.hostname!=="127.0.0.1"||Number(db.port)<1024||["5432","55435",origin.port].includes(db.port)||db.username!=="campushub_local_registration_"+run||!/^[a-f0-9]{64}$/.test(db.password)||db.search||db.hash)return null;
 const raw:unknown=JSON.parse(env.CAMPUSHUB_LOCAL_REGISTRATION_PLAN??"null");
 if(!Array.isArray(raw)||raw.length!==2)return null;const plans:Plan[]=[];
 for(const p of raw){if(!exact(p,["tenantId","tenantSlug"])||!isUuid(p.tenantId)||!["registration-alpha-"+run,"registration-beta-"+run].includes(String(p.tenantSlug)))return null;plans.push(p as Plan)}
 if(new Set(plans.map(p=>p.tenantId)).size!==2||new Set(plans.map(p=>p.tenantSlug)).size!==2)return null;
 return {origin:origin.origin,database:db.pathname.slice(1),role:db.username,plans};
 }catch{return null}
}
type Queue=typeof globalThis&{campushubRegistrationQueue?:Promise<void>;campushubRegistrationWaiting?:number};
/** Single owned engineering server only: serialize actual login/TOTP and password/session mutations. Not a production distributed lock. */
export async function serializeLocalRegistration<T>(work:()=>Promise<T>):Promise<T>{
 if(!localRegistrationConfigured())return work();
 if(!localRegistrationFixture())throw Error("Local registration unavailable");
 const g=globalThis as Queue;
 if((g.campushubRegistrationWaiting??0)>=8)throw Error("Local registration busy");
 g.campushubRegistrationWaiting=(g.campushubRegistrationWaiting??0)+1;
 const previous=g.campushubRegistrationQueue??Promise.resolve();let release=()=>{};
 const next=new Promise<void>(r=>{release=r});g.campushubRegistrationQueue=previous.then(()=>next);
 await previous;
 try{return await work()}finally{g.campushubRegistrationWaiting=Math.max(0,(g.campushubRegistrationWaiting??1)-1);release()}
}
