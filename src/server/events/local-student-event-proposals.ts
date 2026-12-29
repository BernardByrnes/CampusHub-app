import "server-only";

import { sql, type SQL } from "drizzle-orm";
import { CAPABILITIES } from "@/domain/authorization/capability";
import { assuranceAtLeast } from "@/domain/authorization/assurance-level";
import type { EventManagementAuthorizationRequest } from "@/application/events/manage-events";
import { isUuid } from "@/domain/identifiers/uuid";
import { EVENT_NO_END_HOURS } from "@/domain/events/events";
import { proposalCategory, type EventCategory, type ProposalCommand, type ProposalFields, type ProposalStatus } from "@/domain/events/student-event-proposal";
import { getAuth, readCurrentMfaSession } from "@/server/auth/auth";
import { PostgresAuthorizedEventManagementExecutor } from "@/server/authorization/postgres-authorized-events";
import { PostgresCapabilityAuthorizer } from "@/server/authorization/postgres-capability-authorizer";
import { PostgresPrivilegedMutationAuthority } from "@/server/authorization/postgres-privileged-mutation-authority";
import { createRequestContextResolver } from "@/server/context/create-request-context-resolver";
import { db, type CampusHubDatabase } from "@/server/db/client";
import { DrizzleAuditEventRepository } from "@/server/repositories/audit-event-repository";
import { DrizzleTenantRepository } from "@/server/repositories/tenant-repository";
import { DrizzleMembershipRepository } from "@/server/repositories/membership-repository";
import { DrizzleGuildTermRepository } from "@/server/repositories/guild-term-repository";
import { DrizzleRoleGrantRepository } from "@/server/repositories/role-grant-repository";
import { EnvironmentAuditIntegrityKeyProvider } from "@/domain/audit/audit-integrity-key-provider";
import { localStudentEventProposalMode } from "./local-student-event-proposal-mode";
import { appendLocalProposalEventNotices } from "@/server/notifications/local-proposal-event-notices";

type Tx = Parameters<Parameters<CampusHubDatabase["transaction"]>[0]>[0];
type Reader = Pick<CampusHubDatabase, "execute">;
type Mode = NonNullable<ReturnType<typeof localStudentEventProposalMode>>;
type Role = "student" | "publisher";
type Scope = Readonly<{
  mode: Mode; tenantId: string; slug: string; subject: string; member: string; session: string;
  request: EventManagementAuthorizationRequest | null;
}>;
type CampusChoice = Readonly<{ id: string; label: string }>;
type ProposalRow = {
  id: string; campus_id: string; category: EventCategory; custom_category: string | null;
  title: string; description: string; venue: string; starts_at: Date; ends_at: Date | null;
  rsvp_enabled: boolean; state: ProposalStatus; version: number; review_note: string | null;
  event_id: string | null; change_request: string | null; event_lifecycle: string | null; event_version: number | null;
  event_starts_at: Date | null; event_ends_at: Date | null; event_completed: boolean | null;
};
type ProposalSqlRow = Omit<ProposalRow,"starts_at"|"ends_at"|"event_starts_at"|"event_ends_at"> & {
  starts_at:number; ends_at:number|null; event_starts_at:number|null; event_ends_at:number|null;
};
export type ProposalView = Readonly<{
  id: string; campusId: string; category: EventCategory; customCategory: string | null; title: string;
  description: string; venue: string; startsAt: string; endsAt: string | null;
  rsvpEnabled: boolean; state: ProposalStatus; version: number; reviewNote: string | null;
  eventId: string | null; changeRequest: string | null; eventLifecycle: string | null; eventCompleted:boolean;
}>;
export type ProposalWorkspace = Readonly<{
  name: string; timeZone:string; campuses: readonly CampusChoice[]; items: readonly ProposalView[]; next: string | null;
}>;
export type ProposalResult = "submitted" | "saved" | "published" | "declined" | "withdrawn" | "change_requested" |
  "cancelled" | "rescheduled" | "unavailable" | "stale" | "invalid" | "pending_limit" | "failed";

const pageSize = 20;
const staleProposalError = "Local proposal clock or version changed";

