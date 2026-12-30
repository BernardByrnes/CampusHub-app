import "server-only";

import { authorizeResourceReadBeforeAudience, isResourceReadViewer, RESOURCE_VISIBILITIES, type ResourceReadViewer } from "@/domain/authorization/resource-read-policy";
import type { ResolvedTenantReadFacts } from "@/domain/authorization/publication-read-contract";
import { isUuid } from "@/domain/identifiers/uuid";
import { NOTIFICATION_PAGE_SIZE } from "@/domain/notifications/local-notification-page";
import { authorizeEventDetailRead } from "@/domain/events/event-detail-read-policy";
import { isEventPast, type Event } from "@/domain/events/events";
import { matchesDiscoverEventSearch, normalizeDiscoverEventSearch } from "@/domain/events/event-discover-search";
import { isOrganiser } from "@/domain/organisers/organisers";
import type { EventRecord, DrizzleEventRepository, EventListOptions, EventDiscoverCursor } from "@/server/repositories/event-repository";
import type { DrizzleMembershipRepository } from "@/server/repositories/membership-repository";

export type EventReadProjection = Readonly<{
  id: string;
  tenantId: string;
  version: number;
  title: string;
  description: string;
  venue: string;
  startsAt: Date;
  endsAt: Date | null;
  campusId: string;
  organiserId: string | null;
  organiserName: string | null;
  visibility: Event["visibility"];
  rsvpEnabled: boolean;
  lifecycle: "published" | "postponed" | "cancelled";
  postponedFrom: Date | null;
  past: boolean;
}>;

export type EventReadInput = Readonly<{
  tenantId: string;
  eventId: string;
  viewer: ResourceReadViewer;
  tenantFacts: ResolvedTenantReadFacts;
  now: Date;
  surface?: "home" | "discover";
  includePast?: boolean;
}>;

export type EventReadResult =
  | Readonly<{ outcome: "FOUND"; event: EventReadProjection }>
  | Readonly<{ outcome: "NOT_FOUND" }>;

export type EventCollectionInput = Readonly<{
  tenantId: string;
  viewer: ResourceReadViewer;
  tenantFacts: ResolvedTenantReadFacts;
  now: Date;
  surface?: "home" | "discover";
  campusId?: string;
  visibility?: Event["visibility"];
  limit?: number;
  includePast?: boolean;
  pastOnly?: boolean;
  page?: Readonly<{afterId:string|null;beforeId?:string;searchQuery?:string}>;
}>;

export type EventCollectionResult =
  | Readonly<{ outcome: "OK"; items: readonly EventReadProjection[]; pagination?:Readonly<{nextAfterId:string|null;complete:boolean;previousBeforeId?:string}> }>
  | Readonly<{ outcome: "DENIED"; code: "INVALID_INPUT" | "NOT_FOUND" }>;

export type EventReadServiceDependencies = Readonly<{
  events: Pick<DrizzleEventRepository, "findEventByIdForTenant" | "listEventsForTenant"> &
    Partial<Pick<DrizzleEventRepository,"resolveDiscoverEventBoundaryForTenant"|"listDiscoverEventCandidatesForTenant"|"findNotificationEventSourcesForTenant">>;
  memberships: Pick<DrizzleMembershipRepository, "findMembershipAudienceFactsByIdForTenant">;
}>;

function project(record: EventRecord, now: Date): EventReadProjection | null {
  if (record.event.lifecycle === "draft" || (record.event.lifecycle === "cancelled" && record.event.cancellationRetentionUntil === null)) return null;
  if (record.event.organiserId === null) {
    if (record.organiser !== null) return null;
  } else if (
    record.organiser === null ||
    !isOrganiser(record.organiser) ||
    record.organiser.id !== record.event.organiserId ||
    record.organiser.tenantId !== record.event.tenantId
  ) {
    return null;
  }
  return {
    id: record.event.id,
    tenantId: record.event.tenantId,
    version: record.event.version,
    title: record.event.title,
    description: record.event.description,
    venue: record.event.venue,
    startsAt: record.event.startsAt,
    endsAt: record.event.endsAt,
    campusId: record.event.campusId,
    organiserId: record.event.organiserId,
    organiserName: record.organiser?.name ?? null,
    visibility: record.event.visibility,
    rsvpEnabled: record.event.rsvpEnabled,
    lifecycle: record.event.lifecycle,
    postponedFrom: record.event.lifecycle === "postponed"
      ? record.history.filter((row) => row.fromLifecycle === "published" && row.toLifecycle === "postponed").at(-1)?.postponedFromStartsAt ?? null
      : null,
    past: isEventPast(record.event, now),
  };
}

