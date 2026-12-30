// Exact, non-mutating preflight for one reviewed, isolated fictional Netlify stage.
// Private runtime values are verified, never logged and never fetched here.
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { readFileSync } from "node:fs";
import { createHash,X509Certificate } from "node:crypto";
const configuredPin=JSON.parse(readFileSync(new URL("../src/server/config/remote-hosted-review-pin.json",import.meta.url),"utf8"));
const runtimeSource=readFileSync(new URL("../src/server/config/remote-hosted-build-identity.ts",import.meta.url),"utf8");
const match=[...runtimeSource.matchAll(/^const REVIEWED_STAGE_IDENTITY_SHA256 = "([a-f0-9]{64})";\r?$/gm)];
const checkedPin=match.length===1&&match[0][1]===configuredPin.identitySha256?configuredPin:{...configuredPin,identitySha256:""};
const hash=b=>createHash("sha256").update(b).digest("hex");
const digest=/^[a-f0-9]{64}$/;
function canonicalBase64(value,maxBytes){
 if(typeof value!=="string"||!value||value.length>Math.ceil(maxBytes/3)*4||!/^[A-Za-z0-9+/]+={0,2}$/.test(value))return null;
 const b=Buffer.from(value,"base64");return b.length<=maxBytes&&b.toString("base64")===value?b:null;
}
function qualifiedIdentity(raw,pin){
 const b=canonicalBase64(raw,3072);
 if(!b||pin==="0".repeat(64)||!digest.test(pin??"")||hash(b)!==pin)return null;
 try{const text=b.toString("utf8");const j=JSON.parse(text);return Buffer.from(text).equals(b)&&j&&typeof j==="object"&&!Array.isArray(j)?j:null}catch{return null}
}
function exactRuntimeConfig(env,id,pin){
 if(!id||env.SITE_ID!==id.siteId||env.SITE_NAME!==id.siteName||env.URL!==id.origin||env.CAMPUSHUB_AUTH_URL!==id.origin||
    (pin.learnerRevision==="fictional-v4"?(env.CAMPUSHUB_HOSTED_TEST_MODE!=="remote-learner-v4-proof"||id.learnerRevision!=="fictional-v4"||!digest.test(id.anchorSha256??"")):(env.CAMPUSHUB_HOSTED_TEST_MODE!=="remote-proof"&&!(pin.learnerRevision==="fictional-v3"&&env.CAMPUSHUB_HOSTED_TEST_MODE==="remote-learner-proof")||id.learnerRevision!==undefined||id.anchorSha256!==undefined))||env.CAMPUSHUB_AUTH_ENGINEERING_MODE!=="false"||
    !digest.test(env.CAMPUSHUB_AUTH_SECRET??"")||!!env.DATABASE_MIGRATION_URL||env.NODE_TLS_REJECT_UNAUTHORIZED==="0"||
    Object.entries(env).some(([k,v])=>!!v&&(k.startsWith("CAMPUSHUB_LOCAL_")||k.startsWith("CAMPUSHUB_AUTH_TEST_")||k.startsWith("CAMPUSHUB_V4_LOCAL_"))))return false;
 if(id.tls!=="pinned-ca"||!digest.test(id.caSha256??"")||!!env.CAMPUSHUB_DATABASE_CA)return false;
 const ca=canonicalBase64(env.CAMPUSHUB_DATABASE_CA_B64,4096);
 if(!ca||hash(ca)!==id.caSha256)return false;
 try{
  if(!new X509Certificate(ca).ca)return false;
  const db=new URL(env.DATABASE_URL??"");
  return db.protocol==="postgresql:"&&db.hostname===id.hostname&&db.port===String(id.port)&&db.pathname==="/"+id.database&&
   db.username===id.login&&digest.test(db.password)&&!db.hash&&db.search==="?sslmode=verify-full";
 }catch{return false}
}
export const currentHostedTestReadiness=(env=process.env,pin=checkedPin)=>{
 const blockers=[];
 const identity=qualifiedIdentity(env.CAMPUSHUB_REVIEWED_STAGE_IDENTITY,pin.identitySha256);
 if(!identity)blockers.push("Reviewed fictional staging identity is absent or does not match the compiled pin.");
 if(env.NETLIFY!=="true"||env.CONTEXT!=="production"||env.BRANCH!==pin.branch||
   !/^[a-f0-9]{40}$/.test(env.COMMIT_REF??"")||env.COMMIT_REF!==env.CAMPUSHUB_REVIEWED_STAGE_RELEASE_COMMIT)
  blockers.push("Only the exact reviewed Netlify production-branch build is admitted.");
 if(!exactRuntimeConfig(env,identity,pin))blockers.push("Exact site, scoped runtime credential, TLS or safe-stage settings are not admitted.");
 return {scope:"fictional-read-only-hosted-stage",ready:blockers.length===0,blockers,
  action:blockers.length?"Do not publish this candidate. See HOSTED_TEST_READINESS.md.":"Build only the reviewed fictional stage; actual hosted acceptance remains pending."};
};
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 const args=process.argv.slice(2);
 if(args.length!==1||!["--report","--assert-ready"].includes(args[0])){
  console.error("Use --report or --assert-ready.");process.exitCode=2;
 }else{
  const report=currentHostedTestReadiness();
  console.log(JSON.stringify(report));
  if(args[0]==="--assert-ready"&&!report.ready)process.exitCode=1;
 }
}