async function resolveScope(headers: Headers, slug: string, role: Role, fromAction: boolean): Promise<Scope | null> {
  const mode = localStudentEventProposalMode();
  if (!mode || headers.get("host") !== new URL(mode.origin).host || (fromAction && headers.get("origin") !== mode.origin)) return null;
  const plan = mode.plans.find(p => p.tenantSlug === slug);
  if (!plan) return null;
  const auth = getAuth();
  const session = await auth?.api.getSession({ headers, query: { disableCookieCache: true } });
  if (!session?.user.emailVerified || !session.session.id) return null;
  const subject = session.user.id;
  const result = await createRequestContextResolver().resolve({ identitySubjectId: subject }, { slug });
  if (!result.resolved) return null;
  const c = result.context;
  if (c.identitySubjectId !== subject || c.tenantId !== plan.tenantId || c.tenantStatus !== "active" ||
      c.membershipStatus !== "verified" || !assuranceAtLeast(c.assuranceLevel,"L2")) return null;
  let request: EventManagementAuthorizationRequest | null = null;
  if (role === "publisher") {
    const mfa = await readCurrentMfaSession(headers);
    if (!mfa || mfa.identitySubjectId !== subject || mfa.sessionId !== session.session.id) return null;
    request = {
      actor: { identitySubjectId: subject, tenantId: c.tenantId, membershipId: c.membershipId },
      context: { tenantStatus: c.tenantStatus, membershipStatus: c.membershipStatus, assuranceLevel: c.assuranceLevel },
      capability: CAPABILITIES.EVENT_MANAGE, scope: { tenantId: c.tenantId, module: "event", resource: "event" },
      mfaSessionReference: mfa,
    };
  }
  return { mode, tenantId: c.tenantId, slug, subject, member: c.membershipId, session: session.session.id, request };
}

async function isOwnedDatabase(r: Reader, mode: Mode) {
  const { rows } = await r.execute<{ db: string; current_login: string; session_login: string }>(sql`
    select current_database() db, current_user current_login, session_user session_login
  `);
  return rows.length === 1 && rows[0].db === mode.database && rows[0].current_login === mode.role && rows[0].session_login === mode.role;
}

async function lockStudentScope(tx: Tx, s: Scope) {
  // Match canonical tenant / module / membership / auth lock order and bind the
  // exact still-active provider session again immediately before the write.
  if ((await tx.execute(sql`select id from tenants where id=${s.tenantId}::uuid and slug=${s.slug} and status='active' for update`)).rows.length !== 1) return false;
  if ((await tx.execute(sql`select tenant_id from tenant_module_states where tenant_id=${s.tenantId}::uuid and module='event' and enabled and version>0 for share`)).rows.length !== 1) return false;
  if ((await tx.execute(sql`select id from memberships where tenant_id=${s.tenantId}::uuid and id=${s.member}::uuid
      and identity_subject_id=${s.subject} and lifecycle='verified' and assurance_level in ('L2','L3') for share`)).rows.length !== 1) return false;
  if ((await tx.execute(sql`select id from auth_users where id=${s.subject} and email_verified for share`)).rows.length !== 1) return false;
  return (await tx.execute(sql`select id from auth_sessions where id=${s.session} and user_id=${s.subject} and expires_at>clock_timestamp() for share`)).rows.length === 1;
}

function publisherAuthority<T>(tx: Tx, request: EventManagementAuthorizationRequest, guardedMutation: (time: Date) => Promise<T>) {
  return new PostgresPrivilegedMutationAuthority().run<T>(tx, {
    request, capability: CAPABILITIES.EVENT_MANAGE, moduleScope: "event", resource: "event", mfaSessionReference: request.mfaSessionReference,
    prepareResource: async () => true,
    guardedMutation: ({ databaseTime }) => guardedMutation(databaseTime),
  });
}

function visible(s: Scope, role: Role): SQL {
  return sql`p.tenant_id=${s.tenantId}::uuid ${role === "student" ? sql`and p.proposer_id=${s.member}::uuid` : sql``}`;
}

// Drizzle's raw PostgreSQL executor preserves timestamp fields as text.
 // Explicit numeric epoch milliseconds keep the adapter independent of
 // the server's timezone/DateStyle and preserve date/date-or-none contracts.
