import "server-only";
import {randomUUID} from "node:crypto";
import {and,eq,inArray,isNull,sql} from "drizzle-orm";
import {CAPABILITIES} from "@/domain/authorization/capability";
import {isUuid} from "@/domain/identifiers/uuid";
import {EnvironmentAuditIntegrityKeyProvider} from "@/domain/audit/audit-integrity-key-provider";
import {parseOpportunityDraftInput} from "@/domain/opportunities/opportunities";
import {evaluateOpportunityPublishChecks,evaluateOpportunityVetting,parseOpportunityVettingFacts,type OpportunityVettingFacts} from "@/domain/opportunities/opportunity-vetting";
import {localFictionalDestination,parseLocalOpportunityInput,type LocalOpportunityOutcome,type LocalOpportunityOperation} from "@/domain/opportunities/local-opportunity-workflow";
import {readCurrentMfaSession} from "@/server/auth/auth";
import {PostgresPrivilegedMutationAuthority} from "@/server/authorization/postgres-privileged-mutation-authority";
import {createRequestContextResolver} from "@/server/context/create-request-context-resolver";
import {db,type CampusHubDatabase} from "@/server/db/client";
import {opportunities,opportunityVettingRecords,memberships,guildTerms,roleGrants} from "@/server/db/schema";
import {prepareOpportunityVettingAppendInTransaction,readCurrentOpportunityVettingInTransaction} from "@/server/repositories/opportunity-repository";
import {DrizzleAuditEventRepository} from "@/server/repositories/audit-event-repository";
import {localOpportunityFixture} from "./local-opportunity-fixture";
type Tx=Parameters<Parameters<CampusHubDatabase["transaction"]>[0]>[0];
type Row=typeof opportunities.$inferSelect;
type Evidence={id:string;revision:string;validFrom:Date;expiresAt:Date;facts:OpportunityVettingFacts};
type Linked={id:string;sourceId:string;revision:string;actor:string;facts:OpportunityVettingFacts};
type Override={id:string;actor:string;assessmentId:string;recheckId:string;flags:string[]};
type Reader=Pick<CampusHubDatabase,"execute">;
type Scope=NonNullable<Awaited<ReturnType<typeof actor>>>;
type Outcome=LocalOpportunityOutcome;
async function actor(headers:Headers,slug?:string){
 const f=localOpportunityFixture();if(!f||headers.get("host")!==new URL(f.origin).host)return null;
 const proof=await readCurrentMfaSession(headers);if(!proof)return null;
 const p=f.plans.find(p=>(p.publisherSubjectId===proof.identitySubjectId||p.adminSubjectId===proof.identitySubjectId)&&(slug===undefined||p.tenantSlug===slug));if(!p)return null;
 const kind=p.publisherSubjectId===proof.identitySubjectId?"publisher" as const:"admin" as const,member=kind==="publisher"?p.publisherMembershipId:p.adminMembershipId;
 const c=await createRequestContextResolver().resolve({identitySubjectId:proof.identitySubjectId},{slug:p.tenantSlug});
 if(!c.resolved||c.context.identitySubjectId!==proof.identitySubjectId||c.context.tenantId!==p.tenantId||c.context.membershipId!==member||c.context.membershipStatus!=="verified"||c.context.assuranceLevel!=="L2"||c.context.tenantStatus!=="active")return null;
 const request={actor:{identitySubjectId:proof.identitySubjectId,tenantId:p.tenantId,membershipId:member},context:{tenantStatus:c.context.tenantStatus,membershipStatus:c.context.membershipStatus,assuranceLevel:c.context.assuranceLevel},capability:CAPABILITIES.OPPORTUNITY_PUBLISH,scope:{tenantId:p.tenantId,module:"opportunity" as const,resource:"opportunity" as const}};
 return {f,p,kind,member,proof,request};
}
async function exactDB(r:Reader,a:Scope){
 const q=(await r.execute<{db:string;login:string;role:string}>(sql`SELECT current_database() db,session_user login,current_user role`)).rows;
 return q.length===1&&q[0].db===a.f.database&&q[0].login===a.f.role&&q[0].role===a.f.role;
}
function draft(r:Row){
 return parseOpportunityDraftInput({type:r.type,title:r.title,description:r.description,providerName:r.providerName,eligibility:r.eligibility,deadline:r.deadline,applicationMethod:r.applicationMethod,applicationUrl:r.applicationUrl,visibility:r.visibility,audienceMode:r.audienceMode,audienceGroups:[]},{tenantId:r.tenantId,opportunityId:r.id});
}
const whereOrdinary=(a:Scope)=>and(eq(opportunities.tenantId,a.p.tenantId),inArray(opportunities.id,[...a.p.opportunityIds]),eq(opportunities.visibility,"MEMBERS"),eq(opportunities.audienceMode,"entire_tenant"),sql`NOT EXISTS(SELECT 1 FROM opp_audience_criteria q WHERE q.tenant_id=${opportunities.tenantId} AND q.opportunity_id=${opportunities.id})`);
const scopeFor=(r:Row)=>({tenantId:r.tenantId,opportunityId:r.id,version:r.version});
async function clock(tx:Reader){
 const q=await tx.execute<{ms:number}>(sql`SELECT floor(extract(epoch from clock_timestamp())*1000)::float8 ms`);
 const v=q.rows[0]?.ms;return q.rows.length===1&&Number.isSafeInteger(v)?new Date(v):null;
}
const active=(e:Evidence|null,now:Date)=>e!==null&&e.validFrom<=now&&e.expiresAt>now;
async function source(tx:Reader,r:Row,purpose:"assessment"|"publish_recheck"|"reassessment"){
 if(!localFictionalDestination(r.applicationUrl))return null;
 const q=(await tx.execute<{id:string;revision:string;valid_from_ms:number;expires_at_ms:number;facts:unknown}>(sql`SELECT * FROM public.local_opportunity_evidence_for(${r.tenantId}::uuid,${r.id}::uuid,${r.version},${r.applicationUrl},${purpose})`)).rows;
 const x=q[0];if(q.length!==1||!x||!isUuid(x.id)||x.revision!=="fictional-policy-v1"||!Number.isSafeInteger(x.valid_from_ms)||!Number.isSafeInteger(x.expires_at_ms))return null;
 const facts=parseOpportunityVettingFacts(x.facts);if(!facts||facts.tenantId!==r.tenantId||facts.opportunityId!==r.id||facts.checkedVersion!==r.version||facts.checkedUrl!==r.applicationUrl)return null;
 return {id:x.id,revision:x.revision,validFrom:new Date(x.valid_from_ms),expiresAt:new Date(x.expires_at_ms),facts} as Evidence;
}
async function linked(tx:Tx,r:Row):Promise<Linked|null>{
 const h=await readCurrentOpportunityVettingInTransaction(tx,{tenantId:r.tenantId,opportunityId:r.id,expectedVersion:r.version});if(!h)return null;
 const q=(await tx.execute<{source_id:string;policy_revision:string}>(sql`SELECT source_id,policy_revision FROM local_opportunity_assessments WHERE tenant_id=${r.tenantId} AND opportunity_id=${r.id} AND checked_version=${r.version} AND vetting_record_id=${h.id} LIMIT 2`)).rows;
 return q.length===1&&q[0].policy_revision==="fictional-policy-v1"?{id:h.id,sourceId:q[0].source_id,revision:q[0].policy_revision,actor:h.actorMembershipId,facts:h.facts}:null;
}
async function override(tx:Reader,r:Row):Promise<Override|null>{
 const q=(await tx.execute<{id:string;actor_membership_id:string;vetting_record_id:string;recheck_source_id:string;flags:string[]}>(sql`SELECT id,actor_membership_id,vetting_record_id,recheck_source_id,flags FROM local_opportunity_overrides WHERE tenant_id=${r.tenantId} AND opportunity_id=${r.id} AND checked_version=${r.version} LIMIT 2`)).rows;
 const x=q[0];return q.length===1&&Array.isArray(x.flags)?{id:x.id,actor:x.actor_membership_id,assessmentId:x.vetting_record_id,recheckId:x.recheck_source_id,flags:[...x.flags].sort()}:null;
}
function roleNow(rows:readonly {role:string;expiresAt:Date;revokedAt:Date|null}[],now:Date,ends:Date){
 const current=rows.filter(g=>g.revokedAt===null&&g.expiresAt>now&&g.expiresAt<=ends);return current.length===1&&current[0].role==="guild_administrator"?current[0]:null;
}
/** Secondary approval authority is locked under the same existing exclusive tenant lock; only exact current independent scoped grant. */
async function lockIndependentAdmin(tx:Tx,a:Scope,now:Date){
 const m=await tx.select({id:memberships.id}).from(memberships).where(and(eq(memberships.tenantId,a.p.tenantId),eq(memberships.id,a.p.adminMembershipId),eq(memberships.identitySubjectId,a.p.adminSubjectId),eq(memberships.lifecycle,"verified"),eq(memberships.assuranceLevel,"L2"))).for("share");
 const terms=await tx.select().from(guildTerms).where(and(eq(guildTerms.tenantId,a.p.tenantId),eq(guildTerms.status,"active"))).for("update");
 const ts=terms.filter(t=>t.startsAt<=now&&t.endsAt>now);if(m.length!==1||ts.length!==1)return null;
 const grants=await tx.select({role:roleGrants.role,expiresAt:roleGrants.expiresAt,revokedAt:roleGrants.revokedAt}).from(roleGrants).where(and(eq(roleGrants.tenantId,a.p.tenantId),eq(roleGrants.guildTermId,ts[0].id),eq(roleGrants.membershipId,a.p.adminMembershipId),eq(roleGrants.capability,"opportunity.publish"),eq(roleGrants.moduleScope,"opportunity"))).for("update");
 const grant=roleNow(grants,now,ts[0].endsAt);return grant?Math.min(grant.expiresAt.getTime(),ts[0].endsAt.getTime()):null;
}
const authority=(a:Scope)=>({request:a.request,capability:CAPABILITIES.OPPORTUNITY_PUBLISH,moduleScope:"opportunity" as const,resource:"opportunity",mfaSessionReference:a.proof});
export async function readLocalOpportunityReview(headers:Headers,slug?:string){
 try{
  const a=await actor(headers,slug);if(!a||!await exactDB(db,a))return null;
  return await db.transaction(async tx=>{
   const preparedRows:Array<{row:Row;h:Linked|null;o:Override|null}>=[];
   const result=await new PostgresPrivilegedMutationAuthority().run(tx,{...authority(a),prepareResource:async()=>{
    const rows=await tx.select().from(opportunities).where(whereOrdinary(a));if(rows.length!==a.p.opportunityIds.length||rows.some(r=>!localFictionalDestination(r.applicationUrl)))return "NOT_READY";
    for(const row of a.p.opportunityIds.map(id=>rows.find(r=>r.id===id)!)){
     if(!draft(row))return "NOT_READY";
     const h=row.lifecycle==="draft"?await linked(tx,row):null,o=h?await override(tx,row):null;preparedRows.push({row,h,o});
    }
    return true;
   },guardedMutation:async({databaseTime})=>{
    const items=[];
    for(const {row:r,h,o} of preparedRows){
     const d=draft(r);if(!d)return null;
     const decision=h?evaluateOpportunityVetting(d,scopeFor(r),h.facts,databaseTime):null;
     const operations:LocalOpportunityOperation[]=[];
     if(r.lifecycle==="draft"){
      if(a.kind==="publisher"&&!h)operations.push("assess");
      if(a.kind==="publisher"&&h&&(decision?.status==="CHECKS_PASSED"||decision?.status==="REVIEW_REQUIRED"&&o))operations.push("publish");
      if(a.kind==="admin"&&decision?.status==="REVIEW_REQUIRED"&&!o)operations.push("soft_override");
     }else if(r.lifecycle==="published")operations.push("recheck");
     items.push({id:r.id,title:r.title,version:r.version,state:r.lifecycle,assessment:decision?.status??"NOT_RECORDED",reasons:decision&&"reasons" in decision?decision.reasons:[],override:!!o,operations});
    }
    return {tenant:a.p.tenantSlug,kind:a.kind,items};
   }});
   return result.ok?result.value:null;
  });
 }catch{return null}
}
function matchesOverride(o:Override|null,h:Linked,e:Evidence,reasons:readonly string[],a:Scope){
 return !!o&&o.actor===a.p.adminMembershipId&&h.actor===a.p.publisherMembershipId&&o.actor!==h.actor&&o.assessmentId===h.id&&o.recheckId===e.id&&JSON.stringify(o.flags)===JSON.stringify([...reasons].sort());
}
export async function applyLocalOpportunityReview(headers:Headers,raw:unknown):Promise<Outcome>{
 const input=parseLocalOpportunityInput(raw);if(!input)return "invalid";
 try{
  const a=await actor(headers,input.tenant);if(!a||headers.get("origin")!==a.f.origin||!a.p.opportunityIds.includes(input.id)||!await exactDB(db,a))return "unavailable";
  if((input.operation==="assess"||input.operation==="publish")&&a.kind!=="publisher"||input.operation==="soft_override"&&a.kind!=="admin")return "unavailable";
  return await db.transaction(async tx=>{
   let row:Row|null=null,prepared:Awaited<ReturnType<typeof prepareOpportunityVettingAppendInTransaction>>=null,h:Linked|null=null,e:Evidence|null=null,o:Override|null=null,started:Date|null=null,observed:Date|null=null,adminExpiry:number|null=null;
   const result=await new PostgresPrivilegedMutationAuthority().run<Outcome>(tx,{...authority(a),prepareResource:async()=>{
    const before=await clock(tx);if(!before)return "NOT_READY";
    if(input.operation==="publish")adminExpiry=await lockIndependentAdmin(tx,a,before);
    const rows=await tx.select().from(opportunities).where(and(whereOrdinary(a),eq(opportunities.id,input.id))).for("update").limit(1);
    row=rows[0]??null;if(!row||!localFictionalDestination(row.applicationUrl)||!draft(row))return "NOT_FOUND";
    if(row.version!==input.version)return "VERSION_CONFLICT";
    if(input.operation==="recheck"?row.lifecycle!=="published":row.lifecycle!=="draft")return "INVALID_STATE";
    started=await clock(tx);if(!started)return "NOT_READY";
    if(input.operation==="assess"){
     h=await linked(tx,row);
     if(!h){
      const exists=await tx.select({id:opportunityVettingRecords.id}).from(opportunityVettingRecords).where(and(eq(opportunityVettingRecords.tenantId,row.tenantId),eq(opportunityVettingRecords.opportunityId,row.id),eq(opportunityVettingRecords.checkedVersion,row.version))).limit(1);
      if(exists.length)return "NOT_READY";
      e=await source(tx,row,"assessment");
      if(e)prepared=await prepareOpportunityVettingAppendInTransaction(tx,{tenantId:row.tenantId,opportunityId:row.id,expectedVersion:row.version,actorMembershipId:a.member},e.facts);
     }
    }else if(input.operation==="recheck")e=await source(tx,row,"reassessment");
    else{h=await linked(tx,row);o=await override(tx,row);e=await source(tx,row,"publish_recheck");}
    observed=await clock(tx);return observed?true:"NOT_READY";
   },guardedMutation:async({databaseTime,actorMembershipId})=>{
    if(!row||!started||!observed||actorMembershipId!==a.member||observed<started||observed>databaseTime)throw Error("Exact local opportunity preparation lost");
    const r:Row=row,d=draft(r);if(!d)throw Error("Exact ordinary draft invalid");
    const evidence=active(e,databaseTime)?e:null;
    if(input.operation==="assess"){
     if(h)return "existing";
     if(!evidence||!prepared)return "incomplete";
     const record=await prepared(tx,actorMembershipId);
     const audit=new DrizzleAuditEventRepository({database:db,keyProvider:new EnvironmentAuditIntegrityKeyProvider({AUDIT_INTEGRITY_KEY_VERSION:"1",AUDIT_INTEGRITY_KEY:Buffer.from(a.f.auditKey,"hex").toString("base64")})});
     const event=await audit.appendOpportunityAssessmentInTransaction(tx,{tenantId:r.tenantId,actorMembershipId,opportunityId:r.id,checkedVersion:r.version,vettingRecordId:record.id});
     if(event.eventType!=="opportunity.assessment_recorded"||event.resourceId!==r.id||event.actorMembershipId!==a.member)throw Error("Exact assessment audit failed");
     const link=await tx.execute(sql`INSERT INTO local_opportunity_assessments(tenant_id,opportunity_id,checked_version,vetting_record_id,source_id,policy_revision) VALUES(${r.tenantId},${r.id},${r.version},${record.id},${evidence.id},${evidence.revision})`);
     if(link.rowCount!==1)throw Error("Exact evidence provenance append failed");return "recorded";
    }
    if(input.operation==="recheck"){
     const current=evidence?evaluateOpportunityVetting(d,scopeFor(r),evidence.facts,databaseTime):null;
     const clear=current?.status==="CHECKS_PASSED";
     if(clear){
      const previous=(await tx.execute(sql`SELECT 1 FROM local_opportunity_lifecycle_history WHERE tenant_id=${r.tenantId} AND opportunity_id=${r.id} AND previous_version=${r.version} AND operation='recheck_clear' AND source_id=${evidence!.id} LIMIT 1`)).rows;
      if(previous.length)return "existing";
     }
     const nextVersion=clear?r.version:r.version+1;
     if(!clear){
      const changed=await tx.update(opportunities).set({lifecycle:"suspended",version:nextVersion,updatedAt:sql`greatest(clock_timestamp(),${opportunities.updatedAt}+interval '1 microsecond')`}).where(and(whereOrdinary(a),eq(opportunities.id,r.id),eq(opportunities.version,r.version),eq(opportunities.lifecycle,"published"))).returning({id:opportunities.id,version:opportunities.version});
      if(changed.length!==1||changed[0].version!==nextVersion)throw Error("Exact opportunity reassessment hold failed");
     }
     const recorded=await tx.execute(sql`INSERT INTO local_opportunity_lifecycle_history(tenant_id,opportunity_id,actor_membership_id,previous_version,new_version,operation,source_id,reason) VALUES(${r.tenantId},${r.id},${actorMembershipId},${r.version},${nextVersion},${clear?"recheck_clear":"hold"},${evidence?.id??null},${clear?"checks_passed":current?.status==="BLOCKED"?"blocked":current?.status==="REVIEW_REQUIRED"?"review_required":"incomplete"})`);
     if(recorded.rowCount!==1)throw Error("Exact reassessment history append failed");return clear?"unchanged":"held";
    }
    if(!h||h.actor!==a.p.publisherMembershipId)return "incomplete";
    const attemptId=randomUUID(),decision=evaluateOpportunityPublishChecks(d,scopeFor(r),h.facts,evidence&&h.revision===evidence.revision?{attemptId,checkedAt:observed,facts:evidence.facts}:null,{id:attemptId,startedAt:started,databaseTime});
    if(decision.status==="BLOCKED")return "blocked";
    if(decision.status==="INCOMPLETE"||!evidence)return "incomplete";
    if(input.operation==="soft_override"){
     if(decision.status!=="REVIEW_REQUIRED"||a.member===h.actor||!input.reason)return "invalid";
     if(o)return "existing";
     const written=await tx.execute(sql`INSERT INTO local_opportunity_overrides(tenant_id,opportunity_id,checked_version,vetting_record_id,recheck_source_id,actor_membership_id,flags,reason) VALUES(${r.tenantId},${r.id},${r.version},${h.id},${evidence.id},${actorMembershipId},ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify([...decision.reasons].sort())}::jsonb)),${input.reason})`);
     if(written.rowCount!==1)throw Error("Exact independent override append failed");return "approved";
    }
    if(decision.status==="REVIEW_REQUIRED"&&(!matchesOverride(o,h,evidence,decision.reasons,a)||adminExpiry===null||databaseTime.getTime()>=adminExpiry))return "review_required";
    const next=r.version+1;
    const changed=await tx.update(opportunities).set({lifecycle:"published",publishAt:sql`clock_timestamp()`,version:next,updatedAt:sql`greatest(clock_timestamp(),${opportunities.updatedAt}+interval '1 microsecond')`}).where(and(whereOrdinary(a),eq(opportunities.id,r.id),eq(opportunities.version,r.version),eq(opportunities.lifecycle,"draft"),isNull(opportunities.publishAt),sql`${opportunities.deadline}>clock_timestamp()`)).returning({id:opportunities.id,version:opportunities.version});
    if(changed.length!==1||changed[0].version!==next)throw Error("Exact checked publication failed");
    const history=await tx.execute(sql`INSERT INTO local_opportunity_lifecycle_history(tenant_id,opportunity_id,actor_membership_id,previous_version,new_version,operation,source_id,vetting_record_id,override_id,reason) VALUES(${r.tenantId},${r.id},${actorMembershipId},${r.version},${next},'publish',${evidence.id},${h.id},${decision.status==="REVIEW_REQUIRED"?o!.id:null},${decision.status==="REVIEW_REQUIRED"?"soft_approved":"checks_passed"})`);
    if(history.rowCount!==1)throw Error("Exact publish history append failed");return "published";
   }});
   if(!result.ok){if(result.code==="PERSISTENCE_FAILED")throw Error("Atomic local opportunity action failed");return result.code==="VERSION_CONFLICT"||result.code==="INVALID_STATE"?"stale" as const:"unavailable" as const;}
   return result.value;
  },{isolationLevel:"serializable"});
 }catch{return "failed"}
}