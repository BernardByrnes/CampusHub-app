import "server-only";
import {and,eq,sql} from "drizzle-orm";
import {isUuid} from "@/domain/identifiers/uuid";
import {isValidTenantSlug} from "@/domain/tenancy/tenant";
import {assuranceAtLeast,parseAssuranceLevel} from "@/domain/authorization/assurance-level";
import type {TrustedRequestContext} from "@/domain/authorization/trusted-request-context";
import {db} from "@/server/db/client";
import {tenants,tenantModuleStates,memberships} from "@/server/db/schema";
import {createRequestContextResolver} from "@/server/context/create-request-context-resolver";
import {readPlaySessionGuard,type OwnPlaySessionGuard} from "./play-session-guard";
import {isIsolatedPlayEngineeringWorkspace} from "./play-engineering-workspace";
import {readPlayFixtureEvidence} from "./play-fixture-evidence";
import {startOrResumeOwnQuiz,readOwnQuizResultProjection,finalizeOwnQuiz,type QuizRepositoryOutcome} from "@/server/repositories/quiz-repository";
import {readOwnXpSummary} from "@/server/repositories/own-xp-summary-repository";
import type {OwnXpSummary} from "@/domain/xp/own-xp-summary";
import type {QuizOwnResult} from "@/domain/quiz/daily-quiz-attempt";

export type PlayScopeBinding=Readonly<{slug:string;identitySubjectId:string;membershipId:string}>;
type Scope={binding:PlayScopeBinding;context:TrustedRequestContext;guard:OwnPlaySessionGuard;tenantDisplayName:string};
export type PlayEditionChoice=Readonly<{id:string;kind:"today"|"grace";day:string}>;
export type PlayView=Readonly<{tenantDisplayName:string;summary:OwnXpSummary;edition:PlayEditionChoice|null;
 grace:PlayEditionChoice|null;currentResult:QuizOwnResult|null}>;
