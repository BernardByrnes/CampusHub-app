import "server-only";

import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";

import { CAPABILITIES } from "@/domain/authorization/capability";
import type { CapabilityAuthorizationRequest } from "@/domain/authorization/capability-authorization";
import type { EventManagementAuthorizationRequest } from "@/application/events/manage-events";
import { parseMfaSessionReference } from "@/domain/authorization/mfa-session-reference";
import { isUuid } from "@/domain/identifiers/uuid";
import {
  EVENT_AUDIT_EVENT_TYPES,
  type EventAuditEventFacts,
  type EventAuditEventType,
} from "@/domain/audit/audit-event";
import type {
  CancelEventInput,
  CreateEventInput,
  PostponeEventInput,
  PublishEventInput,
  RepublishEventInput,
  UpdateEventInput,
} from "@/domain/events/events";
import type { CampusHubDatabase } from "@/server/db/client";
import { parseOrdinaryEventDraft } from "@/domain/events/ordinary-event-draft";
import { parseOrdinaryEventPublishCommand } from "@/domain/events/ordinary-event-publish";
import { localEventPublicationExercise } from "@/server/events/local-event-publish-fixture";
import { localEventAttributionFixture,type LocalEventAttributionPlan } from "@/server/events/local-event-attribution-fixture";
import { localEventCancelFixture } from "@/server/events/local-event-cancel-fixture";
import { parseOrdinaryEventCancelCommand } from "@/domain/events/ordinary-event-cancel";
import { localCancellationRecipients,storeLocalCancellationIntent } from "@/server/notifications/local-cancellation-intent";
import { localEventChangeFixture } from "@/server/events/local-event-change-fixture";
import { localEventChangeReliabilityFixture } from "@/server/events/local-event-change-reliability-fixture";
import { storeLocalReliabilityIntent } from "@/server/notifications/local-event-reliability-intent";
import { parseOrdinaryEventPostponeCommand } from "@/domain/events/ordinary-event-postpone";
import { localChangeRecipients,storeLocalChangeIntent } from "@/server/notifications/local-event-change-intent";
import {
  PostgresPrivilegedMutationAuthority,
  type PrivilegedMutationTransactionDatabase,
} from "./postgres-privileged-mutation-authority";
import {
  DrizzleEventRepository,
  type PreparedCreateEvent,
  type PreparedEventMutation,
  type EventMutationError,
  type EventMutationResult,
  type EventRepositoryTransactionDatabase,
} from "@/server/repositories/event-repository";
import type {
  AuditEventTransactionDatabase,
  DrizzleAuditEventRepository,
} from "@/server/repositories/audit-event-repository";

type EventTransactionDatabase =
  & EventRepositoryTransactionDatabase
  & PrivilegedMutationTransactionDatabase
  & AuditEventTransactionDatabase;

export type PostgresAuthorizedEventManagementDependencies = Readonly<{
  database: Pick<CampusHubDatabase, "transaction">;
  authorizer: {
    authorize(request: CapabilityAuthorizationRequest): Promise<Readonly<{ allowed: boolean }>>;
  };
  auditEvents: Pick<DrizzleAuditEventRepository, "appendEventMutationInTransaction">;
  eventRepository?: DrizzleEventRepository;
  authority?: PostgresPrivilegedMutationAuthority;
  runtimeDatabaseAuthorityVerifier?: (
    database: Pick<CampusHubDatabase, "execute">,
  ) => Promise<boolean>;
  onTransactionStarted?: (backendPid: number) => void | Promise<void>;
  beforeFinalAuthorityCheck?: () => Promise<void>;
  beforeFinalClockCheck?: () => Promise<void>;
  applicationName?: string;
}>;