function eventClock(value:number) {
  const date=new Date(value);
  if(!Number.isSafeInteger(value)||!Number.isFinite(date.getTime()))throw Error("Invalid local event clock");
  return date;
}
function mapLocalProposal(row:ProposalSqlRow):ProposalRow {
  return {...row,starts_at:eventClock(row.starts_at),ends_at:row.ends_at===null?null:eventClock(row.ends_at),
    event_starts_at:row.event_starts_at===null?null:eventClock(row.event_starts_at),
    event_ends_at:row.event_ends_at===null?null:eventClock(row.event_ends_at)};
}
function proposalDates(){
  return sql`trunc(extract(epoch from p.starts_at)*1000)::float8 starts_at,
    trunc(extract(epoch from p.ends_at)*1000)::float8 ends_at`;
}
function canonicalDates(){
  return sql`trunc(extract(epoch from e.starts_at)*1000)::float8 event_starts_at,
    trunc(extract(epoch from e.ends_at)*1000)::float8 event_ends_at`;
}

function projection(row: ProposalRow): ProposalView {
  const end=row.event_starts_at ? row.event_ends_at : row.ends_at;
  return {
    id:row.id,campusId:row.campus_id,category:row.category,customCategory:row.custom_category,title:row.title,
    description:row.description,venue:row.venue,startsAt:(row.event_starts_at??row.starts_at).toISOString(),endsAt:end?.toISOString()??null,
    rsvpEnabled:row.rsvp_enabled,state:row.state,version:row.version,reviewNote:row.review_note,eventId:row.event_id,
    changeRequest:row.change_request,eventLifecycle:row.event_lifecycle,eventCompleted:row.event_completed===true,
  };
}

export async function readLocalEventProposals(
  headers: Headers, slug: string, role: Role, id?: string, after?: string,
): Promise<ProposalWorkspace | null> {
  if ((id !== undefined && !isUuid(id)) || (after !== undefined && (!isUuid(after) || id !== undefined))) return null;
  try {
    const scope = await resolveScope(headers, slug, role, false);
    if (!scope) return null;
    return await db.transaction(async tx => {
      if (!await isOwnedDatabase(tx, scope.mode)) return null;
      const load = async () => {
        const t = (await tx.execute<{ name:string; timezone:string }>(sql`
          select display_name name,timezone from tenants where id=${scope.tenantId}::uuid and slug=${slug} and status='active'
        `)).rows;
        const c = (await tx.execute<CampusChoice>(sql`
          select id,label from campuses where tenant_id=${scope.tenantId}::uuid and status='active' order by label,id limit 101
        `)).rows;
        if (t.length !== 1 || c.length > 100) return null;
        const base = visible(scope, role);
        const cursor = after ? sql`and (p.created_at,p.id)<(
          select p.created_at,p.id from local_student_event_proposals p where ${base} and p.id=${after}::uuid
        )` : sql``;
        const { rows } = await tx.execute<ProposalSqlRow>(sql`
          select p.id,p.campus_id,p.category,p.custom_category,p.title,p.description,p.venue,${proposalDates()},
            p.rsvp_enabled,p.state,p.version,p.review_note,p.event_id,p.change_request,e.lifecycle event_lifecycle,e.version event_version,
              ${canonicalDates()},
              (coalesce(e.ends_at,e.starts_at+make_interval(hours=>${EVENT_NO_END_HOURS}::int))<=statement_timestamp()) event_completed
          from local_student_event_proposals p
          left join events e on e.tenant_id=p.tenant_id and e.id=p.event_id
          where ${base} ${id ? sql`and p.id=${id}::uuid` : sql``} ${cursor}
          order by p.created_at desc,p.id desc limit ${id ? 1 : pageSize + 1}
        `);
        if (id && rows.length !== 1 || after && !rows.length) return null;
        const items = rows.slice(0,pageSize).map(mapLocalProposal).map(projection);
        return { name:t[0].name,timeZone:t[0].timezone,campuses:c,items,next:rows.length>pageSize?items.at(-1)?.id??null:null };
      };
      if (scope.request) {
        const result = await publisherAuthority(tx, scope.request, load);
        return result.ok ? result.value : null;
      }
      if (!await lockStudentScope(tx, scope)) return null;
      return load();
    });
  } catch { return null; }
}

