import "server-only";

import { isUuid } from "@/domain/identifiers/uuid";
import {
  isResourceReadViewer,
  type ResourceReadViewer,
} from "@/domain/authorization/resource-read-policy";
import {
  isResolvedTenantReadFacts,
  type ResolvedTenantReadFacts,
} from "@/domain/authorization/publication-read-contract";
import type { TrustedRequestContext } from "@/domain/authorization/trusted-request-context";
import type { Publication } from "@/domain/content/publication";
import type { MembershipAudienceFacts } from "@/domain/membership/membership-audience";
import { isValidIanaTimezone } from "@/domain/tenancy/tenant";
import {
  ListPublicationsService,
  type ListPublicationsInput,
  type ListPublicationsResult,
} from "./list-publications";
import {
  ReadPublicationService,
  type ReadPublicationInput,
  type ReadPublicationResult,
} from "./read-publication";
import type { EventReadProjection, ReadEventService } from "@/application/events/read-events";

export type CampusHomeRequest = Readonly<{
  context: TrustedRequestContext;
  tenantFacts: ResolvedTenantReadFacts;
  tenantDisplayName: string;
  tenantTimezone: string;
  /** Optional server-only fresh read from this render, never serialized or reused across requests. */
  sameRequestAudienceReader?: Readonly<{findMembershipAudienceFactsByIdForTenant:(tenantId:string,membershipId:string)=>Promise<MembershipAudienceFacts|null>}>;
}>;

export type CampusHomeFeedInput = CampusHomeRequest &
  Readonly<{
    cursor?: string | null;
    limit?: number;
    includeHomeEvents?: boolean;
    now: Date;
  }>;

export type CampusHomeDetailInput = CampusHomeRequest &
  Readonly<{
    publicationId: string;
    now: Date;
  }>;

export type CampusHomePublicationCard = Readonly<{
  id: string;
  type: Publication["type"];
  priority: Publication["priority"];
  title: string;
  excerpt: string;
  authorOfficeLabel: string;
  publishedAt: Date;
  publishedAtLabel: string;
}>;

export type CampusHomePublicationDetail = CampusHomePublicationCard &
  Readonly<{
    body: string;
  }>;

export type CampusHomeEventCard = Readonly<{
  id: string;
  title: string;
  venue: string;
  startsAt: Date;
  endsAt: Date | null;
  organiserId: string | null;
  organiserName: string | null;
  lifecycle: "published" | "postponed" | "cancelled";
  postponedFrom: Date | null;
  past: boolean;
}>;

export type CampusHomeFeedResult =
  | Readonly<{
      outcome: "READY";
      tenantDisplayName: string;
      items: readonly CampusHomePublicationCard[];
      nextCursor: string | null;
      events?: readonly CampusHomeEventCard[];
    }>
  | Readonly<{ outcome: "UNAVAILABLE" }>;

export type CampusHomeDetailResult =
  | Readonly<{
      outcome: "FOUND";
      publication: CampusHomePublicationDetail;
    }>
  | Readonly<{ outcome: "NOT_FOUND" }>;

export type CampusHomeServiceDependencies = Readonly<{
  listPublications: Pick<ListPublicationsService, "listPublications">;
  readPublication: Pick<ReadPublicationService, "getPublicationForRead">;
  events?: Pick<ReadEventService, "listEvents">;
  parallelIndependentReads?: boolean;
}>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isValidDate(value: unknown): value is Date {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isCampusHomeRequest(value: unknown): value is CampusHomeRequest {
  if (!isRecord(value) || !isRecord(value.context)) {
    return false;
  }

  const context = value.context as TrustedRequestContext;
  const viewer: ResourceReadViewer = {
    kind: "membership",
    context,
  };

  return (
    isResourceReadViewer(viewer) &&
    isResolvedTenantReadFacts(value.tenantFacts) &&
    value.tenantFacts.tenantId === context.tenantId &&
    value.tenantFacts.tenantStatus === context.tenantStatus &&
    isUuid(context.tenantId) &&
    isUuid(context.membershipId) &&
    isNonEmptyString(value.tenantDisplayName) &&
    isValidIanaTimezone(value.tenantTimezone)
  );
}

function isCampusHomeFeedInput(value: unknown): value is CampusHomeFeedInput {
  if (!isCampusHomeRequest(value) || !isRecord(value)) {
    return false;
  }

  const candidate = value as CampusHomeFeedInput;
  return (
    isValidDate(candidate.now) &&
    (candidate.includeHomeEvents === undefined || typeof candidate.includeHomeEvents === "boolean") &&
    (candidate.cursor === undefined ||
      candidate.cursor === null ||
      typeof candidate.cursor === "string")
  );
}

function isCampusHomeDetailInput(
  value: unknown,
): value is CampusHomeDetailInput {
  return (
    isCampusHomeRequest(value) &&
    isRecord(value) &&
    isUuid((value as CampusHomeDetailInput).publicationId) &&
    isValidDate((value as CampusHomeDetailInput).now)
  );
}

function excerptFromBody(body: string): string {
  const compact = body.replace(/\s+/g, " ").trim();
  return compact.length > 180
    ? `${compact.slice(0, 177).trimEnd()}…`
    : compact;
}

function formatPublicationTime(date: Date, timezone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: timezone,
  }).format(date);
}