function runtimeAuthorityIsSafe(
  database: Pick<CampusHubDatabase, "execute">,
): Promise<boolean> {
  return database.execute(sql`
    with recursive effective_authority_closure(oid) as (
      select role.oid
      from pg_roles as role
      where role.rolname = current_user
         or pg_has_role(session_user::name, role.oid, 'USAGE')
         or pg_has_role(session_user::name, role.oid, 'SET')
      union
      select membership.roleid
      from pg_auth_members as membership
      join effective_authority_closure as controlled
        on controlled.oid = membership.member
      where membership.admin_option
         or membership.set_option
         or membership.inherit_option
    )
    select (
      runtime_role.rolsuper = false
      and runtime_role.rolcreaterole = false
      and current_user = session_user
      and audit_table.relowner <> runtime_role.oid
      and history_table.relowner <> runtime_role.oid
      and has_table_privilege(current_user, 'public.audit_events', 'SELECT')
      and has_table_privilege(current_user, 'public.audit_events', 'INSERT')
      and not has_table_privilege(current_user, 'public.audit_events', 'UPDATE')
      and not has_any_column_privilege(current_user, 'public.audit_events', 'UPDATE')
      and not has_table_privilege(current_user, 'public.audit_events', 'DELETE')
      and not has_table_privilege(current_user, 'public.audit_events', 'TRUNCATE')
      and not has_table_privilege(current_user, 'public.audit_events', 'TRIGGER')
      and not has_table_privilege(current_user, 'public.audit_events', 'REFERENCES')
      and has_table_privilege(current_user, 'public.event_lifecycle_history', 'SELECT')
      and has_table_privilege(current_user, 'public.event_lifecycle_history', 'INSERT')
      and not has_table_privilege(current_user, 'public.event_lifecycle_history', 'UPDATE')
      and not has_any_column_privilege(current_user, 'public.event_lifecycle_history', 'UPDATE')
      and not has_table_privilege(current_user, 'public.event_lifecycle_history', 'DELETE')
      and not has_table_privilege(current_user, 'public.event_lifecycle_history', 'TRUNCATE')
      and not has_table_privilege(current_user, 'public.event_lifecycle_history', 'TRIGGER')
      and not has_table_privilege(current_user, 'public.event_lifecycle_history', 'REFERENCES')
      and not exists (
        select 1
        from effective_authority_closure as authority
        join pg_roles as authority_role
          on authority_role.oid = authority.oid
        where authority_role.rolsuper
           or authority_role.rolcreaterole
           or authority_role.rolname = 'campushub_audit_owner'
           or authority_role.oid = audit_table.relowner
           or authority_role.oid = history_table.relowner
           or has_table_privilege(authority_role.rolname, 'public.audit_events', 'UPDATE')
           or has_any_column_privilege(authority_role.rolname, 'public.audit_events', 'UPDATE')
           or has_table_privilege(authority_role.rolname, 'public.audit_events', 'DELETE')
           or has_table_privilege(authority_role.rolname, 'public.audit_events', 'TRUNCATE')
           or has_table_privilege(authority_role.rolname, 'public.audit_events', 'TRIGGER')
           or has_table_privilege(authority_role.rolname, 'public.audit_events', 'REFERENCES')
           or has_table_privilege(authority_role.rolname, 'public.event_lifecycle_history', 'UPDATE')
           or has_any_column_privilege(authority_role.rolname, 'public.event_lifecycle_history', 'UPDATE')
           or has_table_privilege(authority_role.rolname, 'public.event_lifecycle_history', 'DELETE')
           or has_table_privilege(authority_role.rolname, 'public.event_lifecycle_history', 'TRUNCATE')
           or has_table_privilege(authority_role.rolname, 'public.event_lifecycle_history', 'TRIGGER')
           or has_table_privilege(authority_role.rolname, 'public.event_lifecycle_history', 'REFERENCES')
           or has_schema_privilege(authority_role.rolname, 'public', 'CREATE')
      )
      and not has_schema_privilege(current_user, 'public', 'CREATE')
    ) as allowed
    from pg_roles as runtime_role
    join pg_namespace as audit_namespace
      on audit_namespace.nspname = 'public'
    join pg_class as audit_table
      on audit_table.relnamespace = audit_namespace.oid
     and audit_table.relname = 'audit_events'
     and audit_table.relkind = 'r'
    join pg_class as history_table
      on history_table.relnamespace = audit_namespace.oid
     and history_table.relname = 'event_lifecycle_history'
     and history_table.relkind = 'r'
    where runtime_role.rolname = current_user
  `).then((result) => (result.rows[0] as { allowed?: unknown } | undefined)?.allowed === true).catch(() => false);
}

function isAuthorizedRequest(
  request: CapabilityAuthorizationRequest,
  tenantId: string,
): boolean {
  return isUuid(tenantId) && request?.actor?.tenantId === tenantId &&
    request?.scope?.tenantId === tenantId &&
    request.capability === CAPABILITIES.EVENT_MANAGE &&
    request.scope.module === "event" &&
    request.scope.resource === "event";
}

function eventAuditType(action: EventAuditEventFacts["action"]): EventAuditEventType {
  const candidate = `event.${action}` as EventAuditEventType;
  if (!EVENT_AUDIT_EVENT_TYPES.includes(candidate)) {
    throw new Error("Unsupported Event audit event.");
  }
  return candidate;
}

export class PostgresAuthorizedEventManagementExecutor {
  public constructor(
    private readonly dependencies: PostgresAuthorizedEventManagementDependencies,
  ) {}

