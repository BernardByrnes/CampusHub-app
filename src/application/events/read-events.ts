import "server-only";

import { isResourceReadViewer, type ResourceReadViewer } from "@/domain/authorization/resource-read-policy";
import type { ResolvedTenantReadFacts } from "@/domain/authorization/publication-read-contract";
import { isUuid } from "@/domain/identifiers/uuid";
import { authorizeEventDetailRead } from "@/domain/events/event-detail-read-policy";
import { isEventPast, type Event } from "@/domain/events/events";
import { isOrganiser } from "@/domain/organisers/organisers";
import type { EventRecord, DrizzleEventRepository, EventListOptions } from "@/server/repositories/event-repository";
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
}>;

export type EventCollectionResult =
  | Readonly<{ outcome: "OK"; items: readonly EventReadProjection[] }>
  | Readonly<{ outcome: "DENIED"; code: "INVALID_INPUT" | "NOT_FOUND" }>;

export type EventReadServiceDependencies = Readonly<{
  events: Pick<DrizzleEventRepository, "findEventByIdForTenant" | "listEventsForTenant">;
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

  public async listEvents(input: EventCollectionInput): Promise<EventCollectionResult> {
    if (!isUuid(input.tenantId) || !isResourceReadViewer(input.viewer) || viewerTenant(input.viewer) !== input.tenantId || input.tenantFacts.tenantId !== input.tenantId || (input.surface !== undefined && input.surface !== "home" && input.surface !== "discover")) return { outcome: "DENIED", code: "INVALID_INPUT" };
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
}
