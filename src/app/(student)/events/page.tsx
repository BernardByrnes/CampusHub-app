import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import type { EventCollectionResult } from "@/application/events/read-events";
import {
  EventsErrorState,
  EventsPage,
  EventsUnavailableState,
} from "@/components/events/event-surfaces";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import { normalizeEventListSearch, normalizeEventMonth } from "@/components/events/event-list-search";

export const metadata: Metadata = {
  title: "Events | CampusHub",
};

type StudentEventsSearchParams = Record<
  string,
  string | string[] | undefined
>;

type EventsPageProps = Readonly<{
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

export default async function StudentEventsRoute({
  searchParams,
}: EventsPageProps) {
  await connection();
  const params = await searchParams;
  const access = await resolveStudentHomeContext({
    mode: "current",
    expectedTenantSlug: tenantHintFromSearchParams(params),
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

  const view = params?.view === "past" || params?.view === "week" || params?.view === "month" ? params.view : "upcoming";
  const searchQuery = normalizeEventListSearch(params?.q);
  const now = new Date();
  let result: EventCollectionResult | null = null;
  let loadFailed = false;
  try {
    const { createEventServices } = await import(
      "@/server/events/create-event-services"
    );
    result = await createEventServices().reads.listEvents({
      tenantId: access.request.context.tenantId,
      viewer: { kind: "membership", context: access.request.context },
      tenantFacts: access.request.tenantFacts,
      now,
      surface: "discover",
      pastOnly: view === "past",
      limit: 50,
    });
  } catch {
    loadFailed = true;
  }

  if (loadFailed || result === null) {
    return <EventsErrorState />;
  }
  if (result.outcome !== "OK") {
    return <EventsUnavailableState />;
  }

  return (
    <EventsPage
      items={result.items}
      view={view}
      {...(view === "month" ? { requestedMonth: normalizeEventMonth(params?.month) } : {})}
      {...(searchQuery ? { searchQuery } : {})}
      now={now}
      tenantSlug={access.tenantSlug}
      tenantDisplayName={access.request.tenantDisplayName}
      tenantTimezone={access.request.tenantTimezone}
    />
  );
}