  private async execute(
    request: EventManagementAuthorizationRequest,
    tenantId: string,
    resourceId: string,
    applicationName: string,
    prepareResource: (transaction: EventTransactionDatabase) => Promise<true | EventMutationError>,
    mutation: (transaction: EventTransactionDatabase, actorMembershipId: string, databaseTime: Date) => Promise<EventMutationResult>,
    action: EventAuditEventFacts["action"],
  ): Promise<EventMutationResult> {
    const mfaSessionReference = parseMfaSessionReference(request?.mfaSessionReference);
    if (!isAuthorizedRequest(request, tenantId) || !mfaSessionReference ||
        mfaSessionReference.identitySubjectId !== request.actor.identitySubjectId) return { ok: false, error: "PERMISSION_DENIED" };
    if (!isUuid(resourceId)) return { ok: false, error: "PERMISSION_DENIED" };
    let denial: EventMutationError = "PERSISTENCE_FAILED";
    const authority = this.dependencies.authority ?? new PostgresPrivilegedMutationAuthority();
    try {
      return await this.dependencies.database.transaction(async (transaction) => {
        await transaction.execute(sql`select set_config('application_name', ${applicationName}, true)`);
        if (this.dependencies.onTransactionStarted !== undefined) {
          const backendResult = await transaction.execute(
            sql`select pg_backend_pid() as backend_pid`,
          );
          const rawBackendPid = (
            backendResult.rows[0] as { backend_pid?: unknown } | undefined
          )?.backend_pid;
          const backendPid = typeof rawBackendPid === "number"
            ? rawBackendPid
            : Number(rawBackendPid);
          if (!Number.isInteger(backendPid) || backendPid <= 0) {
            throw new Error("Event transaction backend identity was unavailable.");
          }
          await this.dependencies.onTransactionStarted(backendPid);
        }
        const runtimeVerifier = this.dependencies.runtimeDatabaseAuthorityVerifier ?? runtimeAuthorityIsSafe;
        const outcome = await authority.run(transaction, {
          request,
          capability: CAPABILITIES.EVENT_MANAGE,
          moduleScope: "event",
          resource: "event",
          mfaSessionReference,
          prepareResource: async () => {
            const prepared = await prepareResource(transaction);
            if (prepared !== true) return prepared;
            if (!(await runtimeVerifier(transaction))) {
              return "PERSISTENCE_FAILED";
            }
            await this.dependencies.beforeFinalAuthorityCheck?.();
            return true;
          },
          beforeFinalClockCheck: this.dependencies.beforeFinalClockCheck,
          guardedMutation: async ({ actorMembershipId, databaseTime }) => {
            const result = await mutation(transaction, actorMembershipId, databaseTime);
            if (!result.ok) return result;
            if (result.record.event.tenantId !== tenantId || result.record.event.id !== resourceId ||
                result.record.audience.tenantId !== tenantId || result.record.audience.eventId !== resourceId ||
                ((action === "created" || action === "changed") &&
                  (result.record.event.lifecycle !== "draft" || result.record.history.length !== 0)) ||
                (action === "created" && (!result.changed || result.record.event.version !== 1))) {
              throw new Error("Event mutation result was not bound to its prepared resource.");
            }
            if (result.changed) {
              const facts: EventAuditEventFacts = action === "postponed" || action === "republished" || action === "cancelled"
                ? {
                    action,
                    lifecycle: result.record.event.lifecycle as "published" | "postponed" | "cancelled",
                    version: result.record.event.version,
                    historySequence: result.record.history[result.record.history.length - 1]?.sequence ?? 0,
                  }
                : {
                    action,
                    lifecycle: result.record.event.lifecycle,
                    version: result.record.event.version,
                  };
              const eventType = eventAuditType(action);
              const auditEvent = await this.dependencies.auditEvents.appendEventMutationInTransaction(transaction, {
                tenantId: result.record.event.tenantId,
                actorMembershipId,
                resourceId: result.record.event.id,
                resourceVersion: result.record.event.version,
                occurredAt: databaseTime,
                eventType,
                eventFacts: facts,
              });
              if (auditEvent.tenantId !== tenantId || auditEvent.actorMembershipId !== actorMembershipId ||
                  auditEvent.resourceType !== "event" || auditEvent.resourceId !== resourceId ||
                  auditEvent.resourceVersion !== result.record.event.version || auditEvent.eventType !== eventType ||
                  auditEvent.occurredAt.getTime() !== databaseTime.getTime() ||
                  Object.keys(auditEvent.eventFacts).length !== Object.keys(facts).length ||
                  Object.entries(facts).some(([key, value]) => (auditEvent.eventFacts as Record<string, unknown>)[key] !== value)) {
                throw new Error("Event audit result did not match the mutation.");
              }
            }
            return result;
          },
        });
        if (!outcome.ok) {
          denial = outcome.code;
          throw new Error("Event mutation denied; rolling back transaction.");
        }
        if (!outcome.value.ok) {
          denial = outcome.value.error;
          throw new Error("Event mutation failed; rolling back transaction.");
        }
        return outcome.value;
      });
    } catch {
      return { ok: false, error: denial };
    }
  }

  public async createEvent(
    request: EventManagementAuthorizationRequest,
    tenantId: string,
    input: CreateEventInput,
  ): Promise<EventMutationResult> {
    const repository = this.dependencies.eventRepository ?? new DrizzleEventRepository();
    const eventId = randomUUID();
    let prepared: PreparedCreateEvent | undefined;
    return this.execute(
      request,
      tenantId,
      eventId,
      this.dependencies.applicationName ?? `campushub-event-${eventId}`,
      async (transaction) => {
        const result = await repository.prepareCreateEventInTransaction(transaction, tenantId, eventId, input);
        if (result === null) return "NOT_READY";
        prepared = result;
        return true;
      },
      (transaction, _actor, databaseTime) => prepared === undefined
        ? Promise.resolve({ ok: false as const, error: "PERSISTENCE_FAILED" as const })
        : repository.createEventInTransaction(transaction, tenantId, eventId, input, prepared, databaseTime),
      "created",
    );
  }