function mapPublicationToCard(
  publication: Publication,
  timezone: string,
): CampusHomePublicationCard | null {
  if (publication.publishAt === null) {
    return null;
  }

  return {
    id: publication.id,
    type: publication.type,
    priority: publication.priority,
    title: publication.title,
    excerpt: excerptFromBody(publication.body),
    authorOfficeLabel: publication.authorOfficeLabel,
    publishedAt: publication.publishAt,
    publishedAtLabel: formatPublicationTime(publication.publishAt, timezone),
  };
}

function mapPublicationToDetail(
  publication: Publication,
  timezone: string,
): CampusHomePublicationDetail | null {
  const card = mapPublicationToCard(publication, timezone);
  return card === null ? null : { ...card, body: publication.body };
}

function membershipViewer(context: TrustedRequestContext): ResourceReadViewer {
  return { kind: "membership", context };
}

function mapEventToCard(event: EventReadProjection): CampusHomeEventCard {
  return {
    id: event.id,
    title: event.title,
    venue: event.venue,
    startsAt: event.startsAt,
    endsAt: event.endsAt,
    organiserId: event.organiserId,
    organiserName: event.organiserName,
    lifecycle: event.lifecycle,
    postponedFrom: event.postponedFrom,
    past: event.past,
  };
}

export class CampusHomeService {
  public constructor(
    private readonly dependencies: CampusHomeServiceDependencies,
  ) {}

  public async getFeed(
    input: CampusHomeFeedInput,
  ): Promise<CampusHomeFeedResult> {
    if (!isCampusHomeFeedInput(input)) {
      return { outcome: "UNAVAILABLE" };
    }

    const listInput: ListPublicationsInput = {
      tenantId: input.context.tenantId,
      surface: "ACTIVE",
      viewer: membershipViewer(input.context),
      tenantFacts: input.tenantFacts,
      cursor: input.cursor ?? null,
      limit: input.limit,
      now: input.now,
    };
    const readEvents=async():Promise<Awaited<ReturnType<ReadEventService["listEvents"]>>|null>=>{
      if(this.dependencies.events===undefined||input.cursor!=null||input.includeHomeEvents===false)return null;
      try{return await this.dependencies.events.listEvents({tenantId:input.context.tenantId,viewer:membershipViewer(input.context),tenantFacts:input.tenantFacts,now:input.now,surface:"home",limit:50})}catch{return null}
    };
    const publicationsPromise=this.dependencies.listPublications.listPublications(listInput);
    // Isolated hosted read-only paths only: both services independently enforce the same fresh trusted scope.
    const earlyEvents=this.dependencies.parallelIndependentReads===true?readEvents():null;
    const result: ListPublicationsResult=await publicationsPromise;


    if (result.outcome !== "OK") {
      if(earlyEvents)await earlyEvents;
      return { outcome: "UNAVAILABLE" };
    }

    const items = result.items
      .filter((publication) =>
        publication.type === "notice" || publication.type === "news",
      )
      .map((publication) =>
        mapPublicationToCard(publication, input.tenantTimezone),
      )
      .filter(
        (publication): publication is CampusHomePublicationCard =>
          publication !== null,
      );

    const eventResult=earlyEvents?await earlyEvents:await readEvents();

    return {
      outcome: "READY",
      tenantDisplayName: input.tenantDisplayName,
      items,
      nextCursor: result.nextCursor,
      ...(eventResult?.outcome === "OK"
        ? { events: eventResult.items.filter((event) =>
              event.tenantId === input.context.tenantId && !event.past &&
              (event.lifecycle === "published" || event.lifecycle === "postponed") &&
              isValidDate(event.startsAt) && event.startsAt >= input.now,
            ).slice(0, 1).map(mapEventToCard) }
        : {}),
    };
  }

  public async getDetail(
    input: CampusHomeDetailInput,
  ): Promise<CampusHomeDetailResult> {
    if (!isCampusHomeDetailInput(input)) {
      return { outcome: "NOT_FOUND" };
    }

    const readInput: ReadPublicationInput = {
      tenantId: input.context.tenantId,
      publicationId: input.publicationId,
      viewer: membershipViewer(input.context),
      tenantFacts: input.tenantFacts,
      now: input.now,
    };
    const result: ReadPublicationResult =
      await this.dependencies.readPublication.getPublicationForRead(readInput);

    if (result.outcome !== "FOUND") {
      return { outcome: "NOT_FOUND" };
    }

    const publication = mapPublicationToDetail(
      result.publication,
      input.tenantTimezone,
    );
    return publication === null
      ? { outcome: "NOT_FOUND" }
      : { outcome: "FOUND", publication };
  }
}