function submittedFields(fields: ProposalFields) {
  return {
    title:fields.draft.title,description:fields.draft.description,venue:fields.draft.venue,
    starts:fields.draft.startsAt.toISOString(),ends:fields.draft.endsAt?.toISOString()??null,
    campus:fields.draft.campusId,rsvp:fields.draft.rsvpEnabled,category:fields.category,custom:fields.customCategory,
  };
}

function eventExecutor(tx: Tx) {
  return new PostgresAuthorizedEventManagementExecutor({
    database:tx,
    authorizer:new PostgresCapabilityAuthorizer({tenants:new DrizzleTenantRepository(),memberships:new DrizzleMembershipRepository(),
      guildTerms:new DrizzleGuildTermRepository(),roleGrants:new DrizzleRoleGrantRepository()}),
    auditEvents:new DrizzleAuditEventRepository({database:db,keyProvider:new EnvironmentAuditIntegrityKeyProvider()}),
  });
}

async function addHistory(tx: Tx, s: Scope, id: string, version: number, operation: ProposalCommand["operation"], time: Date) {
  const q = await tx.execute(sql`insert into local_student_event_proposal_history
    (tenant_id,proposal_id,version,actor_id,operation,occurred_at)
    values (${s.tenantId}::uuid,${id}::uuid,${version},${s.member}::uuid,${operation},${time.toISOString()}::timestamptz)`);
  if (q.rowCount !== 1) throw Error("Local proposal audit write unavailable");
}

async function activeCampus(tx: Tx, s: Scope, campus: string) {
  return (await tx.execute(sql`select id from campuses where tenant_id=${s.tenantId}::uuid and id=${campus}::uuid and status='active' for share`)).rows.length === 1;
}