  /** Narrow engineering Publisher route; the general management API is
   * unchanged and remains unmounted for publication/cancellation. */
  public async createOrdinaryDraft(request:EventManagementAuthorizationRequest,tenantId:string,input:unknown):Promise<EventMutationResult>{
    const draft=parseOrdinaryEventDraft(input,false);
    return draft?this.createEvent(request,tenantId,draft):{ok:false,error:"NOT_READY"};
  }

  public async updateOrdinaryDraft(request:EventManagementAuthorizationRequest,tenantId:string,eventId:string,input:unknown):Promise<EventMutationResult>{
    const draft=parseOrdinaryEventDraft(input,true);
    return draft?this.updateEventInternal(request,tenantId,eventId,draft,true):{ok:false,error:"NOT_READY"};
  }

  public async updateEvent(
    request: EventManagementAuthorizationRequest,
    tenantId: string,
    eventId: string,
    input: UpdateEventInput,
  ): Promise<EventMutationResult> {
    return this.updateEventInternal(request,tenantId,eventId,input,false);
  }

  private async updateEventInternal(
    request: EventManagementAuthorizationRequest,
    tenantId: string,
    eventId: string,
    input: UpdateEventInput,
    ordinaryOnly:boolean,
  ): Promise<EventMutationResult> {
    const repository = this.dependencies.eventRepository ?? new DrizzleEventRepository();
    let prepared: PreparedEventMutation | undefined;
    return this.execute(
      request,
      tenantId,
      eventId,
      this.dependencies.applicationName ?? `campushub-event-${eventId}`,
      async (transaction) => {
        const result = await repository.prepareEventMutationInTransaction(transaction, tenantId, eventId, input.expectedVersion, "edit", input);
          if(ordinaryOnly&&typeof result!=="string"){
            const old=result.event;
            if(old.tenantId!==tenantId||old.id!==eventId||old.version!==input.expectedVersion||
              old.lifecycle!=="draft"||old.visibility!=="MEMBERS"||old.audienceMode!=="entire_tenant"||old.organiserId!==null||
              old.cancellationRetentionUntil!==null||result.currentAudience.tenantId!==tenantId||result.currentAudience.eventId!==eventId||
              result.currentAudience.mode!=="entire_tenant"||result.currentAudience.groups.length!==0||result.history.length!==0||
              result.audience.tenantId!==tenantId||result.audience.eventId!==eventId||result.audience.mode!=="entire_tenant"||result.audience.groups.length!==0)
              return "NOT_READY";
          }
        if (typeof result === "string") return result;
        prepared = result;
        return true;
      },
      (transaction, _actor, databaseTime) => prepared === undefined
        ? Promise.resolve({ ok: false as const, error: "PERSISTENCE_FAILED" as const })
        : repository.updateEventInTransaction(transaction, tenantId, eventId, input, prepared, databaseTime),
      "changed",
    );
  }

  /** Ordinary initial publication, only for the designated local fictional draft.
   * The existing canonical Event mutation transaction and audit remain in use. */
  public async publishOrdinaryDraft(request:EventManagementAuthorizationRequest,tenantId:string,value:unknown):Promise<EventMutationResult>{
    const target=parseOrdinaryEventPublishCommand(value);
    const exercise=localEventPublicationExercise();
    const plan=exercise?.plans.find(p=>p.tenantId===tenantId&&p.publisherId===request?.actor?.identitySubjectId&&
      p.publisherMembershipId===request?.actor?.membershipId&&p.eventId===target?.eventId);
    if(!target||!plan||!exercise)return {ok:false,error:"NOT_READY"};
    const {eventId,expectedVersion}=target,input={expectedVersion};
    const repository=this.dependencies.eventRepository??new DrizzleEventRepository();
    let prepared:PreparedEventMutation|undefined;
    return this.execute(request,tenantId,eventId,this.dependencies.applicationName??`campushub-event-${eventId}`,
      async transaction=>{
        const result=await repository.prepareEventMutationInTransaction(transaction,tenantId,eventId,expectedVersion,"publish");
        if(typeof result==="string")return result;
        const old=result.event;
        if(old.tenantId!==tenantId||old.id!==eventId||old.version!==expectedVersion||old.lifecycle!=="draft"||
           old.campusId!==plan.campusId||old.visibility!=="MEMBERS"||old.audienceMode!=="entire_tenant"||
           old.organiserId!==null||old.rsvpEnabled!==exercise.rsvpEnabled||old.cancellationRetentionUntil!==null||result.organiser!==null||
           result.history.length!==0||result.currentAudience.tenantId!==tenantId||result.currentAudience.eventId!==eventId||
           result.currentAudience.mode!=="entire_tenant"||result.currentAudience.groups.length!==0||
           result.audience.tenantId!==tenantId||result.audience.eventId!==eventId||
           result.audience.mode!=="entire_tenant"||result.audience.groups.length!==0||
           !parseOrdinaryEventDraft({title:old.title,description:old.description,venue:old.venue,startsAt:old.startsAt,endsAt:old.endsAt,
             campusId:old.campusId,organiserId:null,visibility:"MEMBERS",audienceMode:"entire_tenant",rsvpEnabled:exercise.rsvpEnabled,
             audience:{mode:"entire_tenant",groups:[]}},false))return "NOT_READY";
        prepared=result;
        return true;
      },
      async(transaction,_actor,databaseTime)=>{
        if(!prepared)return {ok:false,error:"PERSISTENCE_FAILED"};
        const old=prepared.event;
        if(old.startsAt.getTime()<=databaseTime.getTime()||(old.endsAt!==null&&old.endsAt.getTime()<=old.startsAt.getTime()))
          return {ok:false,error:"NOT_READY"};
        const published=await repository.publishEventInTransaction(transaction,tenantId,eventId,input,prepared,databaseTime);
        if(!published.ok)return published;
        const next=published.record.event,history=published.record.history;
        if(!published.changed||next.lifecycle!=="published"||next.version!==expectedVersion+1||
          next.tenantId!==old.tenantId||next.id!==old.id||next.campusId!==old.campusId||next.title!==old.title||
          next.description!==old.description||next.venue!==old.venue||next.startsAt.getTime()!==old.startsAt.getTime()||
          (next.endsAt?.getTime()??null)!==(old.endsAt?.getTime()??null)||next.organiserId!==null||next.rsvpEnabled!==exercise.rsvpEnabled||
          next.visibility!=="MEMBERS"||next.audienceMode!=="entire_tenant"||next.cancellationRetentionUntil!==null||
          history.length!==1||history[0]?.sequence!==1||history[0]?.fromLifecycle!=="draft"||
          history[0]?.toLifecycle!=="published"||history[0]?.eventVersion!==next.version)
          return {ok:false,error:"PERSISTENCE_FAILED"};
        return published;
      },"published");
  }

