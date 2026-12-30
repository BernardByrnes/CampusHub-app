import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { cache } from "react";

import type { CampusHomeRequest } from "@/application/content/campus-home";
import type { EventReadResult } from "@/application/events/read-events";
import { isUuid } from "@/domain/identifiers/uuid";
import {
  EventDetailPage,
  EventUnavailableState,
  EventsErrorState,
  EventsUnavailableState,
  type EventDetailParticipation,
} from "@/components/events/event-surfaces";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import { readHostedStudentProofContract } from "@/server/config/hosted-read-proof-contract";
import { normalizeEventListSearch, normalizeEventMonth, parseEventListCursor } from "@/components/events/event-list-search";
import {v4EventPresentation} from "@/domain/content/v4-event-presentation";
import { parseNotificationListView } from "@/components/notifications/notification-list-filter";

type StudentEventsSearchParams = Record<
  string,
  string | string[] | undefined
>;

type EventDetailPageProps = Readonly<{
  params: Promise<{ eventId: string }>;
  searchParams?: Promise<StudentEventsSearchParams>;
}>;

function tenantHintFromSearchParams(
  params: StudentEventsSearchParams | undefined,
): string | undefined {
  const value = params?.tenant;
  if (value === undefined) {
    return undefined;
  }
  return typeof value === "string" ? value : "";
}

const eventDetailMetadata: Metadata = {
  title: "Event details | CampusHub",
};

const resolveEventDetailContext = cache(
  (expectedTenantSlug: string | undefined) =>
    (readHostedStudentProofContract(process.env) ? resolveStudentHomeContext({ mode: "current", expectedTenantSlug }, undefined, { localHostedReadOnly:true }) : resolveStudentHomeContext({ mode: "current", expectedTenantSlug })),
);

const loadEventDetail = cache(
  async (
    request: CampusHomeRequest,
    eventId: string,
  ): Promise<{ now: Date; result: EventReadResult | null }> => {
    const now = new Date();
    try {
      const { createEventServices } = await import(
        "@/server/events/create-event-services"
      );
      const result = await createEventServices(request).reads.getEventForRead({
        tenantId: request.context.tenantId,
        eventId,
        viewer: { kind: "membership", context: request.context },
        tenantFacts: request.tenantFacts,
        now,
      });
      return { now, result };
    } catch {
      return { now, result: null };
    }
  },
);

async function loadOwnEventParticipation(
  trustedContext: CampusHomeRequest["context"],
  eventId: string,
): Promise<EventDetailParticipation> {
  try {
    const { createEventRsvpServices } = await import(
      "@/server/events/create-event-rsvp-services"
    );
    const ownParticipation = await createEventRsvpServices().participation.getOwnParticipation({
      trustedContext,
      eventId,
    });
    if (ownParticipation.ok) {
      return {
        status: "READY",
        state: ownParticipation.state,
        participationVersion: ownParticipation.participationVersion,
        idempotencyKey: randomUUID(),
      };
    }
  } catch {
    // A failed own-state read stays unknown in the presentation. It must never
    // be represented as an empty response.
  }

  return { status: "UNAVAILABLE" };
}

export async function generateMetadata({
  params,
  searchParams,
}: EventDetailPageProps): Promise<Metadata> {
  await connection();
  const query = await searchParams;
  const access = await resolveEventDetailContext(
    tenantHintFromSearchParams(query),
  );
  if (access.status !== "READY") return eventDetailMetadata;

  const { eventId } = await params;
  if (!isUuid(eventId)) return eventDetailMetadata;

  const { result } = await loadEventDetail(access.request, eventId);
  return result?.outcome === "FOUND"
    ? { title: `${result.event.title} | CampusHub` }
    : eventDetailMetadata;
}

export default async function StudentEventDetailRoute({
  params,
  searchParams,
}: EventDetailPageProps) {
  await connection();
  const query = await searchParams;
  const access = await resolveEventDetailContext(
    tenantHintFromSearchParams(query),
  );

  if (access.status === "AUTH_REQUIRED") {
    redirect("/sign-in");
  }
  if (access.status === "SELECTION_REQUIRED") {
    redirect("/select-university");
  }
  if (access.status !== "READY") {
    return access.status === "UNAVAILABLE" ? (
      <EventsErrorState />
    ) : (
      <EventsUnavailableState />
    );
  }

  const { eventId } = await params;
  if (!isUuid(eventId)) {
    return <EventUnavailableState tenantSlug={access.tenantSlug} />;
  }

  const { now, result } = await loadEventDetail(access.request, eventId);

  if (result === null) {
    return (
      <EventsErrorState returnToEventsTenantSlug={access.tenantSlug} />
    );
  }
  if (result.outcome !== "FOUND") {
    return <EventUnavailableState tenantSlug={access.tenantSlug} />;
  }

  const hostedProof=readHostedStudentProofContract(process.env);
  const localReadOnlyProof=hostedProof!==null;
  const participation: EventDetailParticipation | Promise<EventDetailParticipation> = localReadOnlyProof
    ? { status: "UNAVAILABLE" }
    : loadOwnEventParticipation(access.request.context, result.event.id);

  const searchQuery = normalizeEventListSearch(query?.q);
  const searchView = query?.view === "past" || query?.view === "upcoming" || query?.view === "week" || query?.view === "month" || (!localReadOnlyProof && query?.view === "responses") ? query.view : undefined;
  const cursor=parseEventListCursor(searchView==="upcoming"||searchView==="past"?query?.after:undefined);
  const before=parseEventListCursor(searchView==="upcoming"||searchView==="past"?query?.before:undefined);
  const searchAfterId=cursor.valid&&before.valid&&!before.afterId?cursor.afterId:null;
  const searchBeforeId=before.valid&&cursor.valid&&!cursor.afterId?before.afterId:null;
  const returnToNotifications = query?.from === "notifications" && (
    ((hostedProof?.mode === "local" && hostedProof.learnerReadOnly === true)||(hostedProof?.mode==="remote"&&(hostedProof.learnerRevision==="fictional-v3"||hostedProof.learnerRevision==="fictional-v4"))) ||
    (!localReadOnlyProof &&
      (await (await import("@/server/notifications/local-notifications")).readLocalNotificationBell(access.tenantSlug)) !== null)
  );

  return (
    <EventDetailPage
      localReadOnlyProof={localReadOnlyProof}
      remoteHostedProof={hostedProof?.mode==='remote'}
        allowLocalDemoMedia={!(hostedProof?.learnerRevision==="fictional-v4")}
      fictionalCalendarDownload={localReadOnlyProof}
      event={result.event}
        eventMedia={v4EventPresentation(hostedProof,{...access.request.context,tenantSlug:access.tenantSlug},result.event)?.media}
      now={now}
      tenantSlug={access.tenantSlug}
      tenantDisplayName={access.request.tenantDisplayName}
      tenantTimezone={access.request.tenantTimezone}
      participation={participation}
      {...(searchQuery || searchAfterId || searchBeforeId || searchView === "week" || searchView === "month" || searchView === "responses" ? { searchQuery, searchView, ...(searchAfterId?{searchAfterId}:{}), ...(searchBeforeId?{searchBeforeId}:{}) } : {})}
      {...(searchView === "month" ? { searchMonth: normalizeEventMonth(query?.month) } : {})}
      {...(returnToNotifications ? { returnToNotifications, returnNotificationView: parseNotificationListView(query?.noticeView) } : {})}
    />
  );
}
