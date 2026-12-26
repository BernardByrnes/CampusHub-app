import "server-only";

import { and,asc,desc,eq,isNull,sql } from "drizzle-orm";
import { CAPABILITIES } from "@/domain/authorization/capability";
import type { EventManagementAuthorizationRequest } from "@/application/events/manage-events";
import { isUuid } from "@/domain/identifiers/uuid";
import { isValidTenantSlug } from "@/domain/tenancy/tenant";
import { parseOrdinaryEventDraft } from "@/domain/events/ordinary-event-draft";
import { parseOrdinaryEventPublishCommand } from "@/domain/events/ordinary-event-publish";
import { localEventPublishFixture } from "./local-event-publish-fixture";
import { readCurrentMfaSession } from "@/server/auth/auth";
import { createRequestContextResolver } from "@/server/context/create-request-context-resolver";
import { isIsolatedEventEngineeringWorkspace } from "./event-engineering-workspace";
import { db } from "@/server/db/client";
import { campuses,eventAudienceCriteria,eventLifecycleHistory,events,tenants } from "@/server/db/schema";
import { PostgresPrivilegedMutationAuthority } from "@/server/authorization/postgres-privileged-mutation-authority";
import { PostgresAuthorizedEventManagementExecutor } from "@/server/authorization/postgres-authorized-events";
import { DrizzleAuditEventRepository } from "@/server/repositories/audit-event-repository";
import { DrizzleTenantRepository } from "@/server/repositories/tenant-repository";
import { DrizzleMembershipRepository } from "@/server/repositories/membership-repository";
import { DrizzleGuildTermRepository } from "@/server/repositories/guild-term-repository";
import { DrizzleRoleGrantRepository } from "@/server/repositories/role-grant-repository";
import { PostgresCapabilityAuthorizer } from "@/server/authorization/postgres-capability-authorizer";
import { EnvironmentAuditIntegrityKeyProvider } from "@/domain/audit/audit-integrity-key-provider";
import type { CreateEventInput } from "@/domain/events/events";

export type EventDraftFields=Pick<CreateEventInput,"title"|"description"|"venue"|"startsAt"|"endsAt"|"campusId"|"rsvpEnabled">;
export type EventDraftSummary=Readonly<{id:string;title:string;version:number;startsAt:Date;campusLabel:string}>;
export type EventCampusChoice=Readonly<{id:string;label:string}>;
type ReadResult={status:"DENIED"|"NOT_FOUND"}|
  {status:"LIST";tenantDisplayName:string;campuses:EventCampusChoice[];drafts:EventDraftSummary[];nextAfterId:string|null;publishId?:string}|
  {status:"FOUND";tenantDisplayName:string;campuses:EventCampusChoice[];id:string;version:number;draft:EventDraftFields};

