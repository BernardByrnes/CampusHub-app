import { Icon } from "@/components/ui/icon";
import { LearnerSurfaceHeader } from "@/components/ui/learner-surface-header";
import { CampusButton, CampusInput, CampusLabel, CampusPager, CampusStatus } from "@/components/ui/campus-controls";
import { Suspense } from "react";
import Link from "next/link";
import { NavigationPendingHint } from "@/components/ui/navigation-pending-hint";
import { StudentSessionActions } from "@/components/auth/student-session-actions";
import { EventPosterTicket, EventPosterTitle, usesCompactEventPosterTitle, Mark, Notice, DemoNotice, categories as campusPrintCategories, categoryArtKey } from "@/components/ui/campus-print-v2/static";
import { localRehearsalEventMedia,type EventMedia } from "@/components/ui/campus-print-v2/event-media";
import { EventMediaDetail } from "@/components/ui/campus-print-v2/event-media-fallback";
import { CampusHomeNavigation } from "@/components/campus-home/campus-home-navigation";
import { notificationCentreHref, type NotificationListView } from "@/components/notifications/notification-list-filter";

import type { EventReadProjection } from "@/application/events/read-events";
import type { EventCategory } from "@/domain/events/student-event-proposal";
import { eventCompletionInstant } from "@/domain/events/events";
import type { ListedOwnEventResponses } from "@/application/events/manage-event-rsvp";

import { EventParticipationControls } from "./event-participation-controls";
import { studentEventsContent } from "./student-events-content";
import { EventMonthPlanner } from "./event-month-planner";
import { eventCalendarFile } from "./event-calendar-file";
import { EventCalendarDownload } from "./event-calendar-download";
import { EVENT_SEARCH_LIMIT, eventListHref, matchListedEvents, normalizeEventListSearch, normalizeEventMonth, type EventListView } from "./event-list-search";

type EventParticipationControlsProps = Parameters<typeof EventParticipationControls>[0];
export type EventDetailParticipation = EventParticipationControlsProps["participation"];

async function AwaitEventParticipation({
  participation,
  ...controlsProps
}: Omit<EventParticipationControlsProps, "participation"> & {
  participation: Promise<EventDetailParticipation>;
}) {
  return (
    <EventParticipationControls
      {...controlsProps}
      participation={await participation}
    />
  );
}

function formatEventDateTime(value: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(value);
}

function eventStatus(event: EventReadProjection, now: Date): string {
  if (event.lifecycle === "postponed") {
    return studentEventsContent.status.postponed;
  }
  if (event.lifecycle === "cancelled") {
    return studentEventsContent.status.cancelled;
  }
  if (event.past) {
    return studentEventsContent.status.past;
  }
  return event.startsAt.getTime() <= now.getTime()
    ? studentEventsContent.status.inProgress
    : studentEventsContent.status.upcoming;
}

function TenantHomeLink({
  tenantSlug,
}: Readonly<{ tenantSlug?: string }>) {
  return (
    <Link prefetch={false}
      href={
        tenantSlug === undefined
          ? "/"
          : "/?tenant=" + encodeURIComponent(tenantSlug)
      }
      className="inline-flex min-h-11 min-w-11 items-center rounded-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
    >
      {studentEventsContent.campusHome}
    <NavigationPendingHint /></Link>
  );
}

function EventDateTime({
  value,
  timeZone,
}: Readonly<{ value: Date; timeZone: string }>) {
  return (
    <time dateTime={value.toISOString()}>
      {formatEventDateTime(value, timeZone)}
    </time>
  );
}

