import "server-only";
import {sql} from "drizzle-orm";
import {db,type CampusHubDatabase} from "@/server/db/client";
import {readCurrentMfaSession} from "@/server/auth/auth";
import {createRequestContextResolver} from "@/server/context/create-request-context-resolver";
import {localGovernanceFixture,type GovernancePlan} from "./local-governance-fixture";
import {parseGovernanceInput,parseGovernanceView,type GovernanceOutcome,type GovernanceView} from "@/domain/governance/local-governance";
type Reader=Pick<CampusHubDatabase,"execute">;
type Fixture=NonNullable<ReturnType<typeof localGovernanceFixture>>;
async function exactDatabase(r:Reader,f:Fixture){
 const q=(await r.execute<{db:string;login:string;role:string}>(sql`SELECT current_database() db,session_user login,current_user role`)).rows;
 return q.length===1&&q[0].db===f.database&&q[0].login===f.role&&q[0].role===f.role;
}
async function actor(headers:Headers,slug?:string){
 const f=localGovernanceFixture();if(!f||headers.get("host")!==new URL(f.origin).host)return null;
 const proof=await readCurrentMfaSession(headers);if(!proof)return null;
 const p=f.plans.find(p=>(p.adminSubjectId===proof.identitySubjectId||p.alternateSubjectId===proof.identitySubjectId)&&(slug===undefined||p.tenantSlug===slug));if(!p)return null;
 const member=proof.identitySubjectId===p.adminSubjectId?p.adminMembershipId:p.alternateMembershipId;
 const context=await createRequestContextResolver().resolve({identitySubjectId:proof.identitySubjectId},{slug:p.tenantSlug});
 if(!context.resolved||context.context.tenantId!==p.tenantId||context.context.membershipId!==member||context.context.identitySubjectId!==proof.identitySubjectId||context.context.assuranceLevel!=="L2"||context.context.membershipStatus!=="verified"||context.context.tenantStatus!=="active")return null;
 return {f,p,member,subject:proof.identitySubjectId,session:proof.sessionId};
}
export async function readLocalGovernance(headers:Headers,slug?:string){
 try{
  const a=await actor(headers,slug);if(!a||!await exactDatabase(db,a.f))return null;
  const row=(await db.execute<{view:unknown}>(sql`SELECT public.local_governance_view(${a.p.tenantId}::uuid,${a.subject},${a.member}::uuid,${a.session}) view`)).rows;
  return row.length===1?parseGovernanceView(row[0].view,a.p.tenantSlug):null;
 }catch{return null}
}
/** Restrict optional fictional read surfaces to the same exact admin proof as the governance page. */
export async function withLocalGovernanceRead<T>(
 headers:Headers,slug:string|undefined,fromAction:boolean,
 read:(tx:Parameters<Parameters<CampusHubDatabase["transaction"]>[0]>[0],plan:GovernancePlan,view:GovernanceView)=>Promise<T|null>,
):Promise<T|null>{
 try{
  const a=await actor(headers,slug);
  if(!a||(fromAction&&headers.get("origin")!==a.f.origin))return null;
  return await db.transaction(async tx=>{
   if(!await exactDatabase(tx,a.f))return null;
   const rows=(await tx.execute<{view:unknown}>(sql`SELECT public.local_governance_view(${a.p.tenantId}::uuid,${a.subject},${a.member}::uuid,${a.session}) view`)).rows;
   const view=rows.length===1?parseGovernanceView(rows[0].view,a.p.tenantSlug):null;
   return view?read(tx,a.p,view):null;
  },{isolationLevel:"repeatable read",accessMode:"read only"});
 }catch{return null}
}
export async function applyLocalGovernance(headers:Headers,raw:unknown):Promise<GovernanceOutcome>{
 const input=parseGovernanceInput(raw);if(!input)return "invalid";
 try{
  const a=await actor(headers,input.tenant);if(!a||headers.get("origin")!==a.f.origin||!await exactDatabase(db,a.f))return "unavailable";
  const row=(await db.execute<{result:unknown}>(sql`SELECT public.local_governance_command(${a.p.tenantId}::uuid,${a.subject},${a.member}::uuid,${a.session},${input.operation},${input.operation==="prepare"?input.command:null}::text,${input.operation==="prepare"?input.version:null}::integer,${input.operation==="prepare"?null:input.intent}::uuid,${input.operation==="apply"?input.confirm:null}::boolean) result`)).rows;
  const result=row[0]?.result;
  return row.length===1&&typeof result==="string"&&["prepared","applied","cancelled","existing","reauth_required","invalid","unavailable","stale"].includes(result)?result as GovernanceOutcome:"failed";
 }catch{return "failed"}
}
/** Local invite approval is a separately owned disposable permission, not an invented canonical capability. */
export async function localGovernanceInviteReviewerAllowed(r:Reader,pair:{tenantId:string;tenantSlug:string;applicantSubjectId:string;reviewerSubjectId:string;reviewerMembershipId:string},subject:string,session:string,lock=false){
 const f=localGovernanceFixture(),p:GovernancePlan|undefined=f?.plans.find(v=>v.tenantId===pair.tenantId&&v.tenantSlug===pair.tenantSlug&&v.applicantSubjectId===pair.applicantSubjectId&&v.delegateSubjectId===pair.reviewerSubjectId&&v.delegateMembershipId===pair.reviewerMembershipId);
 if(!f||!p||subject!==p.delegateSubjectId||!session)return false;
 try{
  if(!await exactDatabase(r,f))return false;
  const q=lock?sql`SELECT public.local_governance_invite_lock(${p.tenantId}::uuid,${subject},${p.delegateMembershipId}::uuid,${session}) allowed`:sql`SELECT public.local_governance_invite_allowed(${p.tenantId}::uuid,${subject},${p.delegateMembershipId}::uuid,${session}) allowed`;
  const rows=(await r.execute<{allowed:boolean}>(q)).rows;
  return rows.length===1&&rows[0].allowed===true;
 }catch{return false}
}