export type PlayActionResult=Readonly<{outcome:QuizRepositoryOutcome;summary:OwnXpSummary|null;editionId?:string}>;
const denial:PlayActionResult={outcome:{kind:"DENIED"},summary:null};
async function scope(headers:Headers,slug:string,binding?:PlayScopeBinding):Promise<Scope|null>{
 if(!isIsolatedPlayEngineeringWorkspace()||!isValidTenantSlug(slug)||binding&&binding.slug!==slug)return null;
 const session=await readPlaySessionGuard(headers);if(!session)return null;
 const resolved=await createRequestContextResolver().resolve({identitySubjectId:session.identitySubjectId},{slug});
 if(!resolved.resolved)return null;
 const c=resolved.context,l=parseAssuranceLevel(c.assuranceLevel);
 if(c.identitySubjectId!==session.identitySubjectId||c.tenantStatus!=="active"||c.membershipStatus!=="verified"||!l||!assuranceAtLeast(l,"L1")||
   binding&&(binding.identitySubjectId!==c.identitySubjectId||binding.membershipId!==c.membershipId))return null;
 // Private display name, exact selected tenant only. All Play repository reads
 // and actions independently re-lock current subject/resource/session.
 const [t]=await db.select({name:tenants.displayName}).from(tenants).where(and(eq(tenants.id,c.tenantId),eq(tenants.slug,slug),eq(tenants.status,"active"))).limit(1);
 if(!t||!t.name.trim())return null;
 return {binding:{slug,identitySubjectId:c.identitySubjectId,membershipId:c.membershipId},context:c,guard:session.guard,tenantDisplayName:t.name};
}
async function editions(s:Scope):Promise<{edition:PlayEditionChoice|null;grace:PlayEditionChoice|null}|null>{
 const c=s.context;
 return db.transaction(async tx=>{
  const [t]=await tx.select({id:tenants.id,status:tenants.status,timezone:tenants.timezone}).from(tenants).where(eq(tenants.id,c.tenantId)).for("share");
  if(!t||t.status!=="active")return null;
  const [mod]=await tx.select({enabled:tenantModuleStates.enabled}).from(tenantModuleStates)
   .where(and(eq(tenantModuleStates.tenantId,c.tenantId),eq(tenantModuleStates.module,"quiz"))).for("share");
  const [m]=await tx.select({id:memberships.id,lifecycle:memberships.lifecycle,assurance:memberships.assuranceLevel}).from(memberships)
   .where(and(eq(memberships.tenantId,c.tenantId),eq(memberships.id,c.membershipId),eq(memberships.identitySubjectId,c.identitySubjectId))).for("share");
  const l=parseAssuranceLevel(m?.assurance);if(!m||m.lifecycle!=="verified"||!l||!assuranceAtLeast(l,"L1")||!await s.guard.lock(tx,c))return null;
  if(!mod?.enabled)return {edition:null,grace:null};
  const found=await tx.execute(sql`
   with n as materialized (select clock_timestamp() AS observed_at),d as (select observed_at,(observed_at at time zone ${t.timezone})::date AS local_day from n)
   select e.id,e.local_day::text AS "day",case when e.local_day=d.local_day then 'today' else 'grace' end AS kind
   from quiz_editions e cross join d
   where e.tenant_id=${c.tenantId} and e.timezone=${t.timezone} and (
     (e.local_day=d.local_day and e.opens_at<=d.observed_at and d.observed_at<e.closes_at)
     or (e.closes_at<=d.observed_at and d.observed_at<=e.closes_at+interval '15 minutes' and exists (
       select 1 from quiz_attempts a join quiz_attempt_generations g on g.tenant_id=a.tenant_id and g.membership_id=a.membership_id
        and g.source_id=a.id and g.edition_id=a.edition_id and g.generation=a.current_generation
       where a.tenant_id=e.tenant_id and a.edition_id=e.id and a.membership_id=${c.membershipId} and g.state='open' and g.started_at<e.closes_at
     )))
   order by e.local_day desc limit 3`);
  if(found.rows.length>2||!await s.guard.recheck(tx,c))return null;
  const choices=found.rows as unknown as PlayEditionChoice[];
  if(choices.some(r=>!isUuid(r.id)||!/^\d{4}-\d{2}-\d{2}$/.test(r.day)||!["today","grace"].includes(r.kind)))return null;
  const current=choices.filter(r=>r.kind==="today"),past=choices.filter(r=>r.kind==="grace");
  if(current.length>1||past.length>1)return null;
  return {edition:current[0]??null,grace:past[0]??null};
 });
}
export async function readPlayWorkspace(headers:Headers,slug:string):Promise<{binding:PlayScopeBinding;view:PlayView}|null>{
 try{
  const s=await scope(headers,slug);if(!s)return null;
  const choices=await editions(s);if(!choices)return null;
  const result=choices.edition?await readOwnQuizResultProjection(db,s.context,choices.edition.id,s.guard):null;
  const summary=await readOwnXpSummary(db,s.context,s.guard);if(summary.kind!=="OWN_XP_SUMMARY")return null;
  return {binding:s.binding,view:{tenantDisplayName:s.tenantDisplayName,summary:summary.summary,...choices,
    currentResult:result?.kind==="OWN_RESULT"?result.result:null}};
 }catch{return null}
}
async function actionSummary(s:Scope,outcome:QuizRepositoryOutcome,editionId?:string):Promise<PlayActionResult>{
 if(!["STARTED","RESUMED","COMPLETED","REPLAY","ALREADY_COMPLETED","OWN_RESULT"].includes(outcome.kind))return {outcome,summary:null};
 const summary=await readOwnXpSummary(db,s.context,s.guard);
 // If session/membership was revoked immediately after a committed action,
 // do not disclose result. Retry with a valid session returns canonical state.
 return summary.kind==="OWN_XP_SUMMARY"?{outcome,summary:summary.summary,...(editionId?{editionId}:{})}:denial;
}
export async function startPlayQuiz(headers:Headers,slug:string,binding:PlayScopeBinding,choice:unknown):Promise<PlayActionResult>{
 try{
  if(choice!=="today"&&choice!=="grace")return denial;
  const s=await scope(headers,slug,binding);if(!s)return denial;
  const choices=await editions(s),edition=choice==="today"?choices?.edition:choices?.grace;
  if(!edition)return denial;
  const evidence=readPlayFixtureEvidence();if(!evidence)return denial;
  return await actionSummary(s,await startOrResumeOwnQuiz(db,s.context,edition.id,evidence,s.guard),edition.id);
 }catch{return denial}
}
export async function finalizePlayQuiz(headers:Headers,slug:string,binding:PlayScopeBinding,edition:unknown,command:unknown):Promise<PlayActionResult>{
 try{
  if(!isUuid(edition))return denial;
  const s=await scope(headers,slug,binding);if(!s)return denial;
  const evidence=readPlayFixtureEvidence();if(!evidence)return denial;
  return await actionSummary(s,await finalizeOwnQuiz(db,s.context,edition,command,evidence,s.guard));
 }catch{return denial}
}