export function EventsPage({
  items,
  view = "upcoming",
  searchQuery = "",
  requestedMonth = "",
  proposalAccess,
  eventCategories = {},
  eventMedia = {},
  pagination,
  ownResponses,
  localReadOnlyProof = false,
  showLocalHostedOpportunities = false,
  remoteHostedProof = false,
  allowLocalDemoMedia = true,
  now,
  tenantSlug,
  tenantDisplayName,
  tenantTimezone,
}: Readonly<{
  items: readonly EventReadProjection[];
  view?: EventListView;
  searchQuery?: string;
  requestedMonth?: string;
  proposalAccess?: Readonly<{ canReview: boolean }>;
  eventCategories?: Readonly<Record<string, {category: EventCategory; customCategory: string | null}>>;
  eventMedia?: Readonly<Record<string,EventMedia>>;
  pagination?:Readonly<{afterId:string|null;beforeId?:string;nextAfterId:string|null;previousBeforeId?:string;complete:boolean}>;
  ownResponses?: ListedOwnEventResponses;
  localReadOnlyProof?: boolean;
  showLocalHostedOpportunities?: boolean;
  remoteHostedProof?: boolean;
  allowLocalDemoMedia?: boolean;
  now: Date;
  tenantSlug: string;
  tenantDisplayName: string;
  tenantTimezone: string;
}>) {
  const formatDay = new Intl.DateTimeFormat("en-GB", {
    timeZone: tenantTimezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const dayKey = (value: Date) => {
    const parts = Object.fromEntries(
      formatDay.formatToParts(value).map(({ type, value }) => [type, value]),
    );
    return `${parts.year}-${parts.month}-${parts.day}`;
  };
  const today = dayKey(now);
  const personal=view==="responses";
  const responseStates=ownResponses?.states??{};
  const responsesComplete=ownResponses?.complete===true;
  const listContent = studentEventsContent.list;
  // Add Gregorian dates to a date label, not 24h intervals to a campus instant.
  // This keeps the local range consistent when clocks change.
  const lastDate = new Date(today + "T00:00:00.000Z");
  lastDate.setUTCDate(lastDate.getUTCDate() + 6);
  const through = lastDate.toISOString().slice(0, 10);
  const months = view === "month"
    ? [...new Set([today.slice(0,7), ...items.map(item=>dayKey(item.startsAt).slice(0,7))])].sort()
    : [today.slice(0,7)];
  const month = months.includes(requestedMonth) ? requestedMonth : today.slice(0,7);
  const timeScopedItems = personal ? items.filter(item=>Object.hasOwn(responseStates,item.id)&&responseStates[item.id]!==undefined) : view === "month" ? items.filter(({startsAt})=>dayKey(startsAt).slice(0,7)===month) : view === "week" ? items.filter(({ startsAt }) => {
    const date = dayKey(startsAt);
    return date >= today && date <= through;
  }) : items;
  const timeTabs = [
    ["upcoming", listContent.upcomingTab],
    ["week", listContent.weekTab],
    ["month", listContent.monthTab],
    ["past", listContent.pastTab],
  ] as const;
  const dayLabel = new Intl.DateTimeFormat("en-GB", {
    timeZone: tenantTimezone,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const query = normalizeEventListSearch(searchQuery);
  const listedItems = pagination ? timeScopedItems : matchListedEvents(timeScopedItems, query);
  const days = new Map<string, { label: string; events: EventReadProjection[] }>();
  // Group the already authorized, start-time-ordered Discover list.
  for (const event of listedItems) {
    const date = dayKey(event.startsAt);
    const group = days.get(date);
    if (group) group.events.push(event);
    else days.set(date, { label: dayLabel.format(event.startsAt), events: [event] });
  }

  return (
    <main className="events-screen cp-event-directory min-h-screen min-w-0 wrap-anywhere bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10">
      <div className="mx-auto min-w-0 w-full max-w-3xl">
        <LearnerSurfaceHeader campusLabel={tenantDisplayName}><StudentSessionActions /></LearnerSurfaceHeader>

        <CampusHomeNavigation tenantSlug={tenantSlug} currentPage="events" localReadOnlyProof={localReadOnlyProof} showLocalHostedOpportunities={showLocalHostedOpportunities} />
        <h1 className="text-4xl font-semibold tracking-tight"><Icon name="events" />{studentEventsContent.list.heading}</h1>
        <p className="cp-event-introduction text-base leading-7 text-slate-700">
          {personal ? listContent.responsesIntroduction : view === "past" ? listContent.pastIntroduction : view === "week" ? listContent.weekIntroduction : view === "month" ? listContent.monthIntroduction : listContent.introduction}
        </p>
        <p className="cp-event-timezone text-sm text-slate-600">
          {studentEventsContent.list.timeZoneLabel(tenantTimezone)}
        </p>
        {localReadOnlyProof&&<DemoNotice className="cp-event-stage-note"><p className="cp-caption">{remoteHostedProof?'Fictional hosted-test proof.':'Fictional local hosted-test proof.'} Event listings are read-only.</p></DemoNotice>}

        {proposalAccess&&!localReadOnlyProof&&<nav aria-label="Event proposals" className="mt-3 flex min-w-0 flex-wrap gap-x-4">
          <Link prefetch={false} className="inline-flex min-h-11 items-center text-sm font-semibold underline" href="/events/proposals?new=1">Propose an event<NavigationPendingHint /></Link>
          <Link prefetch={false} className="inline-flex min-h-11 items-center text-sm font-semibold underline" href="/events/proposals">Your proposals<NavigationPendingHint /></Link>
          <Link prefetch={false} className="inline-flex min-h-11 items-center text-sm font-semibold underline" href="/notifications">Event notifications<NavigationPendingHint /></Link>
          {proposalAccess.canReview&&<Link prefetch={false} className="inline-flex min-h-11 items-center text-sm font-semibold underline" href="/publisher/events/proposals">Review event proposals<NavigationPendingHint /></Link>}
        </nav>}
        <div className="event-tabs cp-event-tabs">
          <nav aria-label={studentEventsContent.list.timeFilterLabel} className="mt-5 flex flex-wrap gap-2">
            {timeTabs.map(([tab, label]) => (
              <Link prefetch={false}
                key={tab}
                href={eventListHref(tenantSlug, tab, query, view === "month" ? month : "")}
                aria-current={view === tab ? "page" : undefined}
                className={"inline-flex min-h-11 min-w-11 max-w-full items-center justify-center rounded-full border px-4 py-2 text-sm font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950 " + (view === tab ? "border-slate-950 bg-slate-950 text-white" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-100")}
              >
                {label}
              <NavigationPendingHint /></Link>
            ))}
          </nav>
          {!localReadOnlyProof && <nav aria-label="Personal event participation" className="mt-3 flex min-w-0 flex-wrap">
            <a href={eventListHref(tenantSlug,"responses",query)} aria-current={personal?"page":undefined} className={"inline-flex min-h-11 min-w-0 max-w-full items-center justify-center rounded-full border px-4 py-2 text-sm font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-4 "+(personal?"border-slate-950 bg-slate-950 text-white":"border-slate-300 bg-white text-slate-800 hover:bg-slate-100")}>{listContent.responsesTab}</a>
          </nav>}
        </div>
        <form key={JSON.stringify([tenantSlug, view, month, query,pagination?.afterId,pagination?.beforeId])} action="/events" method="get" role="search" className="cp-event-search">
          <input type="hidden" name="tenant" value={tenantSlug} />
          {view !== "upcoming" && <input type="hidden" name="view" value={view} />}
          {view === "month" && <input type="hidden" name="month" value={month} />}

          <CampusLabel htmlFor="event-list-search" className="text-sm font-semibold">{pagination?"Search events":studentEventsContent.list.searchLabel}</CampusLabel>
          <div className="cp-event-search-fields">
            <CampusInput variant="collection" id="event-list-search" type="search" name="q" maxLength={EVENT_SEARCH_LIMIT} defaultValue={query} placeholder="Title, venue or organiser" aria-describedby="event-list-search-help" />
            <CampusButton type="submit" variant="collectionSubmit">{studentEventsContent.list.searchButton}</CampusButton>
            {query && <a href={eventListHref(tenantSlug, view, "", month)} className="inline-flex min-h-11 items-center px-2 text-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2">{studentEventsContent.list.clearSearch}</a>}
          </div>
          <p id="event-list-search-help" className="cp-caption text-slate-600">{pagination?"Find by title, venue or organiser across available events.":studentEventsContent.list.searchHelp}</p>
        </form>
        {view === "month" && <EventMonthPlanner month={month} months={months} days={days} today={today} query={query} tenantSlug={tenantSlug}/>}
        {personal&&<div className="mt-5 space-y-2" aria-label="Checked personal responses"><p role="status" className="text-sm font-semibold text-slate-700">{listedItems.length} confirmed {listedItems.length===1?"response":"responses"} shown</p>{!responsesComplete&&<p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">{listContent.responsesIncomplete}</p>}</div>}
        {pagination&&!pagination.complete&&<p role="status" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Some events could not be checked. This list may be incomplete. Try again later.</p>}
        {listedItems.length === 0 ? (
          <Notice tone="info" className="cp-event-empty mt-5">
            <p className="cp-body">{pagination&&!pagination.complete?"No confirmed events on this page.":(pagination?.afterId||pagination?.beforeId)&&!query?"No more events on this page.":pagination&&query?"No available events match your search.":personal ? (query ? listContent.responsesSearchEmpty : responsesComplete ? listContent.responsesEmpty : listContent.responsesUnavailable) : timeScopedItems.length > 0 && query ? listContent.searchEmpty : view === "past" ? listContent.pastEmpty : view === "week" ? listContent.weekEmpty : view === "month" ? listContent.monthEmpty : listContent.empty}</p>
          </Notice>
        ) : (
          <div className="cp-event-groups">
            {[...days].map(([date, group]) => (
              <section key={date} aria-labelledby={`event-day-${date}`}>
                <h2 id={`event-day-${date}`} tabIndex={view === "month" ? -1 : undefined} className="cp-h3 scroll-mt-4 text-lg font-semibold focus-visible:outline-2 focus-visible:outline-offset-2">
                  {date === today ? `${studentEventsContent.list.today} · ` : ""}
                  <time dateTime={date}>{group.label}</time>
                </h2>
                <ul role="list" className="cp-event-ticket-grid">
                  {group.events.map((event) => (
                    <li key={event.id}>
                      <EventPosterTicket media={eventMedia[event.id]??localRehearsalEventMedia(localReadOnlyProof&&allowLocalDemoMedia,remoteHostedProof,tenantDisplayName,event.title)} {...(eventCategories[event.id]?{art:categoryArtKey(eventCategories[event.id].category)}:{})} title={
                        <h3 className={"cp-display cp-live-heading"+(!usesCompactEventPosterTitle(event.title)?" cp-live-heading-long":"")}>
                          <Link prefetch={false}
                            href={
                              "/events/" +
                              encodeURIComponent(event.id) +
                              "?tenant=" +
                              encodeURIComponent(tenantSlug) +
                              (query || view === "week" || view === "month" || personal || pagination?.afterId || pagination?.beforeId ? "&view=" + view : "") +
                              (view === "month" ? "&month=" + month : "") +
                              (query ? "&q=" + encodeURIComponent(query) : "")+
                              (pagination?.afterId?"&after="+encodeURIComponent(pagination.afterId):"") +
                              (pagination?.beforeId?"&before="+encodeURIComponent(pagination.beforeId):"")
                            }
                            className="inline-flex min-h-11 min-w-11 max-w-full items-center rounded-sm wrap-anywhere underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
                            aria-labelledby={`event-title-${event.id}${
                              event.past || event.lifecycle === "cancelled" ||
                              event.lifecycle === "postponed"
                                ? ` event-status-${event.id}`
                                : ""
                            } event-schedule-${event.id} event-venue-${event.id}${
                              event.organiserName
                                ? ` event-organiser-${event.id}`
                                : ""
                            }`}
                            aria-describedby={
                              event.lifecycle === "postponed" && event.postponedFrom
                                ? `event-postponed-from-${event.id}`
                                : undefined
                            }
                          >
                            <EventPosterTitle id={`event-title-${event.id}`} title={event.title}/>
                          <NavigationPendingHint /></Link>
                        </h3>
                      }>
                        <div className="cp-event-ticket-status">
                          <p className="cp-label">{eventCategories[event.id]?(eventCategories[event.id].customCategory??campusPrintCategories[categoryArtKey(eventCategories[event.id].category)]):"Campus event"}</p>
                          <CampusStatus id={`event-status-${event.id}`} variant="event">{eventStatus(event, now)}</CampusStatus>
                        </div>
                        {personal&&responseStates[event.id]&&<p className="mt-2 rounded-lg bg-teal-50 p-2 text-sm font-semibold text-teal-950">{listContent.recordedResponse(studentEventsContent.participation.stateLabels[responseStates[event.id]!])}</p>}

                        <p
                          id={`event-schedule-${event.id}`}
                          className="mt-3 text-sm text-slate-700"
                        >
                          <Mark name="date"/><span><span className="font-semibold">{studentEventsContent.list.starts}</span>{" "}
                          <EventDateTime value={event.startsAt} timeZone={tenantTimezone} />
                          {event.endsAt ? (
                            <>
                              {" "}
                              <span className="font-semibold">{studentEventsContent.list.timeRangeSeparator}</span>{" "}
                              <EventDateTime value={event.endsAt} timeZone={tenantTimezone} />
                            </>
                          ) : null}</span>
                        </p>
                        {event.lifecycle === "postponed" && event.postponedFrom ? (
                          <p
                            id={`event-postponed-from-${event.id}`}
                            className="mt-2 text-sm text-slate-700"
                          >
                            <span className="font-semibold">{studentEventsContent.postponedFrom}</span>{" "}
                            <EventDateTime value={event.postponedFrom} timeZone={tenantTimezone} />
                          </p>
                        ) : null}
                        <p id={`event-venue-${event.id}`} className="mt-2 text-sm text-slate-700 whitespace-pre-wrap wrap-anywhere">
                          <Mark name="pin"/><span><span className="font-semibold">{studentEventsContent.list.venue}</span> {event.venue}</span>
                        </p>
                        {event.organiserName ? (
                          <p
                            id={`event-organiser-${event.id}`}
                            className="mt-2 text-sm text-slate-700 wrap-anywhere"
                          >
                            <span className="font-semibold">
                              {studentEventsContent.organiser}:
                            </span>{" "}
                            {event.organiserName}
                          </p>
                        ) : null}
                      </EventPosterTicket>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
        {pagination&&(pagination.afterId||pagination.beforeId||pagination.previousBeforeId||pagination.nextAfterId)&&<CampusPager aria-label="Event pages" variant="collection">
          {(pagination.afterId||pagination.beforeId)&&<Link prefetch={false} href={eventListHref(tenantSlug,view,query)} className="inline-flex min-h-11 items-center rounded-md border border-slate-400 bg-white px-3 text-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">First page<NavigationPendingHint /></Link>}
          {pagination.previousBeforeId&&<Link prefetch={false} href={eventListHref(tenantSlug,view,query,"",null,pagination.previousBeforeId)} className="inline-flex min-h-11 items-center rounded-md border border-slate-400 bg-white px-3 text-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">Previous page<NavigationPendingHint /></Link>}
          {pagination.nextAfterId&&<Link prefetch={false} href={eventListHref(tenantSlug,view,query,"",pagination.nextAfterId)} className="inline-flex min-h-11 items-center rounded-md border border-slate-400 bg-white px-3 text-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">{view==="past"?"Older events":"More upcoming events"}<NavigationPendingHint /></Link>}
        </CampusPager>}
      </div>
    </main>
  );
}
export function EventDetailPage({
  event,
  now,
  tenantSlug,
  tenantDisplayName,
  tenantTimezone,
  participation,
  localReadOnlyProof = false,
  remoteHostedProof = false,
  allowLocalDemoMedia = true,
  eventMedia,
  fictionalCalendarDownload = false,
  searchQuery = "",
  searchView,
  searchMonth = "",
  searchAfterId,
  searchBeforeId,
  returnToNotifications = false,
  returnNotificationView = "all",
}: Readonly<{
  event: EventReadProjection;
  now: Date;
  tenantSlug: string;
  tenantDisplayName: string;
  tenantTimezone: string;
  participation: EventDetailParticipation | Promise<EventDetailParticipation>;
  localReadOnlyProof?: boolean;
  remoteHostedProof?: boolean;
  allowLocalDemoMedia?: boolean;
  eventMedia?: EventMedia;
  fictionalCalendarDownload?: boolean;
  searchQuery?: string;
  searchView?: EventListView;
  searchMonth?: string;
  searchAfterId?:string|null;
  searchBeforeId?:string|null;
  returnToNotifications?: boolean;
  returnNotificationView?: NotificationListView;
}>) {
  const media=eventMedia??localRehearsalEventMedia(localReadOnlyProof&&allowLocalDemoMedia,remoteHostedProof,tenantDisplayName,event.title);
  const descriptionParagraphs = event.description
    .split(/\r?\n(?:[ \t]*\r?\n)+/)
    .filter((paragraph) => paragraph.trim().length > 0);
  const completion = eventCompletionInstant(event);
  const canRespond =
    event.rsvpEnabled &&
    event.lifecycle === "published" &&
    completion !== null && now.getTime() < completion.getTime();
  const controlsProps = { eventId: event.id, tenantSlug, canRespond };
  // Exact read-only fictional route may export only the already authorized event snapshot.
  const calendarFile = localReadOnlyProof&&!fictionalCalendarDownload ? null : eventCalendarFile(event,now);
  const query = normalizeEventListSearch(searchQuery);
  const returnView = searchView === "week" || searchView === "month" || searchView === "responses" || ((query||searchAfterId||searchBeforeId) && searchView)
    ? searchView
    : event.lifecycle === "published" && event.past ? "past" : "upcoming";

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-3xl">
        <LearnerSurfaceHeader campusLabel={tenantDisplayName} ticketLabel><StudentSessionActions /></LearnerSurfaceHeader>
      </div>
      <article className="event-ticket mx-auto w-full max-w-3xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <header className="border-b border-slate-200 pb-5">

          <p className="mt-3 text-sm font-semibold text-slate-700">
            {eventStatus(event, now)}
          </p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight wrap-anywhere">
            {event.title}
          </h1>
        </header>
        {media&&<EventMediaDetail key={media.sample} value={media}/>}

        <dl className="mt-6 space-y-4 text-sm leading-6 text-slate-700">
          <div>
            <dt className="font-semibold text-slate-950">{studentEventsContent.detail.when}</dt>
            <dd>
              <EventDateTime
                value={event.startsAt}
                timeZone={tenantTimezone}
              />
              {event.endsAt ? (
                <>
                  {" "}
                  <span>{studentEventsContent.detail.timeRangeSeparator}</span>{" "}
                  <EventDateTime
                    value={event.endsAt}
                    timeZone={tenantTimezone}
                  />
                </>
              ) : null}
            </dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-950">{studentEventsContent.detail.venue}</dt>
            <dd className="whitespace-pre-wrap wrap-anywhere">{event.venue}</dd>
          </div>
          {event.organiserName ? (
            <div>
              <dt className="font-semibold text-slate-950">{studentEventsContent.organiser}</dt>
              <dd className="wrap-anywhere">{event.organiserName}</dd>
            </div>
          ) : null}
          {event.lifecycle === "postponed" && event.postponedFrom ? (
            <div>
              <dt className="font-semibold text-slate-950">
                {studentEventsContent.postponedFrom}
              </dt>
              <dd>
                <EventDateTime
                  value={event.postponedFrom}
                  timeZone={tenantTimezone}
                />
              </dd>
            </div>
          ) : null}
        </dl>

        <p className="mt-2 text-sm text-slate-600">
          {studentEventsContent.detail.timeZoneLabel(tenantTimezone)}
        </p>
        <section className="mt-8 border-t border-slate-200 pt-6">
          <h2 className="text-lg font-semibold">{studentEventsContent.detail.about}</h2>
          <div className="mt-3 space-y-7 whitespace-pre-wrap leading-7 text-slate-700 wrap-anywhere">
            {descriptionParagraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>
        </section>

        {calendarFile!==null&&<EventCalendarDownload file={calendarFile}/>}
        {localReadOnlyProof ? <section aria-label="Read-only test" className="mt-6"><DemoNotice><p className="cp-caption">{remoteHostedProof?'Fictional hosted-test proof.':'Fictional local hosted-test proof.'} Event responses are not enabled in this rehearsal.</p></DemoNotice></section> : participation instanceof Promise ? (
          <Suspense
            fallback={(
              <section aria-labelledby="event-response-title" className="mt-8 border-t border-slate-200 pt-6">
                <h2 className="text-lg font-semibold" id="event-response-title">
                  {studentEventsContent.participation.heading}
                </h2>
                <p className="mt-3 text-sm text-slate-700" role="status">
                  {studentEventsContent.participation.loading}
                </p>
              </section>
            )}
          >
            <AwaitEventParticipation {...controlsProps} participation={participation} />
          </Suspense>
        ) : (
          <EventParticipationControls {...controlsProps} participation={participation} />
        )}

        <p className="mt-8 flex flex-wrap gap-x-4">
          {returnToNotifications && (
            <Link prefetch={false} href={notificationCentreHref(tenantSlug, returnNotificationView)} className="inline-flex min-h-11 min-w-11 items-center rounded-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{studentEventsContent.detail.backToNotifications}<NavigationPendingHint /></Link>
          )}
          {returnView==="responses"?<a href={eventListHref(tenantSlug,returnView,query)} className="inline-flex min-h-11 min-w-11 max-w-full items-center rounded-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{studentEventsContent.detail.backToResponses}</a>:<Link prefetch={false}
            href={eventListHref(tenantSlug, returnView, query, normalizeEventMonth(searchMonth),searchAfterId,searchBeforeId)}
            className="inline-flex min-h-11 min-w-11 items-center rounded-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
          >
            {returnView === "past" ? studentEventsContent.detail.backToPast : returnView === "week" ? studentEventsContent.detail.backToWeek : returnView === "month" ? studentEventsContent.detail.backToMonth : studentEventsContent.detail.backToEvents}
          <NavigationPendingHint /></Link>}
        </p>
      </article>
    </main>
  );
}

export function EventsUnavailableState({restartHref}:Readonly<{restartHref?:string}>={}) {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-950">
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6">
        <h1 className="text-2xl font-semibold">{studentEventsContent.eventsUnavailable.heading}</h1>
        <p className="mt-3 leading-7 text-slate-700">
          {studentEventsContent.eventsUnavailable.message}
          {restartHref&&<span className="block mt-3"><Link prefetch={false} href={restartHref} className="inline-flex min-h-11 items-center underline font-semibold">Restart event list<NavigationPendingHint /></Link></span>}
        </p>
        <p className="mt-5">
          <TenantHomeLink />
        </p>
      </div>
    </main>
  );
}

export function EventsErrorState({
  returnToEventsTenantSlug,
}: Readonly<{ returnToEventsTenantSlug?: string }>) {
  const isResolvedDetailError = returnToEventsTenantSlug !== undefined;

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-950">
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6">
        <h1 className="text-2xl font-semibold">
          {isResolvedDetailError
            ? studentEventsContent.eventsError.detailHeading
            : studentEventsContent.eventsError.heading}
        </h1>
        <p className="mt-3 leading-7 text-slate-700">
          {isResolvedDetailError
            ? studentEventsContent.eventsError.detailMessage
            : studentEventsContent.eventsError.message}
        </p>
        <p className="mt-5 flex flex-wrap gap-4">
          <a
            href=""
            className="inline-flex min-h-11 min-w-11 items-center rounded-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
          >
            {studentEventsContent.eventsError.tryAgain}
          </a>
          {returnToEventsTenantSlug === undefined ? null : (
            <Link prefetch={false}
              href={
                "/events?tenant=" + encodeURIComponent(returnToEventsTenantSlug)
              }
              className="inline-flex min-h-11 min-w-11 items-center rounded-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
            >
              {studentEventsContent.detail.backToEvents}
            <NavigationPendingHint /></Link>
          )}
          <TenantHomeLink />
        </p>
      </div>
    </main>
  );
}

export function EventUnavailableState({
  tenantSlug,
}: Readonly<{ tenantSlug: string }>) {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-950">
      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6">
        <h1 className="text-2xl font-semibold">{studentEventsContent.eventUnavailable.heading}</h1>
        <p className="mt-3 leading-7 text-slate-700">
          {studentEventsContent.eventUnavailable.message}
        </p>
        <p className="mt-5">
          <Link prefetch={false}
            href={"/events?tenant=" + encodeURIComponent(tenantSlug)}
            className="inline-flex min-h-11 min-w-11 items-center rounded-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
          >
            {studentEventsContent.eventUnavailable.backToEvents}
          <NavigationPendingHint /></Link>
        </p>
      </div>
    </main>
  );
}