function viewerTenant(viewer: ResourceReadViewer): string {
  return viewer.kind === "anonymous" ? viewer.tenantId : viewer.context.tenantId;
}

async function factsForViewer(
  viewer: ResourceReadViewer,
  tenantId: string,
  memberships: EventReadServiceDependencies["memberships"],
) {
  if(viewer.kind!=="membership")return null;
  const membershipId=viewer.context.membershipId;
  const facts=await memberships.findMembershipAudienceFactsByIdForTenant(tenantId,membershipId);
  // Treat inconsistent returned identity or tenant as unavailable, never as a
  // usable audience fact. The trusted request context remains the authority.
  return facts!==null&&facts?.tenantId===tenantId&&facts.membershipId===membershipId?facts:null;
}

async function allowed(
  record: EventRecord,
  input: EventReadInput | EventCollectionInput,
  dependencies: EventReadServiceDependencies,
  readFacts:()=>ReturnType<typeof factsForViewer>=()=>factsForViewer(input.viewer,input.tenantId,dependencies.memberships),
): Promise<boolean> {
  if (!isResourceReadViewer(input.viewer) || viewerTenant(input.viewer) !== input.tenantId || input.tenantFacts.tenantId !== input.tenantId || record.event.tenantId !== input.tenantId || record.event.lifecycle === "draft") return false;
  if (record.event.organiserId === null) {
    if (record.organiser !== null) return false;
  } else if (
    record.organiser === null ||
    !isOrganiser(record.organiser) ||
    record.organiser.id !== record.event.organiserId ||
    record.organiser.tenantId !== input.tenantId
  ) {
    return false;
  }
  const past = isEventPast(record.event, input.now);
  if (past && !input.includePast) return false;
  const audienceFacts = await readFacts();
  return authorizeEventDetailRead({
    record,
    viewer: input.viewer,
    tenantFacts: input.tenantFacts,
    membershipFacts: audienceFacts,
    now: input.now,
    includePast: input.includePast === true,
  });
}

export class ReadEventService {
  public constructor(private readonly dependencies: EventReadServiceDependencies) {}

  public async getEventForRead(input: EventReadInput): Promise<EventReadResult> {
    if (!isUuid(input.tenantId) || !isUuid(input.eventId)) return { outcome: "NOT_FOUND" };
    const record = await this.dependencies.events.findEventByIdForTenant(input.tenantId, input.eventId);
    if (record === null || !(await allowed(record, { ...input, includePast: true }, this.dependencies))) return { outcome: "NOT_FOUND" };
    const event = project(record, input.now);
    return event === null ? { outcome: "NOT_FOUND" } : { outcome: "FOUND", event };
  }