async function scope(headers:Headers,slug:string){
  if(!isIsolatedEventEngineeringWorkspace()||!isValidTenantSlug(slug))return null;
  const reference=await readCurrentMfaSession(headers);if(!reference)return null;
  const resolved=await createRequestContextResolver().resolve({identitySubjectId:reference.identitySubjectId},{slug});
  if(!resolved.resolved)return null;
  const context=resolved.context;
  if(context.identitySubjectId!==reference.identitySubjectId||context.tenantStatus!=="active"||context.membershipStatus!=="verified")return null;
  const request:EventManagementAuthorizationRequest={actor:{identitySubjectId:context.identitySubjectId,tenantId:context.tenantId,membershipId:context.membershipId},
    context:{tenantStatus:context.tenantStatus,membershipStatus:context.membershipStatus,assuranceLevel:context.assuranceLevel},
    capability:CAPABILITIES.EVENT_MANAGE,scope:{tenantId:context.tenantId,module:"event",resource:"event"},mfaSessionReference:reference};
  return {context,request};
}
function ordinary(tenantId:string){
  return and(eq(events.tenantId,tenantId),eq(events.lifecycle,"draft"),eq(events.visibility,"MEMBERS"),eq(events.audienceMode,"entire_tenant"),
    isNull(events.organiserId),isNull(events.cancellationRetentionUntil),
    sql`not exists(select 1 from ${eventAudienceCriteria} where ${eventAudienceCriteria.tenantId}=${events.tenantId} and ${eventAudienceCriteria.eventId}=${events.id})`,
    sql`not exists(select 1 from ${eventLifecycleHistory} where ${eventLifecycleHistory.tenantId}=${events.tenantId} and ${eventLifecycleHistory.eventId}=${events.id})`);
}
export async function readPublisherEventDrafts(headers:Headers,slug:string,draftId?:string,afterId?:string):Promise<ReadResult>{
  try{
    if((draftId!==undefined&&!isUuid(draftId))||(afterId!==undefined&&(!isUuid(afterId)||draftId!==undefined)))return {status:"DENIED"};
    const resolved=await scope(headers,slug);if(!resolved)return {status:"DENIED"};
    const {context,request}=resolved,tenantId=context.tenantId;
    return await db.transaction(async tx=>{
      const result=await new PostgresPrivilegedMutationAuthority().run<ReadResult>(tx,{
        request,capability:CAPABILITIES.EVENT_MANAGE,moduleScope:"event",resource:"event",mfaSessionReference:request.mfaSessionReference,
        prepareResource:async()=>true,guardedMutation:async()=>{
          const selected=await tx.select({id:tenants.id,name:tenants.displayName}).from(tenants).where(and(eq(tenants.id,tenantId),eq(tenants.slug,slug),eq(tenants.status,"active"))).limit(2);
          if(selected.length!==1||selected[0]?.id!==tenantId||!selected[0].name.trim())return {status:"DENIED"};
          const choices=await tx.select({id:campuses.id,label:campuses.label}).from(campuses)
            .where(and(eq(campuses.tenantId,tenantId),eq(campuses.status,"active"))).orderBy(asc(campuses.label),asc(campuses.id)).limit(101);
          if(choices.length>100||choices.some(c=>!isUuid(c.id)||!c.label.trim()))return {status:"DENIED"};
          const base=ordinary(tenantId),tenantDisplayName=selected[0].name;
          if(draftId!==undefined){
            const rows=await tx.select({id:events.id,version:events.version,title:events.title,description:events.description,venue:events.venue,
              startsAt:events.startsAt,endsAt:events.endsAt,campusId:events.campusId,rsvpEnabled:events.rsvpEnabled})
              .from(events).where(and(base,eq(events.id,draftId))).limit(2);
            const r=rows[0];if(rows.length!==1||!r||r.id!==draftId||!choices.some(c=>c.id===r.campusId)||
              !Number.isInteger(r.version)||r.version<1)return {status:"NOT_FOUND"};
            const draft=parseOrdinaryEventDraft({title:r.title,description:r.description,venue:r.venue,startsAt:r.startsAt,endsAt:r.endsAt,campusId:r.campusId,
              rsvpEnabled:r.rsvpEnabled,organiserId:null,visibility:"MEMBERS",audienceMode:"entire_tenant",audience:{mode:"entire_tenant",groups:[]}},false);
            if(!draft)return {status:"NOT_FOUND"};
            return {status:"FOUND",tenantDisplayName,campuses:choices,id:r.id,version:r.version,
              draft:{title:draft.title,description:draft.description,venue:draft.venue,startsAt:draft.startsAt,endsAt:draft.endsAt,campusId:draft.campusId,rsvpEnabled:draft.rsvpEnabled}};
          }
          const older=afterId===undefined?undefined:sql`(${events.updatedAt},${events.id}) <
            (select ${events.updatedAt},${events.id} from ${events} where ${and(base,eq(events.id,afterId))})`;
          const rows=await tx.select({id:events.id,title:events.title,version:events.version,startsAt:events.startsAt,campusLabel:campuses.label,campusId:events.campusId,rsvpEnabled:events.rsvpEnabled})
            .from(events).innerJoin(campuses,and(eq(campuses.tenantId,events.tenantId),eq(campuses.id,events.campusId),eq(campuses.status,"active")))
            .where(and(base,older)).orderBy(desc(events.updatedAt),desc(events.id)).limit(51);
          const page=rows.slice(0,50),plan=localEventPublishFixture()?.plans.find(p=>p.tenantSlug===slug&&p.tenantId===tenantId&&
              p.publisherId===context.identitySubjectId&&p.publisherMembershipId===context.membershipId);
            const designated=plan&&page.find(r=>r.id===plan.eventId&&r.campusId===plan.campusId&&!r.rsvpEnabled&&r.startsAt.getTime()>Date.now()&&r.version<2147483647);
            const drafts=page.map(r=>({id:r.id,title:r.title,version:r.version,startsAt:r.startsAt,campusLabel:r.campusLabel}));
            return {status:"LIST",tenantDisplayName,campuses:choices,drafts,nextAfterId:rows.length>50?rows[49]!.id:null,
              ...(designated?{publishId:designated.id}:{})};
        }
      });
      return result.ok?result.value:{status:"DENIED"};
    });
  }catch{return {status:"DENIED"}}
}
export async function savePublisherEventDraft(headers:Headers,slug:string,target:{kind:"create"}|{kind:"edit";id:string;expectedVersion:number},value:unknown){
  const denied={outcome:"DENIED",code:"PERMISSION_DENIED"} as const;
  try{
    const resolved=await scope(headers,slug);if(!resolved)return denied;
    const {context,request}=resolved;
    if(!target||(target.kind!=="create"&&target.kind!=="edit"))return {outcome:"DENIED",code:"INVALID_INPUT"} as const;
    const draft=target.kind==="create"?parseOrdinaryEventDraft(value,false):parseOrdinaryEventDraft(value,true);
    if(!draft)return {outcome:"DENIED",code:"INVALID_INPUT"} as const;
    if(target.kind==="edit"&&(!isUuid(target.id)||!("expectedVersion" in draft)||draft.expectedVersion!==target.expectedVersion))
      return {outcome:"DENIED",code:"VERSION_CONFLICT"} as const;
    // Do not expose the generic lifecycle service; only the two explicitly
    // ordinary-only entry points. No override of the current runtime verifier.
    const authorizer=new PostgresCapabilityAuthorizer({tenants:new DrizzleTenantRepository(),memberships:new DrizzleMembershipRepository(),
      guildTerms:new DrizzleGuildTermRepository(),roleGrants:new DrizzleRoleGrantRepository()});
    if(!(await authorizer.authorize(request)).allowed)return denied;
    const executor=new PostgresAuthorizedEventManagementExecutor({database:db,authorizer,
      auditEvents:new DrizzleAuditEventRepository({database:db,keyProvider:new EnvironmentAuditIntegrityKeyProvider()})});
    const result=target.kind==="create"?await executor.createOrdinaryDraft(request,context.tenantId,draft):
      await executor.updateOrdinaryDraft(request,context.tenantId,target.id,draft);
    if(!result.ok)return {outcome:"DENIED",code:result.error} as const;
    return {outcome:"SAVED",id:result.record.event.id,version:result.record.event.version,changed:result.changed} as const;
  }catch{return {outcome:"DENIED",code:"PERSISTENCE_FAILED"} as const}
}

