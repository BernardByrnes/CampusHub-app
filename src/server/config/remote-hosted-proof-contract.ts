import "server-only";
import { createHash, X509Certificate } from "node:crypto";
import { isIP } from "node:net";
import type { PoolConfig } from "pg";

export type ReviewedRemoteHostedIdentity = Readonly<{
  origin:string; siteName:string; siteId:string; sourceCommit:string;
  stageId:string; providerProject:string; database:string; role:string;
  login:string; hostname:string; port:number;
  tls:"system"|"pinned-ca"; caSha256?:string;
}>;
export type RemoteHostedTestContract = Readonly<{
  run:string; origin:string; siteId:string; sourceCommit:string; providerProject:string;
  database:string; role:string; login:string; hostname:string; port:number;
  tls:"system"|"pinned-ca"; caSha256?:string;
}>;
type RemoteEnv=Readonly<Record<string,string|undefined>>;
const site=/^campushub-[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const stage=/^[a-f0-9]{16}$/;
const digest=/^[a-f0-9]{64}$/;
const project=/^[a-z0-9][a-z0-9-]{3,62}[a-z0-9]$/;
const dns=/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Only trusted server build admission and platform reserved identity participate.
 * Nothing from browser headers, query, request body or an ambient approval flag
 * supplies the reviewed identity. The shipped build admission is currently null. */
export function readRemoteHostedTestContract(env:RemoteEnv,identity:ReviewedRemoteHostedIdentity|null):RemoteHostedTestContract|null{
  if(!identity || env.NODE_ENV!=="production" || env.CAMPUSHUB_HOSTED_TEST_MODE!=="remote-proof" ||
    env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="false" || !digest.test(env.CAMPUSHUB_AUTH_SECRET??"") ||
    !!env.DATABASE_MIGRATION_URL || env.NODE_TLS_REJECT_UNAUTHORIZED==="0" ||
    Object.entries(env).some(([k,v])=>!!v&&(k.startsWith("CAMPUSHUB_LOCAL_")||k.startsWith("CAMPUSHUB_AUTH_TEST_"))))return null;
  const id=identity;
  if(!site.test(id.siteName)||id.origin!=="https://"+id.siteName+".netlify.app"||
    !uuid.test(id.siteId)||!/^[a-f0-9]{40}$/.test(id.sourceCommit)||!stage.test(id.stageId)||
    !project.test(id.providerProject)|| !dns.test(id.hostname)||isIP(id.hostname)!==0||
    id.hostname.endsWith(".localhost")||id.hostname.endsWith(".local")||
    !Number.isSafeInteger(id.port)||id.port<1024||id.port>65535||
    id.role!=="campushub_stage_student_"+id.stageId||
    (id.database!=="postgres"&&id.database!=="campushub_stage_"+id.stageId)||
    (id.login!==id.role&&id.login!==id.role+"."+id.providerProject)||
    env.URL!==id.origin||env.SITE_NAME!==id.siteName||env.SITE_ID!==id.siteId||env.CAMPUSHUB_AUTH_URL!==id.origin)return null;
  if(id.tls==="system") {
    if(id.caSha256||env.CAMPUSHUB_DATABASE_CA)return null;
  }else if(id.tls==="pinned-ca"){
    const ca=env.CAMPUSHUB_DATABASE_CA;
    if(!ca||ca.length>4096||!digest.test(id.caSha256??"")||
        createHash("sha256").update(ca).digest("hex")!==id.caSha256)return null;
    try{if(!new X509Certificate(ca).ca)return null}catch{return null}
  }else return null;
  try{
    const db=new URL(env.DATABASE_URL??"");
    if(db.protocol!=="postgresql:"||db.hostname!==id.hostname||db.port!==String(id.port)||
       db.pathname!=="/"+id.database||db.username!==id.login||!digest.test(db.password)||db.hash||
       db.search!=="?sslmode=verify-full")return null;
    return {run:id.stageId,origin:id.origin,siteId:id.siteId,sourceCommit:id.sourceCommit,providerProject:id.providerProject,database:id.database,role:id.role,
      login:id.login,hostname:id.hostname,port:id.port,tls:id.tls,...(id.caSha256?{caSha256:id.caSha256}:{})};
  }catch{return null}
}

/** Explicit driver options avoid connection-string SSL option precedence.
 * Never serialize/log the returned secrets. No socket is created here. */
export function readRemoteHostedPoolConfig(env:RemoteEnv,identity:ReviewedRemoteHostedIdentity|null):PoolConfig|null{
  const contract=readRemoteHostedTestContract(env,identity);
  if(!contract)return null;
  const url=new URL(env.DATABASE_URL!);
  return {host:contract.hostname,port:contract.port,database:contract.database,user:contract.login,password:url.password,
    ssl:{rejectUnauthorized:true, ...(contract.tls==="pinned-ca"?{ca:env.CAMPUSHUB_DATABASE_CA}: {})},
    max:2,connectionTimeoutMillis:5000,idleTimeoutMillis:10000,statement_timeout:10000,application_name:"campushub-fictional-hosted"};
}