  /** Receipts only identify candidates. Apply the same current detail policy, once
   * per source, with one fresh audience snapshot for this exact reader. */
  public async getNotificationEventSources(
    input: Omit<EventReadInput, "eventId" | "surface" | "includePast"> & Readonly<{ eventIds: readonly string[] }>,
  ): Promise<readonly Pick<EventReadProjection, "id" | "tenantId" | "title" | "version">[]> {
    const repository = this.dependencies.events;
    const { eventIds, tenantId, now } = input;
    if (!repository.findNotificationEventSourcesForTenant || !isUuid(tenantId) ||
        !isResourceReadViewer(input.viewer) || input.viewer.kind !== "membership" ||
        viewerTenant(input.viewer) !== tenantId || input.tenantFacts.tenantId !== tenantId ||
        !(now instanceof Date) || !Number.isFinite(now.getTime()) || eventIds.length === 0 ||
        eventIds.length > NOTIFICATION_PAGE_SIZE || new Set(eventIds).size !== eventIds.length ||
        !eventIds.every(isUuid)) return [];
    const records = await repository.findNotificationEventSourcesForTenant(tenantId, eventIds, now);
    if (records.length > eventIds.length || records.some(({ event }) => event.tenantId !== tenantId || !eventIds.includes(event.id)) ||
        new Set(records.map(({ event }) => event.id)).size !== records.length) return [];
    let factsPromise: ReturnType<typeof factsForViewer> | undefined;
    const readFacts = () => factsPromise ??= factsForViewer(input.viewer, tenantId, this.dependencies.memberships);
    const visible = [];
    for (const record of records) {
      if (!await allowed(record, { ...input, eventId: record.event.id, includePast: true }, this.dependencies, readFacts)) continue;
      const event = project(record, now);
      if (event) visible.push({ id: event.id, tenantId: event.tenantId, title: event.title, version: event.version });
    }
    return visible;
  }

  public async listEvents(input: EventCollectionInput): Promise<EventCollectionResult> {
    if (!isUuid(input.tenantId) || !isResourceReadViewer(input.viewer) || viewerTenant(input.viewer) !== input.tenantId || input.tenantFacts.tenantId !== input.tenantId || (input.surface !== undefined && input.surface !== "home" && input.surface !== "discover")) return { outcome: "DENIED", code: "INVALID_INPUT" };
    if(input.page!==undefined)return this.listDiscoverPage(input);
    const pastOnly = input.surface === "discover" && input.pastOnly === true;
    const effectiveInput = pastOnly ? { ...input, includePast: true } : input;
    const options: EventListOptions = { now: input.now, surface: input.surface, campusId: input.campusId, visibility: input.visibility, limit: input.limit, includePast: effectiveInput.includePast, ...(pastOnly ? { pastOnly: true } : {}) };
    const records = await this.dependencies.events.listEventsForTenant(input.tenantId, options);
    const items: EventReadProjection[] = [];
    // One lazy current fact snapshot for this exact viewer and one collection
    // invocation only. No cross-request/member/tenant cache and no change to
    // canonical item policy or detail read freshness.
    let factsPromise:ReturnType<typeof factsForViewer>|undefined;
    const readFacts=()=>factsPromise??=factsForViewer(input.viewer,input.tenantId,this.dependencies.memberships);
    for (const record of records) {
      if (!(await allowed(record, effectiveInput, this.dependencies,readFacts))) continue;
      const item = project(record, input.now);
      if (item !== null && (!pastOnly || (item.lifecycle === "published" && item.past))) items.push(item);
    }
    return { outcome: "OK", items };
  }