async function mutate(tx: Tx, s: Scope, role: Role, id: string, command: ProposalCommand, time: Date): Promise<ProposalResult> {
  const now = time.toISOString();
  const base = visible(s, role);
  if (command.operation === "submit") {
    if (!await activeCampus(tx,s,command.fields.draft.campusId) || command.fields.draft.startsAt <= time) return "invalid";
    const existing = await tx.execute(sql`select id from local_student_event_proposals p where p.tenant_id=${s.tenantId}::uuid
      and p.proposer_id=${s.member}::uuid and p.id=${id}::uuid`);
    if (existing.rows.length === 1) return "submitted";
    const pending = await tx.execute(sql`select id from local_student_event_proposals p where p.tenant_id=${s.tenantId}::uuid
      and p.proposer_id=${s.member}::uuid and p.state='submitted' limit 5`);
    if (pending.rows.length >= 5) return "pending_limit";
    const v = submittedFields(command.fields);
    const q = await tx.execute(sql`insert into local_student_event_proposals
      (tenant_id,id,proposer_id,campus_id,category,custom_category,title,description,venue,starts_at,ends_at,rsvp_enabled,state,version,created_at,updated_at)
      values (${s.tenantId}::uuid,${id}::uuid,${s.member}::uuid,${v.campus}::uuid,${v.category},${v.custom},${v.title},
      ${v.description},${v.venue},${v.starts}::timestamptz,${v.ends}::timestamptz,${v.rsvp},'submitted',1,${now}::timestamptz,${now}::timestamptz)`);
    if (q.rowCount !== 1) throw Error("Local proposal write unavailable");
    await addHistory(tx,s,id,1,"submit",time);
    return "submitted";
  }
  const { rows } = await tx.execute<ProposalSqlRow>(sql`
    select p.id,p.campus_id,p.category,p.custom_category,p.title,p.description,p.venue,${proposalDates()},p.rsvp_enabled,
      p.state,p.version,p.review_note,p.event_id,p.change_request,e.lifecycle event_lifecycle,e.version event_version,
              ${canonicalDates()},
              (coalesce(e.ends_at,e.starts_at+make_interval(hours=>${EVENT_NO_END_HOURS}::int))<=statement_timestamp()) event_completed
    from local_student_event_proposals p left join events e on e.tenant_id=p.tenant_id and e.id=p.event_id
    where ${base} and p.id=${id}::uuid for update of p
  `);
  const row = rows[0]?mapLocalProposal(rows[0]):null;
  if (!row || row.version !== command.version) return "stale";
  let outcome: ProposalResult, set: SQL;
  switch (command.operation) {
    case "withdraw":
      if (row.state !== "submitted") return "stale";
      outcome="withdrawn";set=sql`state='withdrawn'`;break;
    case "request_change":
      if (row.state!=="published" || !row.event_id || row.event_lifecycle==="cancelled" || row.change_request) return "stale";
      outcome="change_requested";set=sql`change_request=${command.reason}`;break;
    case "edit": {
      if (row.state !== "submitted") return "stale";
      if (!await activeCampus(tx,s,command.fields.draft.campusId) || command.fields.draft.startsAt <= time) return "invalid";
      const v=submittedFields(command.fields);
      outcome="saved";set=sql`campus_id=${v.campus}::uuid,category=${v.category},custom_category=${v.custom},title=${v.title},
        description=${v.description},venue=${v.venue},starts_at=${v.starts}::timestamptz,ends_at=${v.ends}::timestamptz,rsvp_enabled=${v.rsvp},
        review_note=${command.reason}`;break;
    }
    case "decline":
      if(row.state!=="submitted")return "stale";
      outcome="declined";set=sql`state='declined',review_note=${command.reason}`;break;
    case "publish": {
      if(!s.request||row.state!=="submitted"||row.event_id||row.starts_at<=time||!proposalCategory(row.category)||
         !await activeCampus(tx,s,row.campus_id))return "stale";
      // Both canonical writes and their typed audits are nested savepoints of the
      // same transaction as the locked proposal transition. Any failure rolls back all.
      const executor=eventExecutor(tx);
      const draft=await executor.createOrdinaryDraft(s.request,s.tenantId,{title:row.title,description:row.description,
        venue:row.venue,startsAt:row.starts_at,endsAt:row.ends_at,campusId:row.campus_id,organiserId:null,
        visibility:"MEMBERS",audienceMode:"entire_tenant",rsvpEnabled:row.rsvp_enabled,audience:{mode:"entire_tenant",groups:[]}});
      if(!draft.ok)throw Error("Canonical event creation unavailable");
      const event=draft.record.event;
      const latest=(await tx.execute<{valid:boolean}>(sql`select ${row.starts_at.toISOString()}::timestamptz>clock_timestamp() valid`)).rows;
      if(latest[0]?.valid!==true)throw new Error(staleProposalError);
      const pub=await executor.publishEvent(s.request,s.tenantId,event.id,{expectedVersion:event.version});
      if(!pub.ok||!pub.changed||pub.record.event.id!==event.id||pub.record.event.lifecycle!=="published")throw Error("Canonical event publication unavailable");
      outcome="published";set=sql`state='published',event_id=${event.id}::uuid`;break;
    }
    case "cancel": {
      if(!s.request||row.state!=="published"||!row.event_id||row.event_lifecycle==="cancelled"||row.event_version===null)return "stale";
      const result=await eventExecutor(tx).cancelEvent(s.request,s.tenantId,row.event_id,{expectedVersion:row.event_version,reason:command.reason});
      if(!result.ok)return result.error==="PERSISTENCE_FAILED"?"failed":"stale";
      if(!result.changed||result.record.event.lifecycle!=="cancelled")throw Error("Canonical event cancellation unavailable");
      await appendLocalProposalEventNotices(tx,result.record.event,"event_cancelled");
      outcome="cancelled";set=sql`review_note=${command.reason},change_request=null`;break;
    }
    case "reschedule": {
      if(!s.request||row.state!=="published"||!row.event_id||row.event_version===null||row.event_lifecycle!=="published"||
        command.startsAt<=time||command.startsAt<=(row.event_starts_at??row.starts_at))return "stale";
      const executor=eventExecutor(tx);
      const result=await executor.postponeEvent(s.request,s.tenantId,row.event_id,{expectedVersion:row.event_version,
        startsAt:command.startsAt,endsAt:command.endsAt,reason:command.reason});
      if(!result.ok)return result.error==="PERSISTENCE_FAILED"?"failed":"stale";
      if(!result.changed||result.record.event.lifecycle!=="postponed")throw Error("Canonical event postponement unavailable");
      const current=(await tx.execute<{valid:boolean}>(sql`select ${command.startsAt.toISOString()}::timestamptz>clock_timestamp() valid`)).rows;
      if(current[0]?.valid!==true)throw new Error(staleProposalError);
      const reopened=await executor.republishEvent(s.request,s.tenantId,row.event_id,{expectedVersion:result.record.event.version});
      if(!reopened.ok||!reopened.changed||reopened.record.event.lifecycle!=="published")throw Error("Canonical event reopening unavailable");
      const n=reopened.record.event;
      await appendLocalProposalEventNotices(tx,n,"event_changed");
      outcome="rescheduled";set=sql`starts_at=${n.startsAt.toISOString()}::timestamptz,ends_at=${n.endsAt?.toISOString()??null}::timestamptz,
        review_note=${command.reason},change_request=null`;break;
    }
  }
  const changed=await tx.execute(sql`update local_student_event_proposals p set ${set},version=version+1,updated_at=${now}::timestamptz
    where ${base} and p.id=${id}::uuid and p.version=${command.version}`);
  if (changed.rowCount!==1) throw new Error(staleProposalError);
  await addHistory(tx,s,id,command.version+1,command.operation,time);
  return outcome;
}