  /** Separate exact local attribution exercise. The ordinary no-organiser path is unchanged. */
  private attributionPlan(request:EventManagementAuthorizationRequest,tenantId:string,eventId:string):LocalEventAttributionPlan|undefined{
    return localEventAttributionFixture()?.plans.find(p=>p.tenantId===tenantId&&p.eventId===eventId&&
      p.publisherId===request?.actor?.identitySubjectId&&p.publisherMembershipId===request?.actor?.membershipId);
  }
  private attributionPrepared(prepared:PreparedEventMutation,plan:LocalEventAttributionPlan,version:number,wanted:string|null):boolean{
    const old=prepared.event;
    return old.id===plan.eventId&&old.tenantId===plan.tenantId&&old.version===version&&old.lifecycle==="draft"&&
      old.campusId===plan.campusId&&old.visibility==="MEMBERS"&&old.audienceMode==="entire_tenant"&&!old.rsvpEnabled&&
      (old.organiserId===null||old.organiserId===plan.organiserId)&&old.cancellationRetentionUntil===null&&prepared.history.length===0&&
      prepared.currentAudience.tenantId===plan.tenantId&&prepared.currentAudience.eventId===plan.eventId&&
      prepared.currentAudience.mode==="entire_tenant"&&prepared.currentAudience.groups.length===0&&
      prepared.audience.tenantId===plan.tenantId&&prepared.audience.eventId===plan.eventId&&
      prepared.audience.mode==="entire_tenant"&&prepared.audience.groups.length===0&&
      (wanted===null?prepared.organiser===null:prepared.organiser?.id===wanted&&prepared.organiser.tenantId===plan.tenantId);
  }
  private sameAttributionFields(old:PreparedEventMutation["event"],next:Pick<UpdateEventInput,"title"|"description"|"venue"|"startsAt"|"endsAt"|"campusId">):boolean{
    return old.title===next.title&&old.description===next.description&&old.venue===next.venue&&
      old.startsAt.getTime()===next.startsAt.getTime()&&(old.endsAt?.getTime()??null)===(next.endsAt?.getTime()??null)&&old.campusId===next.campusId;
  }
  public async saveOrdinaryAttribution(request:EventManagementAuthorizationRequest,tenantId:string,eventId:string,value:unknown):Promise<EventMutationResult>{
    const plan=this.attributionPlan(request,tenantId,eventId);
    if(!plan||!value||typeof value!=="object"||Array.isArray(value))return {ok:false,error:"NOT_READY"};
    const raw=value as Record<string,unknown>,wanted=raw.organiserId;
    if(wanted!==null&&wanted!==plan.organiserId)return {ok:false,error:"NOT_READY"};
    const draft=parseOrdinaryEventDraft({...raw,organiserId:null},true);
    if(!draft||draft.campusId!==plan.campusId||draft.rsvpEnabled||draft.expectedVersion>=2147483647)return {ok:false,error:"NOT_READY"};
    const input:UpdateEventInput={...draft,organiserId:wanted};
    const repository=this.dependencies.eventRepository??new DrizzleEventRepository();
    let prepared:PreparedEventMutation|undefined;
    return this.execute(request,tenantId,eventId,this.dependencies.applicationName??`campushub-event-${eventId}`,async transaction=>{
      const result=await repository.prepareEventMutationInTransaction(transaction,tenantId,eventId,input.expectedVersion,"edit",input);
      if(typeof result==="string")return result;
      if(!this.attributionPrepared(result,plan,input.expectedVersion,wanted)||!this.sameAttributionFields(result.event,input))return "NOT_READY";
      prepared=result;return true;
    },async(transaction,_actor,databaseTime)=>{
      if(!prepared||prepared.event.startsAt.getTime()<=databaseTime.getTime())return {ok:false,error:"NOT_READY"};
      const old=prepared.event,changed=old.organiserId!==wanted;
      const result=await repository.updateEventInTransaction(transaction,tenantId,eventId,input,prepared,databaseTime);
      if(!result.ok)return result;
      const next=result.record.event;
      if(result.changed!==changed||next.version!==old.version+(changed?1:0)||!this.sameAttributionFields(old,next)||
        next.id!==old.id||next.tenantId!==old.tenantId||next.lifecycle!=="draft"||next.organiserId!==wanted||
        next.rsvpEnabled||next.visibility!=="MEMBERS"||next.audienceMode!=="entire_tenant"||next.cancellationRetentionUntil!==null||
        result.record.history.length!==0||
        (wanted===null?result.record.organiser!==null:result.record.organiser?.id!==wanted||result.record.organiser.tenantId!==tenantId))
        return {ok:false,error:"PERSISTENCE_FAILED"};
      return result;
    },"changed");
  }
  public async publishOrdinaryAttributedDraft(request:EventManagementAuthorizationRequest,tenantId:string,value:unknown):Promise<EventMutationResult>{
    const target=parseOrdinaryEventPublishCommand(value);
    const plan=target&&this.attributionPlan(request,tenantId,target.eventId);
    if(!target||!plan)return {ok:false,error:"NOT_READY"};
    const {eventId,expectedVersion}=target,input={expectedVersion};
    const repository=this.dependencies.eventRepository??new DrizzleEventRepository();
    let prepared:PreparedEventMutation|undefined;
    return this.execute(request,tenantId,eventId,this.dependencies.applicationName??`campushub-event-${eventId}`,async transaction=>{
      const result=await repository.prepareEventMutationInTransaction(transaction,tenantId,eventId,expectedVersion,"publish");
      if(typeof result==="string")return result;
      const old=result.event;
      if(!this.attributionPrepared(result,plan,expectedVersion,plan.organiserId)||old.organiserId!==plan.organiserId||
        !parseOrdinaryEventDraft({title:old.title,description:old.description,venue:old.venue,startsAt:old.startsAt,endsAt:old.endsAt,
          campusId:old.campusId,organiserId:null,visibility:"MEMBERS",audienceMode:"entire_tenant",rsvpEnabled:false,audience:{mode:"entire_tenant",groups:[]}},false))
        return "NOT_READY";
      prepared=result;return true;
    },async(transaction,_actor,databaseTime)=>{
      if(!prepared||prepared.event.startsAt.getTime()<=databaseTime.getTime())return {ok:false,error:"NOT_READY"};
      const old=prepared.event,result=await repository.publishEventInTransaction(transaction,tenantId,eventId,input,prepared,databaseTime);
      if(!result.ok)return result;
      const next=result.record.event,history=result.record.history;
      if(!result.changed||next.version!==expectedVersion+1||next.lifecycle!=="published"||!this.sameAttributionFields(old,next)||
        next.id!==old.id||next.tenantId!==old.tenantId||next.organiserId!==plan.organiserId||result.record.organiser?.id!==plan.organiserId||
        result.record.organiser.tenantId!==tenantId||next.rsvpEnabled||next.visibility!=="MEMBERS"||next.audienceMode!=="entire_tenant"||
        next.cancellationRetentionUntil!==null||history.length!==1||history[0]?.sequence!==1||history[0]?.eventVersion!==next.version||
        history[0]?.fromLifecycle!=="draft"||history[0]?.toLifecycle!=="published")return {ok:false,error:"PERSISTENCE_FAILED"};
      return result;
    },"published");
  }

