import "server-only";
import { createHash, X509Certificate } from "node:crypto";
import { isIP } from "node:net";
import { checkServerIdentity } from "node:tls";
import type { PoolConfig } from "pg";

export type ReviewedRemoteHostedIdentity = Readonly<{
  origin:string; siteName:string; siteId:string; sourceCommit:string;
  stageId:string; providerProject:string; database:string; role:string;
  login:string; hostname:string; port:number;
  tls:"system"|"pinned-ca"; caSha256?:string; learnerRevision?:"fictional-v4"; anchorSha256?:string;
}>;
export type RemoteHostedTestContract = Readonly<{
  run:string; origin:string; siteId:string; sourceCommit:string; providerProject:string;
  database:string; role:string; login:string; hostname:string; port:number;
  tls:"system"|"pinned-ca"; caSha256?:string; learnerRevision?:"fictional-v3"|"fictional-v4"; anchorSha256?:string;
}>;
type RemoteEnv=Readonly<Record<string,string|undefined>>;
function reviewedCA(env:RemoteEnv,pin:string|undefined):string|null{
  const raw=env.CAMPUSHUB_DATABASE_CA,encoded=env.CAMPUSHUB_DATABASE_CA_B64;
  if(!pin||!/^[a-f0-9]{64}$/.test(pin)||Boolean(raw)===Boolean(encoded))return null;
  let bytes:Buffer;
  if(encoded){
    if(encoded.length>5464||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))return null;
    bytes=Buffer.from(encoded,"base64");
    if(bytes.toString("base64")!==encoded)return null;
  }else bytes=Buffer.from(raw!,"utf8");
  if(bytes.length<1||bytes.length>4096||createHash("sha256").update(bytes).digest("hex")!==pin)return null;
  const text=bytes.toString("utf8");
  if(!Buffer.from(text,"utf8").equals(bytes))return null;
  try{return new X509Certificate(text).ca?text:null}catch{return null}
}
const site=/^campushub-[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const stage=/^[a-f0-9]{16}$/;
const digest=/^[a-f0-9]{64}$/;
const project=/^[a-z0-9][a-z0-9-]{3,62}[a-z0-9]$/;
const dns=/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Only trusted server build admission and platform reserved identity participate.
 * Nothing from browser headers, query, request body or an ambient approval flag
 * supplies the reviewed identity. The artifact pins the independently qualified fictional staging identity. */
export function readRemoteHostedTestContract(env:RemoteEnv,identity:ReviewedRemoteHostedIdentity|null):RemoteHostedTestContract|null{
  const v4=env.CAMPUSHUB_HOSTED_TEST_MODE==="remote-learner-v4-proof";
   const learner=env.CAMPUSHUB_HOSTED_TEST_MODE==="remote-learner-proof";
  if(!identity || env.NODE_ENV!=="production" || (!learner&&!v4&&env.CAMPUSHUB_HOSTED_TEST_MODE!=="remote-proof") ||
    env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="false" || !digest.test(env.CAMPUSHUB_AUTH_SECRET??"") ||
    !!env.DATABASE_MIGRATION_URL || env.NODE_TLS_REJECT_UNAUTHORIZED==="0" ||
    Object.entries(env).some(([k,v])=>!!v&&(k.startsWith("CAMPUSHUB_LOCAL_")||k.startsWith("CAMPUSHUB_AUTH_TEST_")||k.startsWith("CAMPUSHUB_V4_LOCAL_"))))return null;
  const id=identity;
   if(v4?(id.learnerRevision!=="fictional-v4"||!digest.test(id.anchorSha256??"")||env.CAMPUSHUB_HOSTED_TEST_MODE!=="remote-learner-v4-proof"):(id.learnerRevision!==undefined||id.anchorSha256!==undefined))return null;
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
    if(id.caSha256||env.CAMPUSHUB_DATABASE_CA||env.CAMPUSHUB_DATABASE_CA_B64)return null;
  }else if(id.tls==="pinned-ca"){
    if(!reviewedCA(env,id.caSha256))return null;
  }else return null;
  try{
    const db=new URL(env.DATABASE_URL??"");
    if(db.protocol!=="postgresql:"||db.hostname!==id.hostname||db.port!==String(id.port)||
       db.pathname!=="/"+id.database||db.username!==id.login||!digest.test(db.password)||db.hash||
       db.search!=="?sslmode=verify-full")return null;
    return {run:id.stageId,origin:id.origin,siteId:id.siteId,sourceCommit:id.sourceCommit,providerProject:id.providerProject,database:id.database,role:id.role,
      login:id.login,hostname:id.hostname,port:id.port,tls:id.tls,...(id.caSha256?{caSha256:id.caSha256}:{}),...(v4?{learnerRevision:"fictional-v4" as const,anchorSha256:id.anchorSha256!}:learner?{learnerRevision:"fictional-v3" as const}:{})};
  }catch{return null}
}

/** Explicit driver options avoid connection-string SSL option precedence.
 * Never serialize/log the returned secrets. No socket is created here. */
export function readRemoteHostedPoolConfig(env:RemoteEnv,identity:ReviewedRemoteHostedIdentity|null):PoolConfig|null{
  const contract=readRemoteHostedTestContract(env,identity);
  if(!contract)return null;
  const url=new URL(env.DATABASE_URL!);
  const ca=contract.tls==="pinned-ca"?reviewedCA(env,contract.caSha256):null;
  if(contract.tls==="pinned-ca"&&!ca)return null;
  return {host:contract.hostname,port:contract.port,database:contract.database,user:contract.login,password:url.password,
    ssl:{rejectUnauthorized:true,servername:contract.hostname,
      checkServerIdentity:(_host,cert)=>checkServerIdentity(contract.hostname,cert),...(ca?{ca}:{})},
    max:2,connectionTimeoutMillis:5000,idleTimeoutMillis:10000,query_timeout:20000,
    // Apply both session-scoped settings in one round trip; verify in an independent query.
    // pg-pool waits for this hook before delivering a new checked-out client;
    // if any command/confirmation fails, it discards that client.
    onConnect:async(client)=>{
      await client.query("select set_config('statement_timeout',$1::text,false),set_config('application_name',$2::text,false)",["10s","campushub-fictional-hosted"]);
      const proof=await client.query("select current_setting('statement_timeout') timeout,current_setting('application_name') name");
      const row=proof.rows[0];
      if(proof.rows.length!==1||!["10s","10000","10000ms"].includes(row?.timeout)||row?.name!=="campushub-fictional-hosted")
        throw new Error("Hosted database session settings were not verified");
    }};
}