/** Read the actual saved designated draft through the current ordinary reader. */
export async function readPublisherEventPublishPreview(headers:Headers,slug:string,eventId:string){
  try{
    if(!isUuid(eventId))return null;
    const resolved=await scope(headers,slug);if(!resolved)return null;
    const {context}=resolved;
    const plan=localEventPublishFixture()?.plans.find(p=>p.tenantSlug===slug&&p.tenantId===context.tenantId&&
      p.publisherId===context.identitySubjectId&&p.publisherMembershipId===context.membershipId&&p.eventId===eventId);
    if(!plan)return null;
    const existing=await readPublisherEventDrafts(headers,slug,eventId);
    if(existing.status!=="FOUND"||existing.id!==eventId||existing.draft.campusId!==plan.campusId||
      existing.draft.rsvpEnabled||existing.draft.startsAt.getTime()<=Date.now()||existing.version>=2147483647)return null;
    const campus=existing.campuses.find(c=>c.id===plan.campusId);
    return campus?{...existing,campusLabel:campus.label}:null;
  }catch{return null}
}
/** Only the exact designated ordinary initial publish; existing canonical authority in transaction. */
export async function publishPublisherEventDraft(headers:Headers,slug:string,value:unknown){
  const denied={outcome:"DENIED",code:"PERMISSION_DENIED"} as const;
  try{
    const target=parseOrdinaryEventPublishCommand(value);if(!target)return {outcome:"DENIED",code:"INVALID_INPUT"} as const;
    const resolved=await scope(headers,slug);if(!resolved)return denied;
    const {context,request}=resolved;
    const plan=localEventPublishFixture()?.plans.find(p=>p.tenantSlug===slug&&p.tenantId===context.tenantId&&
      p.publisherId===context.identitySubjectId&&p.publisherMembershipId===context.membershipId&&p.eventId===target.eventId);
    if(!plan)return denied;
    const authorizer=new PostgresCapabilityAuthorizer({tenants:new DrizzleTenantRepository(),memberships:new DrizzleMembershipRepository(),
      guildTerms:new DrizzleGuildTermRepository(),roleGrants:new DrizzleRoleGrantRepository()});
    if(!(await authorizer.authorize(request)).allowed)return denied;
    const executor=new PostgresAuthorizedEventManagementExecutor({database:db,authorizer,
      auditEvents:new DrizzleAuditEventRepository({database:db,keyProvider:new EnvironmentAuditIntegrityKeyProvider()})});
    const outcome=await executor.publishOrdinaryDraft(request,context.tenantId,target);
    return outcome.ok?{outcome:"PUBLISHED",id:outcome.record.event.id,version:outcome.record.event.version} as const:
      {outcome:"DENIED",code:outcome.error} as const;
  }catch{return {outcome:"DENIED",code:"PERSISTENCE_FAILED"} as const}
}