  public async publishEvent(
    request: EventManagementAuthorizationRequest,
    tenantId: string,
    eventId: string,
    input: PublishEventInput,
  ): Promise<EventMutationResult> {
    const repository = this.dependencies.eventRepository ?? new DrizzleEventRepository();
    let prepared: PreparedEventMutation | undefined;
    return this.execute(
      request,
      tenantId,
      eventId,
      this.dependencies.applicationName ?? `campushub-event-${eventId}`,
      async (transaction) => {
        const result = await repository.prepareEventMutationInTransaction(transaction, tenantId, eventId, input.expectedVersion, "publish");
        if (typeof result === "string") return result;
        prepared = result;
        return true;
      },
      (transaction, _actor, databaseTime) => prepared === undefined
        ? Promise.resolve({ ok: false as const, error: "PERSISTENCE_FAILED" as const })
        : repository.publishEventInTransaction(transaction, tenantId, eventId, input, prepared, databaseTime),
      "published",
    );
  }

  /** Exact ordinary first fictional postponement plus durable preference-aware in-app intent. */
  public async postponeOrdinaryLocalEvent(request:EventManagementAuthorizationRequest,tenantId:string,value:unknown):Promise<EventMutationResult>{
    const command=parseOrdinaryEventPostponeCommand(value);
    const reliability=localEventChangeReliabilityFixture();
    const plan=command&&(localEventChangeFixture()??reliability)?.plans.find(p=>p.tenantId===tenantId&&p.eventId===command.eventId&&
      p.publisherId===request?.actor?.identitySubjectId&&p.publisherMembershipId===request?.actor?.membershipId);
    if(!command||!plan)return {ok:false,error:"NOT_READY"};
    const {eventId,expectedVersion,startsAt,endsAt,reason}=command,input={expectedVersion,startsAt,endsAt,reason};
    const repository=this.dependencies.eventRepository??new DrizzleEventRepository();
    let prepared:PreparedEventMutation|undefined;
    return this.execute(request,tenantId,eventId,this.dependencies.applicationName??`campushub-event-${eventId}`,async transaction=>{
      const result=await repository.prepareEventMutationInTransaction(transaction,tenantId,eventId,expectedVersion,"postpone",input);
      if(typeof result==="string")return result;
      const old=result.event;
      if(old.id!==plan.eventId||old.tenantId!==plan.tenantId||old.version!==expectedVersion||old.lifecycle!=="published"||
        old.campusId!==plan.campusId||old.organiserId!==null||result.organiser!==null||!old.rsvpEnabled||
        old.visibility!=="MEMBERS"||old.audienceMode!=="entire_tenant"||old.cancellationRetentionUntil!==null||
        result.currentAudience.tenantId!==tenantId||result.currentAudience.eventId!==eventId||result.currentAudience.mode!=="entire_tenant"||
        result.currentAudience.groups.length!==0||result.audience.groups.length!==0||result.audience.mode!=="entire_tenant"||
        result.history.length!==1||result.history[0]?.fromLifecycle!=="draft"||result.history[0]?.toLifecycle!=="published"||
        result.hasCommittedPostponement||startsAt.getTime()<=old.startsAt.getTime())return "NOT_READY";
      prepared=result;return true;
    },async(transaction,_actor,databaseTime)=>{
      if(!prepared||prepared.event.startsAt.getTime()<=databaseTime.getTime()||startsAt.getTime()<=databaseTime.getTime())return {ok:false,error:"NOT_READY"};
      const recipients=await localChangeRecipients(transaction,plan);if(!recipients)return {ok:false,error:"NOT_READY"};
      const old=prepared.event,result=await repository.postponeEventInTransaction(transaction,tenantId,eventId,input,prepared,databaseTime);
      if(!result.ok)return result;
      const next=result.record.event,history=result.record.history,latest=history.at(-1);
      if(!result.changed||next.lifecycle!=="postponed"||next.version!==expectedVersion+1||
        next.id!==old.id||next.tenantId!==old.tenantId||next.title!==old.title||next.description!==old.description||next.venue!==old.venue||next.campusId!==old.campusId||
        next.startsAt.getTime()!==startsAt.getTime()||(next.endsAt?.getTime()??null)!==(endsAt?.getTime()??null)||
        next.organiserId!==null||!next.rsvpEnabled||next.visibility!==old.visibility||next.audienceMode!==old.audienceMode||next.cancellationRetentionUntil!==null||
        history.length!==2||latest?.fromLifecycle!=="published"||latest.toLifecycle!=="postponed"||
        latest.eventVersion!==next.version||latest.reason!==reason||latest.postponedFromStartsAt?.getTime()!==old.startsAt.getTime())return {ok:false,error:"PERSISTENCE_FAILED"};
      if(reliability)await storeLocalReliabilityIntent(transaction,plan,next.version,databaseTime,recipients);
      else await storeLocalChangeIntent(transaction,plan,next.version,databaseTime,recipients);
      return result;
    },"postponed");
  }

