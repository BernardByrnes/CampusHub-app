import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";

import type { EventReadResult } from "@/application/events/read-events";
import {
  EventDetailPage,
  EventUnavailableState,
  EventsErrorState,
  EventsUnavailableState,
} from "@/components/events/event-surfaces";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";

export const metadata: Metadata = {
  title: "Event details | CampusHub",
};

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

export default async function StudentEventDetailRoute({
  params,
  searchParams,
}: EventDetailPageProps) {
  await connection();
  const query = await searchParams;
  const access = await resolveStudentHomeContext({
    mode: "current",
    expectedTenantSlug: tenantHintFromSearchParams(query),
  });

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
  const now = new Date();
  let result: EventReadResult | null = null;
  let loadFailed = false;
  try {
    const { createEventServices } = await import(
      "@/server/events/create-event-services"
    );
    result = await createEventServices().reads.getEventForRead({
      tenantId: access.request.context.tenantId,
      eventId,
      viewer: { kind: "membership", context: access.request.context },
      tenantFacts: access.request.tenantFacts,
      now,
    });
  } catch {
    loadFailed = true;
  }

  if (loadFailed || result === null) {
    return <EventsErrorState />;
  }
  if (result.outcome !== "FOUND") {
    return <EventUnavailableState tenantSlug={access.tenantSlug} />;
  }

  let participation:
    | Readonly<{
        status: "READY";
        state: "going" | "interested" | "withdrawn" | null;
        participationVersion: number;
        idempotencyKey: string;
      }>
    | Readonly<{ status: "UNAVAILABLE" }> = { status: "UNAVAILABLE" };
  try {
    const { createEventRsvpServices } = await import(
      "@/server/events/create-event-rsvp-services"
    );
    const ownParticipation = await createEventRsvpServices().participation.getOwnParticipation({
      trustedContext: access.request.context,
      eventId: result.event.id,
    });
    if (ownParticipation.ok) {
      participation = {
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

  return (
    <EventDetailPage
      event={result.event}
      now={now}
      tenantSlug={access.tenantSlug}
      tenantDisplayName={access.request.tenantDisplayName}
      tenantTimezone={access.request.tenantTimezone}
      participation={participation}
    />
  );
}