  /** Ordinary Upcoming/Past only. Bounded internal candidate scanning and a
   * publicly usable continuation derived solely from an authorized projection. */
  private async listDiscoverPage(input:EventCollectionInput):Promise<EventCollectionResult>{
    const page=input.page, repository=this.dependencies.events;
    if(input.surface!=="discover"||input.viewer.kind!=="membership"||!page||
       (page.afterId!==null&&!isUuid(page.afterId))||(page.beforeId!==undefined&&(!isUuid(page.beforeId)||page.afterId!==null))||input.campusId!==undefined||input.visibility!==undefined||
       !Number.isFinite(input.now.getTime())||!repository.resolveDiscoverEventBoundaryForTenant||!repository.listDiscoverEventCandidatesForTenant)
      return {outcome:"DENIED",code:"INVALID_INPUT"};
    const searchQuery=normalizeDiscoverEventSearch(page.searchQuery);
    if(searchQuery===null)return {outcome:"DENIED",code:"INVALID_INPUT"};
    const pastOnly=input.pastOnly===true,effective={...input,includePast:pastOnly};
    const visibilities=RESOURCE_VISIBILITIES.filter(visibility=>authorizeResourceReadBeforeAudience({
      viewer:input.viewer,resource:{resourceId:input.tenantId,tenantId:input.tenantId,tenantStatus:input.tenantFacts.tenantStatus,
        visibility,readable:true,publicSurfacePermitted:input.tenantFacts.publicSurfacePermitted,onLeaveReadEnabled:input.tenantFacts.onLeaveReadEnabled,
        alumniPublicReadEnabled:input.tenantFacts.alumniPublicReadEnabled,archiveNoticeState:input.tenantFacts.archiveNoticeState}
    }).allowed);
    if(visibilities.length===0)return {outcome:"DENIED",code:"NOT_FOUND"};
    const facts=await factsForViewer(input.viewer,input.tenantId,this.dependencies.memberships);
    const readFacts=()=>Promise.resolve(facts);
    const inView=(item:EventReadProjection)=>pastOnly?item.lifecycle==="published"&&item.past:
      (item.lifecycle==="published"||item.lifecycle==="postponed")&&!item.past;
    let after:EventDiscoverCursor|undefined;
    const reverse=page.beforeId!==undefined, anchorId=page.beforeId??page.afterId;
    if(anchorId!==null){
      const record=await repository.findEventByIdForTenant(input.tenantId,anchorId);
      if(!record||record.event.id!==anchorId||!await allowed(record,effective,this.dependencies,readFacts))return {outcome:"DENIED",code:"NOT_FOUND"};
      const anchor=project(record,input.now);
      if(!anchor||!inView(anchor)||!matchesDiscoverEventSearch(anchor,searchQuery))return {outcome:"DENIED",code:"NOT_FOUND"};
      const cursor=searchQuery
        ? await repository.resolveDiscoverEventBoundaryForTenant(input.tenantId,anchor.id,anchor.version,pastOnly,input.now,searchQuery)
        : await repository.resolveDiscoverEventBoundaryForTenant(input.tenantId,anchor.id,anchor.version,pastOnly,input.now);
      if(!cursor||cursor.id!==anchor.id||cursor.tenantId!==input.tenantId)return {outcome:"DENIED",code:"NOT_FOUND"};
      after=cursor;
    }
    const visible:EventReadProjection[]=[],seen=new Set<string>(),cursorSeen=new Set<string>();
    if(after){seen.add(after.id);cursorSeen.add(after.id);}
    // Healthy in-scope audiences are filtered in PostgreSQL before LIMIT.
    // For legacy inconsistent rows, continue over internal boundaries only;
    // report an incomplete listing if the fixed four-batch budget is exhausted.
    let exhausted=false;
    for(let i=0;i<4;i++){
      const batch=await repository.listDiscoverEventCandidatesForTenant(input.tenantId,{now:input.now,pastOnly,visibilities,audienceFacts:facts,...(searchQuery?{searchQuery}:{}),...(after?{after}:{}),...(reverse?{reverse:true}:{})});
      if(batch.records.length>40)throw Error("Invalid Event candidate page");
      for(const record of batch.records){
        if(record.event.tenantId!==input.tenantId||seen.has(record.event.id))throw Error("Invalid Event candidate scope");
        seen.add(record.event.id);
        if(!await allowed(record,effective,this.dependencies,readFacts))continue;
        const item=project(record,input.now);
        // Organiser attribution may change after candidate selection. Recheck the
        // authorized current projection; never display an obsolete match.
        if(item&&inView(item)&&matchesDiscoverEventSearch(item,searchQuery))visible.push(item);
        if(visible.length===21)break;
      }
      if(visible.length===21)break;
      if(batch.next===null){exhausted=true;break;}
      if(batch.next.tenantId!==input.tenantId||cursorSeen.has(batch.next.id))throw Error("Invalid Event candidate boundary");
      cursorSeen.add(batch.next.id);after=batch.next;
    }
    const lookahead=visible.length===21, items=visible.slice(0,20);
    if(reverse)items.reverse();
    const previousBeforeId=(reverse?lookahead:anchorId!==null)&&items.length?items[0].id:undefined;
    return {outcome:"OK",items,pagination:{nextAfterId:(reverse?items.length>0:lookahead)?items.at(-1)!.id:null,complete:lookahead||exhausted,...(previousBeforeId?{previousBeforeId}:{})}};
  }
}