export async function applyLocalEventProposal(
  headers: Headers, slug: string, role: Role, id: string, command: ProposalCommand | null, timeZone:string,
): Promise<ProposalResult> {
  if (!isUuid(id) || !command) return "invalid";
  const ops = role === "student" ? ["submit","withdraw","request_change"] : ["submit","edit","publish","decline","cancel","reschedule"];
  if (!ops.includes(command.operation)) return "unavailable";
  try {
    const s = await resolveScope(headers,slug,role,true);
    if (!s) return "unavailable";
    return await db.transaction(async tx => {
      if(!await isOwnedDatabase(tx,s.mode))return "unavailable";
      const mutateInTimeZone=async(time:Date)=>{
        const current=await tx.execute(sql`select id from tenants where id=${s.tenantId}::uuid and timezone=${timeZone} for share`);
        return current.rows.length===1?mutate(tx,s,role,id,command,time):"stale" as const;
      };
      if(s.request){
        const r=await publisherAuthority(tx,s.request,mutateInTimeZone);
        // Authority wrapper deliberately catches mutation failures. Throw here
        // so a later failed audit never commits a partially updated event.
        if(!r.ok){if(r.code==="PERSISTENCE_FAILED")throw Error("Local proposal transaction failed");return "unavailable";}
        return r.value;
      }
      if(!await lockStudentScope(tx,s))return "unavailable";
      const clock=(await tx.execute<{now_ms:number}>(sql`select trunc(extract(epoch from clock_timestamp())*1000)::float8 now_ms`)).rows[0]?.now_ms;
      if(clock===undefined)return "unavailable";
      return mutateInTimeZone(eventClock(clock));
    });
  }catch(error){return error instanceof Error && error.message===staleProposalError?"stale":"failed";}
}

export async function readLocalPublishedEventCategories(tenantId: string, ids: readonly string[]) {
  const mode=localStudentEventProposalMode();
  if(!mode||!mode.plans.some(plan=>plan.tenantId===tenantId)||!ids.length||ids.length>50||!ids.every(isUuid))return {};
  try{
    if(!await isOwnedDatabase(db,mode))return {};
    const {rows}=await db.execute<{event_id:string;category:unknown;custom_category:string|null}>(sql`
      select event_id,category,custom_category from local_student_event_proposals
      where tenant_id=${tenantId}::uuid and state='published' and event_id in (${sql.join(ids.map(id=>sql`${id}::uuid`),sql`,`)})
    `);
    return Object.fromEntries(rows.flatMap(row=>{
      const category=proposalCategory(row.category);
      return category?[[row.event_id,{category,customCategory:row.custom_category}]]:[];
    }));
  }catch{return {};}
}

export async function canReviewLocalEventProposals(headers: Headers, slug: string) {
  try {
    const scope = await resolveScope(headers, slug, "publisher", false);
    if (!scope?.request) return false;
    return await db.transaction(async tx => {
      if (!await isOwnedDatabase(tx,scope.mode)) return false;
      const result=await publisherAuthority(tx,scope.request!,async ()=>true);
      return result.ok;
    });
  } catch { return false; }
}