  public async postponeEvent(
    request: EventManagementAuthorizationRequest,
    tenantId: string,
    eventId: string,
    input: PostponeEventInput,
  ): Promise<EventMutationResult> {
    const repository = this.dependencies.eventRepository ?? new DrizzleEventRepository();
    let prepared: PreparedEventMutation | undefined;
    return this.execute(
      request,
      tenantId,
      eventId,
      this.dependencies.applicationName ?? `campushub-event-${eventId}`,
      async (transaction) => {
        const result = await repository.prepareEventMutationInTransaction(transaction, tenantId, eventId, input.expectedVersion, "postpone", input);
        if (typeof result === "string") return result;
        prepared = result;
        return true;
      },
      (transaction, _actor, databaseTime) => prepared === undefined
        ? Promise.resolve({ ok: false as const, error: "PERSISTENCE_FAILED" as const })
        : repository.postponeEventInTransaction(transaction, tenantId, eventId, input, prepared, databaseTime),
      "postponed",
    );
  }

  public async republishEvent(
    request: EventManagementAuthorizationRequest,
    tenantId: string,
    eventId: string,
    input: RepublishEventInput,
  ): Promise<EventMutationResult> {
    const repository = this.dependencies.eventRepository ?? new DrizzleEventRepository();
    let prepared: PreparedEventMutation | undefined;
    return this.execute(
      request,
      tenantId,
      eventId,
      this.dependencies.applicationName ?? `campushub-event-${eventId}`,
      async (transaction) => {
        const result = await repository.prepareEventMutationInTransaction(transaction, tenantId, eventId, input.expectedVersion, "republish", input);
        if (typeof result === "string") return result;
        prepared = result;
        return true;
      },
      (transaction, _actor, databaseTime) => prepared === undefined
        ? Promise.resolve({ ok: false as const, error: "PERSISTENCE_FAILED" as const })
        : repository.republishEventInTransaction(transaction, tenantId, eventId, input, prepared, databaseTime),
      "republished",
    );
  }

