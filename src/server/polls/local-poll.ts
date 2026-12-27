import "server-only";
import {createHmac} from "node:crypto";
import {sql} from "drizzle-orm";
import {db,type CampusHubDatabase} from "@/server/db/client";
import {readCurrentMfaSession,lockCurrentMfaSessionInTransaction} from "@/server/auth/auth";
import {localPollActor} from "./local-poll-fixture";
import {parsePollInput,pollDefinition,safeClosedPollResult} from "@/domain/polls/local-poll";
import {isUuid} from "@/domain/identifiers/uuid";
type Actor=NonNullable<Awaited<ReturnType<typeof localPollActor>>>;
type Reader=Pick<CampusHubDatabase,"execute">;
type Row={id:string;question:string;options:string[];status:"draft"|"open"|"closed";version:number;own:boolean};
type PollView=Omit<Row,"own">&{canEdit:boolean;canTransition:boolean;canVote:boolean;voted:boolean;result:{counts:number[];total:number}|null};
type View={status:"unavailable"}|{status:"ready";tenant:string;label:string;canCreate:boolean;polls:PollView[]};
type Result="created"|"edited"|"opened"|"closed"|"voted"|"existing"|"unchanged"|"stale"|"invalid"|"unavailable"|"failed";
async function gate(r:Reader,a:Actor){
 const p=a.plan,rows=(await r.execute<{kind:string;db:string;login:string;role:string}>(sql`SELECT public.local_poll_access(${p.tenantId}::uuid,${p.membershipId}::uuid,${p.subjectId},${a.sessionId},${p.tenantSlug}) kind,current_database() db,session_user login,current_user role`)).rows;
 return rows.length===1&&rows[0].kind===p.kind&&rows[0].db===a.database&&rows[0].role===a.role&&rows[0].login===a.role;
}
const actorArgs=(a:Actor)=>sql`${a.plan.tenantId}::uuid,${a.plan.membershipId}::uuid,${a.plan.subjectId},${a.sessionId},${a.plan.tenantSlug}`;
const token=(a:Actor,id:string)=>createHmac("sha256",Buffer.from(a.receiptKey,"hex")).update("campushub-fictional-poll-v1:"+a.plan.tenantId+":"+id+":"+a.plan.membershipId).digest("hex");
function validRow(r:Row){
 return isUuid(r.id)&&Number.isSafeInteger(r.version)&&r.version>0&&["draft","open","closed"].includes(r.status)&&!!pollDefinition(r.question,r.options)&&typeof r.own==="boolean";
}
export async function readLocalPolls(headers:Headers,tenant?:string):Promise<View>{
 try{
  const a=await localPollActor(headers,tenant);if(!a)return {status:"unavailable"};
  const proof=a.plan.kind!=="student"?await readCurrentMfaSession(headers):null;
  return await db.transaction(async tx=>{
   if(!await gate(tx,a))return {status:"unavailable"} as const;
   const privileged=!!proof&&proof.identitySubjectId===a.plan.subjectId&&proof.sessionId===a.sessionId&&await lockCurrentMfaSessionInTransaction(tx,proof);
   const rows=(await tx.execute<Row>(sql`SELECT id,question,options,status,version,creator_membership_id=${a.plan.membershipId}::uuid own FROM public.local_polls WHERE tenant_id=${a.plan.tenantId}::uuid AND (status<>'draft' OR (${privileged&&a.plan.kind==="admin"}) OR (${privileged&&a.plan.kind==="publisher"} AND creator_membership_id=${a.plan.membershipId}::uuid)) ORDER BY created_at DESC,id LIMIT 11`)).rows;
   if(rows.length>10||rows.some(r=>!validRow(r)))return {status:"unavailable"} as const;
   const polls:PollView[]=[];
   for(const r of rows){
    const eligible=a.plan.kind!=="admin";let voted=false,result:null|{counts:number[];total:number}=null;
    if(eligible&&r.status==="open"){
     const q=(await tx.execute<{voted:boolean}>(sql`SELECT public.local_poll_has_vote(${actorArgs(a)},${r.id}::uuid,${token(a,r.id)}) voted`)).rows;
     if(q.length!==1||typeof q[0].voted!=="boolean")return {status:"unavailable"} as const;voted=q[0].voted;
    }
    if(r.status==="closed"){
     const q=(await tx.execute<{counts:number[]|null;total:number|null}>(sql`SELECT * FROM public.local_poll_closed_result(${actorArgs(a)},${r.id}::uuid,${a.floor})`)).rows;
     if(q.length!==1)return {status:"unavailable"} as const;
     if(q[0].counts!==null||q[0].total!==null){result=safeClosedPollResult(q[0].counts,q[0].total,a.floor,r.options.length);if(!result)return {status:"unavailable"} as const}
    }
    polls.push({id:r.id,question:r.question,options:r.options,status:r.status,version:r.version,canEdit:privileged&&r.own&&a.plan.kind==="publisher"&&r.status==="draft",canTransition:privileged&&a.plan.kind==="admin"&&r.status!=="closed",canVote:eligible&&r.status==="open"&&!voted,voted,result});
   }
   if(!await gate(tx,a))return {status:"unavailable"} as const;
   return {status:"ready",tenant:a.plan.tenantSlug,label:a.label,canCreate:privileged&&a.plan.kind==="publisher",polls} as const;
  });
 }catch{return {status:"unavailable"}}
}
export async function applyLocalPoll(headers:Headers,raw:unknown):Promise<Result>{
 const input=parsePollInput(raw);if(!input)return "invalid";
 try{
  const a=await localPollActor(headers,input.tenant);if(!a)return "unavailable";
  const vote=input.operation==="vote",publisher=input.operation==="create"||input.operation==="edit";
  if(vote?a.plan.kind==="admin":publisher?a.plan.kind!=="publisher":a.plan.kind!=="admin")return "unavailable";
  const proof=vote?null:await readCurrentMfaSession(headers);
  if(!vote&&(!proof||proof.identitySubjectId!==a.plan.subjectId||proof.sessionId!==a.sessionId))return "unavailable";
  return await db.transaction(async tx=>{
   if(!await gate(tx,a)||(!vote&&(!proof||!await lockCurrentMfaSessionInTransaction(tx,proof))))return "unavailable";
   if(vote){
    const rr=(await tx.execute<{outcome:string}>(sql`SELECT public.local_poll_cast(${actorArgs(a)},${input.id}::uuid,${input.version}::integer,${token(a,input.id!)},${input.choice}::integer) outcome`)).rows;
    const o=rr[0]?.outcome;
    if(rr.length!==1||!["voted","existing","stale","unavailable","invalid"].includes(o))throw Error("Local poll vote receipt invalid");
    if(!await gate(tx,a))throw Error("Local poll current scope changed");
    return o as Result;
   }
   const options=input.options?sql`ARRAY[${sql.join(input.options.map(x=>sql`${x}::text`),sql`,`)}]::text[]`:sql`NULL::text[]`;
   const rr=(await tx.execute<{outcome:string}>(sql`SELECT public.local_poll_mutate(${actorArgs(a)},${input.operation},${input.id}::uuid,${input.version}::integer,${input.question}::text,${options}) outcome`)).rows;
   const o=rr[0]?.outcome;
   if(rr.length!==1||!["created","edited","opened","closed","unchanged","stale","unavailable","invalid"].includes(o))throw Error("Local poll lifecycle receipt invalid");
   if(!await gate(tx,a)||!proof||!await lockCurrentMfaSessionInTransaction(tx,proof))throw Error("Local poll current privilege changed");
   return o as Result;
  });
 }catch{return "failed"}
}