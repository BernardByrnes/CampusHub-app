import "server-only";

import { and,asc,desc,eq,isNull,sql } from "drizzle-orm";
import { CAPABILITIES } from "@/domain/authorization/capability";
import type { EventManagementAuthorizationRequest } from "@/application/events/manage-events";
import { isUuid } from "@/domain/identifiers/uuid";
import { isValidTenantSlug } from "@/domain/tenancy/tenant";
import { parseOrdinaryEventDraft } from "@/domain/events/ordinary-event-draft";
import { parseOrdinaryEventPublishCommand } from "@/domain/events/ordinary-event-publish";
import { localEventPublicationExercise } from "./local-event-publish-fixture";
import { localEventAttributionFixture } from "./local-event-attribution-fixture";
import { localEventCancelFixture } from "./local-event-cancel-fixture";
import { parseOrdinaryEventCancelCommand } from "@/domain/events/ordinary-event-cancel";
import { localEventChangeFixture } from "./local-event-change-fixture";
import { localEventChangeReliabilityFixture } from "./local-event-change-reliability-fixture";
import { parseOrdinaryEventPostponeCommand } from "@/domain/events/ordinary-event-postpone";
import type { AttributionChoice } from "@/domain/events/ordinary-event-attribution";
import { DrizzleEventRepository } from "@/server/repositories/event-repository";
import { DrizzleOrganiserRepository } from "@/server/repositories/organiser-repository";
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
  {status:"FOUND";tenantDisplayName:string;tenantTimezone:string;campuses:EventCampusChoice[];id:string;version:number;draft:EventDraftFields};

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
          const selected=await tx.select({id:tenants.id,name:tenants.displayName,timezone:tenants.timezone}).from(tenants).where(and(eq(tenants.id,tenantId),eq(tenants.slug,slug),eq(tenants.status,"active"))).limit(2);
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
            return {status:"FOUND",tenantDisplayName,tenantTimezone:selected[0].timezone,campuses:choices,id:r.id,version:r.version,
              draft:{title:draft.title,description:draft.description,venue:draft.venue,startsAt:draft.startsAt,endsAt:draft.endsAt,campusId:draft.campusId,rsvpEnabled:draft.rsvpEnabled}};
          }
          const older=afterId===undefined?undefined:sql`(${events.updatedAt},${events.id}) <
            (select ${events.updatedAt},${events.id} from ${events} where ${and(base,eq(events.id,afterId))})`;
          const rows=await tx.select({id:events.id,title:events.title,version:events.version,startsAt:events.startsAt,campusLabel:campuses.label,campusId:events.campusId,rsvpEnabled:events.rsvpEnabled})
            .from(events).innerJoin(campuses,and(eq(campuses.tenantId,events.tenantId),eq(campuses.id,events.campusId),eq(campuses.status,"active")))
            .where(and(base,older)).orderBy(desc(events.updatedAt),desc(events.id)).limit(51);
          const page=rows.slice(0,50),exercise=localEventPublicationExercise(),plan=exercise?.plans.find(p=>p.tenantSlug===slug&&p.tenantId===tenantId&&
              p.publisherId===context.identitySubjectId&&p.publisherMembershipId===context.membershipId);
            const designated=plan&&page.find(r=>r.id===plan.eventId&&r.campusId===plan.campusId&&r.rsvpEnabled===exercise?.rsvpEnabled&&r.startsAt.getTime()>Date.now()&&r.version<2147483647);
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
    const exercise=localEventPublicationExercise();
    const plan=exercise?.plans.find(p=>p.tenantSlug===slug&&p.tenantId===context.tenantId&&
      p.publisherId===context.identitySubjectId&&p.publisherMembershipId===context.membershipId&&p.eventId===eventId);
    if(!plan)return null;
    const existing=await readPublisherEventDrafts(headers,slug,eventId);
    if(existing.status!=="FOUND"||existing.id!==eventId||existing.draft.campusId!==plan.campusId||
      existing.draft.rsvpEnabled!==exercise?.rsvpEnabled||existing.draft.startsAt.getTime()<=Date.now()||existing.version>=2147483647)return null;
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
    const plan=localEventPublicationExercise()?.plans.find(p=>p.tenantSlug===slug&&p.tenantId===context.tenantId&&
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

type AttributionDraft=Readonly<{id:string;version:number;draft:EventDraftFields;tenantDisplayName:string;campusLabel:string;organiserName:string;selected:boolean}>;
/** Exact fictional ordinary saved draft, with one pre-existing same-tenant label only. */
export async function readPublisherEventAttribution(headers:Headers,slug:string):Promise<AttributionDraft|null>{
  try{
    const resolved=await scope(headers,slug);if(!resolved)return null;
    const {context,request}=resolved,tenantId=context.tenantId;
    const plan=localEventAttributionFixture()?.plans.find(p=>p.tenantSlug===slug&&p.tenantId===tenantId&&p.publisherId===context.identitySubjectId&&p.publisherMembershipId===context.membershipId);
    if(!plan)return null;
    return await db.transaction(async tx=>{
      const result=await new PostgresPrivilegedMutationAuthority().run<AttributionDraft|null>(tx,{
        request,capability:CAPABILITIES.EVENT_MANAGE,moduleScope:"event",resource:"event",mfaSessionReference:request.mfaSessionReference,
        prepareResource:async()=>true,guardedMutation:async()=>{
          const record=await new DrizzleEventRepository().findEventByIdForTenant(tenantId,plan.eventId,tx);
          const label=await new DrizzleOrganiserRepository().findOrganiserByIdForTenant(tenantId,plan.organiserId,tx);
          if(!record||!label||label.tenantId!==tenantId||label.id!==plan.organiserId||record.event.id!==plan.eventId||
            record.event.tenantId!==tenantId||record.event.lifecycle!=="draft"||record.event.campusId!==plan.campusId||
            record.event.rsvpEnabled||record.event.visibility!=="MEMBERS"||record.event.audienceMode!=="entire_tenant"||
            record.event.cancellationRetentionUntil!==null||record.history.length!==0||record.audience.tenantId!==tenantId||
            record.audience.eventId!==plan.eventId||record.audience.mode!=="entire_tenant"||record.audience.groups.length!==0||
            (record.event.organiserId!==null&&record.event.organiserId!==plan.organiserId)||
            (record.event.organiserId===null?record.organiser!==null:record.organiser?.id!==plan.organiserId||record.organiser.tenantId!==tenantId)||
            record.event.version>=2147483647||record.event.startsAt.getTime()<=Date.now())return null;
          const old=record.event;
          const draft=parseOrdinaryEventDraft({title:old.title,description:old.description,venue:old.venue,startsAt:old.startsAt,endsAt:old.endsAt,
            campusId:old.campusId,organiserId:null,visibility:"MEMBERS",audienceMode:"entire_tenant",rsvpEnabled:false,audience:{mode:"entire_tenant",groups:[]}},false);
          if(!draft||draft.title!==old.title||draft.description!==old.description||draft.venue!==old.venue)return null;
          const location=await tx.select({label:campuses.label}).from(campuses).where(and(eq(campuses.tenantId,tenantId),eq(campuses.id,plan.campusId),eq(campuses.status,"active"))).limit(2);
          const university=await tx.select({name:tenants.displayName}).from(tenants).where(and(eq(tenants.id,tenantId),eq(tenants.slug,slug),eq(tenants.status,"active"))).limit(2);
          if(location.length!==1||university.length!==1||!location[0]?.label.trim()||!university[0]?.name.trim())return null;
          return {id:old.id,version:old.version,draft:{title:old.title,description:old.description,venue:old.venue,startsAt:old.startsAt,endsAt:old.endsAt,campusId:old.campusId,rsvpEnabled:false},
            tenantDisplayName:university[0].name,campusLabel:location[0].label,organiserName:label.name,selected:old.organiserId===plan.organiserId};
        }
      });
      return result.ok?result.value:null;
    });
  }catch{return null;}
}
async function attributedExecutor(headers:Headers,slug:string){
  const resolved=await scope(headers,slug);if(!resolved)return null;
  const {context,request}=resolved;
  const plan=localEventAttributionFixture()?.plans.find(p=>p.tenantSlug===slug&&p.tenantId===context.tenantId&&p.publisherId===context.identitySubjectId&&p.publisherMembershipId===context.membershipId);
  if(!plan)return null;
  const authorizer=new PostgresCapabilityAuthorizer({tenants:new DrizzleTenantRepository(),memberships:new DrizzleMembershipRepository(),
    guildTerms:new DrizzleGuildTermRepository(),roleGrants:new DrizzleRoleGrantRepository()});
  if(!(await authorizer.authorize(request)).allowed)return null;
  const executor=new PostgresAuthorizedEventManagementExecutor({database:db,authorizer,auditEvents:new DrizzleAuditEventRepository({database:db,keyProvider:new EnvironmentAuditIntegrityKeyProvider()})});
  return {context,request,plan,executor};
}
export async function savePublisherEventAttribution(headers:Headers,slug:string,id:string,version:number,choice:AttributionChoice){
  const denied={outcome:"DENIED",code:"PERMISSION_DENIED"} as const;
  try{
    const current=await attributedExecutor(headers,slug);if(!current||current.plan.eventId!==id)return denied;
    const saved=await readPublisherEventAttribution(headers,slug);
    if(!saved||saved.id!==id||saved.version!==version)return {outcome:"DENIED",code:"VERSION_CONFLICT"} as const;
    if(choice!=="existing"&&choice!=="none")return {outcome:"DENIED",code:"INVALID_INPUT"} as const;
    const organiserId=choice==="existing"?current.plan.organiserId:null;
    const result=await current.executor.saveOrdinaryAttribution(current.request,current.context.tenantId,id,{...saved.draft,organiserId,
      visibility:"MEMBERS",audienceMode:"entire_tenant",audience:{mode:"entire_tenant",groups:[]},expectedVersion:version});
    return result.ok?{outcome:"SAVED",version:result.record.event.version,changed:result.changed} as const:{outcome:"DENIED",code:result.error} as const;
  }catch{return {outcome:"DENIED",code:"PERSISTENCE_FAILED"} as const;}
}
export async function publishPublisherEventAttribution(headers:Headers,slug:string,value:unknown){
  const denied={outcome:"DENIED",code:"PERMISSION_DENIED"} as const;
  try{
    const target=parseOrdinaryEventPublishCommand(value);if(!target)return {outcome:"DENIED",code:"INVALID_INPUT"} as const;
    const current=await attributedExecutor(headers,slug);if(!current||current.plan.eventId!==target.eventId)return denied;
    const saved=await readPublisherEventAttribution(headers,slug);
    if(!saved||!saved.selected||saved.id!==target.eventId||saved.version!==target.expectedVersion)return {outcome:"DENIED",code:"VERSION_CONFLICT"} as const;
    const result=await current.executor.publishOrdinaryAttributedDraft(current.request,current.context.tenantId,target);
    return result.ok?{outcome:"PUBLISHED",version:result.record.event.version} as const:{outcome:"DENIED",code:result.error} as const;
  }catch{return {outcome:"DENIED",code:"PERSISTENCE_FAILED"} as const;}
}

/** Current exact ordinary fictional event preview, after the ordinary signed authority check. */
export async function readPublisherEventCancellation(headers:Headers,slug:string){
 try{
  const resolved=await scope(headers,slug);if(!resolved)return null;
  const {context,request}=resolved,tenantId=context.tenantId;
  const plan=localEventCancelFixture()?.plans.find(p=>p.tenantSlug===slug&&p.tenantId===tenantId&&
    p.publisherId===context.identitySubjectId&&p.publisherMembershipId===context.membershipId);
  if(!plan)return null;
  return await db.transaction(async tx=>{
   const result=await new PostgresPrivilegedMutationAuthority().run(tx,{request,capability:CAPABILITIES.EVENT_MANAGE,moduleScope:"event",resource:"event",
    mfaSessionReference:request.mfaSessionReference,prepareResource:async()=>true,guardedMutation:async()=>{
     const record=await new DrizzleEventRepository().findEventByIdForTenant(tenantId,plan.eventId,tx);
     if(!record||record.event.id!==plan.eventId||record.event.tenantId!==tenantId||record.event.campusId!==plan.campusId||
      (record.event.lifecycle!=="published"&&record.event.lifecycle!=="cancelled")||record.event.startsAt.getTime()<=Date.now()||
      record.event.visibility!=="MEMBERS"||record.event.audienceMode!=="entire_tenant"||record.event.organiserId!==null||
      !record.event.rsvpEnabled||record.audience.mode!=="entire_tenant"||record.audience.groups.length!==0)return null;
     const old=record.event;
     const campus=await tx.select({label:campuses.label}).from(campuses).where(and(eq(campuses.tenantId,tenantId),eq(campuses.id,plan.campusId),eq(campuses.status,"active"))).limit(2);
     const university=await tx.select({name:tenants.displayName}).from(tenants).where(and(eq(tenants.id,tenantId),eq(tenants.slug,slug),eq(tenants.status,"active"))).limit(2);
     if(campus.length!==1||university.length!==1||!campus[0]?.label.trim()||!university[0]?.name.trim())return null;
     let delivery:"not_started"|"pending"|"complete"|"held"="not_started";
     if(old.lifecycle==="cancelled"){
      const rows=(await tx.execute<{state:string}>(sql`SELECT state FROM local_event_cancellation_effects WHERE tenant_id=${tenantId}
       AND event_id=${old.id} AND source_version=${old.version} AND policy='event_cancelled.v1'`)).rows;
      delivery=rows.length!==4||rows.some(r=>r.state==="held"||r.state==="unknown")?"held":rows.every(r=>r.state==="delivered")?"complete":"pending";
     }
     return {id:old.id,version:old.version,title:old.title,venue:old.venue,startsAt:old.startsAt,endsAt:old.endsAt,
      cancelled:old.lifecycle==="cancelled",delivery,tenantDisplayName:university[0].name,campusLabel:campus[0].label};
    }});
   return result.ok?result.value:null;
  });
 }catch{return null;}
}
export async function cancelPublisherEvent(headers:Headers,slug:string,value:unknown){
 const denied={outcome:"DENIED",code:"PERMISSION_DENIED"} as const;
 try{
  const command=parseOrdinaryEventCancelCommand(value);if(!command)return {outcome:"DENIED",code:"INVALID_INPUT"} as const;
  const resolved=await scope(headers,slug);if(!resolved)return denied;
  const {context,request}=resolved;
  const plan=localEventCancelFixture()?.plans.find(p=>p.tenantSlug===slug&&p.tenantId===context.tenantId&&
    p.publisherId===context.identitySubjectId&&p.publisherMembershipId===context.membershipId&&p.eventId===command.eventId);
  if(!plan)return denied;
  const authorizer=new PostgresCapabilityAuthorizer({tenants:new DrizzleTenantRepository(),memberships:new DrizzleMembershipRepository(),
    guildTerms:new DrizzleGuildTermRepository(),roleGrants:new DrizzleRoleGrantRepository()});
  if(!(await authorizer.authorize(request)).allowed)return denied;
  const executor=new PostgresAuthorizedEventManagementExecutor({database:db,authorizer,
    auditEvents:new DrizzleAuditEventRepository({database:db,keyProvider:new EnvironmentAuditIntegrityKeyProvider()})});
  const result=await executor.cancelOrdinaryLocalEvent(request,context.tenantId,command);
  return result.ok?{outcome:"CANCELLED",id:result.record.event.id,version:result.record.event.version} as const:
    {outcome:"DENIED",code:result.error} as const;
 }catch{return {outcome:"DENIED",code:"PERSISTENCE_FAILED"} as const;}
}

/** Current ordinary one-postponement fictional preview and actual in-app outcome. */
export async function readPublisherEventPostponement(headers:Headers,slug:string){
 try{
  const resolved=await scope(headers,slug);if(!resolved)return null;
  const {context,request}=resolved,tenantId=context.tenantId;
  const reliability=localEventChangeReliabilityFixture();
  const plan=(localEventChangeFixture()??reliability)?.plans.find(p=>p.tenantSlug===slug&&p.tenantId===tenantId&&
   p.publisherId===context.identitySubjectId&&p.publisherMembershipId===context.membershipId);
  if(!plan)return null;
  return await db.transaction(async tx=>{
   const result=await new PostgresPrivilegedMutationAuthority().run(tx,{request,capability:CAPABILITIES.EVENT_MANAGE,moduleScope:"event",resource:"event",
    mfaSessionReference:request.mfaSessionReference,prepareResource:async()=>true,guardedMutation:async()=>{
     const record=await new DrizzleEventRepository().findEventByIdForTenant(tenantId,plan.eventId,tx);
     if(!record||record.event.id!==plan.eventId||record.event.tenantId!==tenantId||record.event.campusId!==plan.campusId||
      (record.event.lifecycle!=="published"&&record.event.lifecycle!=="postponed")||record.event.startsAt.getTime()<=Date.now()||
      record.event.visibility!=="MEMBERS"||record.event.audienceMode!=="entire_tenant"||record.event.organiserId!==null||
      !record.event.rsvpEnabled||record.audience.mode!=="entire_tenant"||record.audience.groups.length!==0)return null;
     const item=record.event,postponed=item.lifecycle==="postponed",latest=record.history.at(-1);
     if(postponed?(record.history.length!==2||latest?.toLifecycle!=="postponed"||latest.postponedFromStartsAt===null||latest.reason===null):
       (record.history.length!==1||latest?.toLifecycle!=="published"))return null;
     const campus=await tx.select({label:campuses.label}).from(campuses).where(and(eq(campuses.tenantId,tenantId),eq(campuses.id,plan.campusId),eq(campuses.status,"active"))).limit(2);
     const university=await tx.select({name:tenants.displayName}).from(tenants).where(and(eq(tenants.id,tenantId),eq(tenants.slug,slug),eq(tenants.status,"active"))).limit(2);
     if(campus.length!==1||university.length!==1||!campus[0]?.label.trim()||!university[0]?.name.trim())return null;
     let delivery:"not_started"|"pending"|"complete"|"withheld"|"none"|"held"|"awaiting_recovery"="not_started";
     if(postponed){
      const occurrence=(await tx.execute(reliability?sql`SELECT event_id FROM local_event_reliability_occurrences WHERE tenant_id=${tenantId}
        AND event_id=${item.id} AND source_version=${item.version} AND policy='event_changed.v2.local-reliability'`:
        sql`SELECT event_id FROM local_event_change_occurrences WHERE tenant_id=${tenantId}
        AND event_id=${item.id} AND source_version=${item.version} AND policy='event_changed.v1'`)).rows;
      const rows=(await tx.execute<{state:string}>(reliability?sql`SELECT state FROM local_event_reliability_effects WHERE tenant_id=${tenantId}
        AND event_id=${item.id} AND source_version=${item.version} AND policy='event_changed.v2.local-reliability'`:
        sql`SELECT state FROM local_event_change_effects WHERE tenant_id=${tenantId}
        AND event_id=${item.id} AND source_version=${item.version} AND policy='event_changed.v1'`)).rows;
      delivery=occurrence.length!==1||rows.some(r=>r.state==="held"||r.state==="unknown"||r.state==="attempting")?"held":
       reliability&&rows.some(r=>r.state==="known_refused")?"awaiting_recovery":
       rows.length===0?"none":rows.every(r=>r.state==="delivered"||r.state==="withheld")?
        (rows.some(r=>r.state==="withheld")?"withheld":"complete"):"pending";
     }
     return {id:item.id,version:item.version,title:item.title,venue:item.venue,startsAt:item.startsAt,endsAt:item.endsAt,postponed,
      priorStartsAt:postponed?latest?.postponedFromStartsAt??null:null,reason:postponed?latest?.reason??null:null,
      delivery,tenantDisplayName:university[0].name,campusLabel:campus[0].label};
    }});
   return result.ok?result.value:null;
  });
 }catch{return null;}
}
export async function postponePublisherEvent(headers:Headers,slug:string,value:unknown){
 const denied={outcome:"DENIED",code:"PERMISSION_DENIED"} as const;
 try{
  const command=parseOrdinaryEventPostponeCommand(value);if(!command)return {outcome:"DENIED",code:"INVALID_INPUT"} as const;
  const resolved=await scope(headers,slug);if(!resolved)return denied;
  const {context,request}=resolved;
  const plan=(localEventChangeFixture()??localEventChangeReliabilityFixture())?.plans.find(p=>p.tenantSlug===slug&&p.tenantId===context.tenantId&&
   p.publisherId===context.identitySubjectId&&p.publisherMembershipId===context.membershipId&&p.eventId===command.eventId);
  if(!plan)return denied;
  const authorizer=new PostgresCapabilityAuthorizer({tenants:new DrizzleTenantRepository(),memberships:new DrizzleMembershipRepository(),
   guildTerms:new DrizzleGuildTermRepository(),roleGrants:new DrizzleRoleGrantRepository()});
  if(!(await authorizer.authorize(request)).allowed)return denied;
  const executor=new PostgresAuthorizedEventManagementExecutor({database:db,authorizer,
   auditEvents:new DrizzleAuditEventRepository({database:db,keyProvider:new EnvironmentAuditIntegrityKeyProvider()})});
  const result=await executor.postponeOrdinaryLocalEvent(request,context.tenantId,command);
  return result.ok?{outcome:"POSTPONED",id:result.record.event.id,version:result.record.event.version} as const:
   {outcome:"DENIED",code:result.error} as const;
 }catch{return {outcome:"DENIED",code:"PERSISTENCE_FAILED"} as const;}
}