  /** Exact ordinary fictional cancellation with mandatory durable channel obligations.
   * The original generic lifecycle executor and its authority remain unchanged. */
  public async cancelOrdinaryLocalEvent(request:EventManagementAuthorizationRequest,tenantId:string,value:unknown):Promise<EventMutationResult>{
    const command=parseOrdinaryEventCancelCommand(value);
    const plan=command&&localEventCancelFixture()?.plans.find(p=>p.tenantId===tenantId&&p.eventId===command.eventId&&
      p.publisherId===request?.actor?.identitySubjectId&&p.publisherMembershipId===request?.actor?.membershipId);
    if(!command||!plan)return {ok:false,error:"NOT_READY"};
    const {eventId,expectedVersion,reason}=command,input={expectedVersion,reason};
    const repository=this.dependencies.eventRepository??new DrizzleEventRepository();
    let prepared:PreparedEventMutation|undefined;
    return this.execute(request,tenantId,eventId,this.dependencies.applicationName??`campushub-event-${eventId}`,async transaction=>{
      const result=await repository.prepareEventMutationInTransaction(transaction,tenantId,eventId,expectedVersion,"cancel",input);
      if(typeof result==="string")return result;
      const old=result.event;
      if(old.id!==plan.eventId||old.tenantId!==plan.tenantId||old.version!==expectedVersion||old.lifecycle!=="published"||
        old.campusId!==plan.campusId||old.organiserId!==null||result.organiser!==null||!old.rsvpEnabled||
        old.visibility!=="MEMBERS"||old.audienceMode!=="entire_tenant"||old.cancellationRetentionUntil!==null||
        result.currentAudience.tenantId!==tenantId||result.currentAudience.eventId!==eventId||result.currentAudience.mode!=="entire_tenant"||
        result.currentAudience.groups.length!==0||result.audience.groups.length!==0||result.audience.mode!=="entire_tenant"||
        result.history.length!==1||result.history[0]?.fromLifecycle!=="draft"||result.history[0]?.toLifecycle!=="published"||
        result.hasCommittedPostponement)return "NOT_READY";
      prepared=result;return true;
    },async(transaction,_actor,databaseTime)=>{
      if(!prepared||prepared.event.startsAt.getTime()<=databaseTime.getTime())return {ok:false,error:"NOT_READY"};
      const recipients=await localCancellationRecipients(transaction,plan);
      if(!recipients)return {ok:false,error:"NOT_READY"};
      const old=prepared.event,cancelled=await repository.cancelEventInTransaction(transaction,tenantId,eventId,input,prepared,databaseTime);
      if(!cancelled.ok)return cancelled;
      const next=cancelled.record.event,history=cancelled.record.history,latest=history.at(-1);
      if(!cancelled.changed||next.lifecycle!=="cancelled"||next.version!==expectedVersion+1||
        next.id!==old.id||next.tenantId!==old.tenantId||!this.sameAttributionFields(old,next)||
        next.organiserId!==null||!next.rsvpEnabled||next.visibility!==old.visibility||next.audienceMode!==old.audienceMode||
        next.cancellationRetentionUntil?.getTime()!==(old.endsAt??old.startsAt).getTime()||
        history.length!==2||latest?.fromLifecycle!=="published"||latest.toLifecycle!=="cancelled"||
        latest.eventVersion!==next.version||latest.reason!==reason)return {ok:false,error:"PERSISTENCE_FAILED"};
      await storeLocalCancellationIntent(transaction,plan,next.version,databaseTime,recipients);
      return cancelled;
    },"cancelled");
  }

  public async cancelEvent(
    request: EventManagementAuthorizationRequest,
    tenantId: string,
    eventId: string,
    input: CancelEventInput,
  ): Promise<EventMutationResult> {
    const repository = this.dependencies.eventRepository ?? new DrizzleEventRepository();
    let prepared: PreparedEventMutation | undefined;
    return this.execute(
      request,
      tenantId,
      eventId,
      this.dependencies.applicationName ?? `campushub-event-${eventId}`,
      async (transaction) => {
        const result = await repository.prepareEventMutationInTransaction(transaction, tenantId, eventId, input.expectedVersion, "cancel", input);
        if (typeof result === "string") return result;
        prepared = result;
        return true;
      },
      (transaction, _actor, databaseTime) => prepared === undefined
        ? Promise.resolve({ ok: false as const, error: "PERSISTENCE_FAILED" as const })
        : repository.cancelEventInTransaction(transaction, tenantId, eventId, input, prepared, databaseTime),
      "cancelled",
    );
  }
}
