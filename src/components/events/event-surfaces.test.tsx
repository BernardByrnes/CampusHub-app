import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import type { EventReadProjection } from "@/application/events/read-events";

import {
  EventDetailPage,
  EventUnavailableState,
  EventsErrorState,
  EventsPage,
} from "./event-surfaces";
import {
  createEventParticipationRecoveryState,
  EventParticipationActionMessage,
} from "./event-participation-controls";

vi.mock("@/server/events/student-rsvp-action", () => ({
  changeStudentEventParticipationAction: vi.fn(),
}));

const tenantId = "11111111-1111-4111-8111-111111111111";
const eventId = "22222222-2222-4222-8222-222222222222";
const membershipId = "55555555-5555-4555-8555-555555555555";
const beforeStart = new Date("2026-12-01T08:29:59.999Z");

function event(
  overrides: Partial<EventReadProjection> = {},
): EventReadProjection {
  return {
    id: eventId,
    tenantId,
    version: 1,
    title: "Welcome gathering",
    description: "Meet the campus community.",
    venue: "Main Hall",
    startsAt: new Date("2026-12-01T08:30:00.000Z"),
    endsAt: new Date("2026-12-01T10:00:00.000Z"),
    campusId: "33333333-3333-4333-8333-333333333333",
    organiserId: null,
    organiserName: null,
    visibility: "MEMBERS",
    rsvpEnabled: false,
    lifecycle: "published",
    postponedFrom: null,
    past: false,
    ...overrides,
  };
}

describe("Student Event presentation", () => {
  it("retains the exact submitted response for an uncertain transport failure", () => {
    const submission = new FormData();
    submission.set("eventId", eventId);
    submission.set("requestedState", "interested");
    submission.set("expectedParticipationVersion", "15");
    submission.set("idempotencyKey", "66666666-6666-4666-8666-666666666666");

    expect(createEventParticipationRecoveryState(submission)).toEqual({
      status: "retry",
      eventId,
      requestedState: "interested",
      expectedParticipationVersion: 15,
      idempotencyKey: "66666666-6666-4666-8666-666666666666",
      message: "We couldn’t confirm whether the save completed. Retry this same response safely.",
    });
  });

  it("requires a reload when an uncertain submission cannot be safely reconstructed", () => {
    const submission = new FormData();
    submission.set("eventId", eventId);
    submission.set("requestedState", "interested");
    submission.set("expectedParticipationVersion", "15");

    expect(createEventParticipationRecoveryState(submission)).toEqual({
      status: "refresh",
      eventId,
      message: "We couldn’t confirm that response. Reload the event to check its current status.",
    });
  });

  it("keeps pending and current-status RSVP messages on their existing native status paths", () => {
    const pendingHtml = renderToStaticMarkup(
      createElement(EventParticipationActionMessage, {
        state: { status: "idle" },
        pending: true,
        eventId,
        tenantSlug: "campus-a",
      }),
    );
    expect(pendingHtml).toContain("Saving your response…");
    expect(pendingHtml).toContain('aria-live="polite"');

    const refreshHtml = renderToStaticMarkup(
      createElement(EventParticipationActionMessage, {
        state: {
          status: "refresh",
          eventId,
          message: "We couldn’t confirm that response. Reload the event to check its current status.",
        },
        pending: false,
        eventId,
        tenantSlug: "campus-a",
      }),
    );
    expect(refreshHtml).toContain("We couldn’t confirm that response.");
    expect(refreshHtml).toContain(">Reload event</a>");
    expect(refreshHtml).toContain(
      `href="/events/${eventId}?tenant=campus-a"`,
    );
  });

  it("offers an accessible native current-page retry for temporary Event errors", () => {
    const html = renderToStaticMarkup(createElement(EventsErrorState));

    expect(html).toContain("We couldn’t load events right now.");
    expect(html).toMatch(/<a href=""[^>]*>Try again<\/a>/);
    expect(html.match(/<a\b/g)).toHaveLength(1);
    expect(html).toContain("focus-visible:outline-2");
    expect(html).not.toContain("PRIVATE_TENANT_HINT_CANARY");
    expect(html).not.toContain("PRIVATE_QUERY_HINT_CANARY");
  });

  it("renders the eligible Event projection with Tenant links and an empty state", () => {
    const html = renderToStaticMarkup(
      createElement(EventsPage, {
        items: [event()],
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
      }),
    );

    expect(html).toContain("Events");
    expect(html).toContain("Campus A");
    expect(html).toContain("Campus Home");
    expect(html).toContain("Welcome gathering");
    expect(html).toContain("Main Hall");
    expect(html).toContain("Upcoming and in-progress events published for your campus.");
    expect(html).toContain("Times shown in Africa/Kampala.");
    expect(html).toContain("Starts:");
    expect(html).toContain("Venue:");
    expect(html).toContain("href=\"/events/22222222-2222-4222-8222-222222222222?tenant=campus-a\"");
    expect(html).toContain("href=\"/?tenant=campus-a\"");
    expect(html).toContain("Africa/Kampala");

    const emptyHtml = renderToStaticMarkup(
      createElement(EventsPage, {
        items: [],
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
      }),
    );
    expect(emptyHtml).toContain("No events are available right now.");
  });

  it("formats dates in the trusted university timezone and shows organiser and lifecycle details", () => {
    const html = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: event({
          organiserId: "44444444-4444-4444-8444-444444444444",
          organiserName: "Student Affairs",
          lifecycle: "postponed",
          postponedFrom: new Date("2026-11-30T08:30:00.000Z"),
        }),
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: {
          status: "READY",
          state: null,
          participationVersion: 0,
          idempotencyKey: "33333333-3333-4333-8333-333333333333",
        },
      }),
    );

    expect(html).toContain("Postponed");
    expect(html).toContain("Student Affairs");
    expect(html).toContain(">When</dt>");
    expect(html).toContain(">Venue</dt>");
    expect(html).toContain(">Organiser</dt>");
    expect(html).toContain("Originally scheduled");
    expect(html).toContain("Times shown in Africa/Kampala.");
    const visibleText = html.replace(/<[^>]*>/g, "");
    expect(visibleText).toContain("11:30");
    expect(visibleText).not.toContain("08:30");

    expect(html).toContain("Meet the campus community.");
    expect(html).toContain("About this event");
    expect(html).toContain("Back to Events");
    expect(html).not.toContain("Going</button>");
    expect(html).not.toContain("Interested</button>");
    expect(html).not.toContain(tenantId);
  });

  it("shows only the current student's confirmed response and response controls", () => {
    const html = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: event({ rsvpEnabled: true }),
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: {
          status: "READY",
          state: "going",
          participationVersion: 2,
          idempotencyKey: "33333333-3333-4333-8333-333333333333",
        },
      }),
    );

    expect(html).toContain("Your response: Going.");
    expect(html).toContain("Interested</button>");
    expect(html).toContain("Withdraw response</button>");
    expect(html).not.toContain("Withdrawn</button>");
    expect(html.replace(/<[^>]*>/g, "")).not.toContain(
      "33333333-3333-4333-8333-333333333333",
    );
    expect(html).not.toContain("goingCount");
    expect(html).not.toContain("interestedCount");
    expect(html).not.toContain(membershipId);
  });

  it.each([
    { label: "just before startsAt", now: new Date("2026-12-01T08:29:59.999Z"), actions: true },
    { label: "exactly at startsAt", now: new Date("2026-12-01T08:30:00.000Z"), actions: false },
    { label: "after startsAt before endsAt", now: new Date("2026-12-01T09:00:00.000Z"), actions: false },
  ])("uses startsAt to close RSVP controls $label while the Event is not past", ({ now, actions }) => {
    const html = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: event({
          rsvpEnabled: true,
          startsAt: new Date("2026-12-01T08:30:00.000Z"),
          endsAt: new Date("2026-12-01T10:00:00.000Z"),
          past: false,
        }),
        now,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: {
          status: "READY",
          state: "interested",
          participationVersion: 3,
          idempotencyKey: "33333333-3333-4333-8333-333333333333",
        },
      }),
    );

    expect(html).toContain("Your response: Interested.");
    expect(html).toContain(actions ? "Upcoming" : "In progress");
    expect(html.includes('name="requestedState"')).toBe(actions);
    if (actions) {
      expect(html).not.toContain("Responses are closed for this event.");
    } else {
      expect(html).toContain("Responses are closed for this event.");
    }
  });

  it.each([
    {
      label: "a published Event before its start",
      overrides: {},
      now: beforeStart,
      status: "Upcoming",
    },
    {
      label: "a published Event after its start and before its end",
      overrides: {
        startsAt: new Date("2026-12-01T08:00:00.000Z"),
        endsAt: new Date("2026-12-01T10:00:00.000Z"),
      },
      now: new Date("2026-12-01T09:00:00.000Z"),
      status: "In progress",
    },
    {
      label: "an ended published Event",
      overrides: { past: true },
      now: new Date("2026-12-01T11:00:00.000Z"),
      status: "Past event",
    },
    {
      label: "a postponed Event even when its prior schedule ended",
      overrides: { lifecycle: "postponed" as const, past: true },
      now: new Date("2026-12-01T11:00:00.000Z"),
      status: "Postponed",
    },
    {
      label: "a cancelled Event even when its prior schedule ended",
      overrides: { lifecycle: "cancelled" as const, past: true },
      now: new Date("2026-12-01T11:00:00.000Z"),
      status: "Cancelled",
    },
  ])("labels $label consistently on the list and detail", ({ overrides, now, status }) => {
    const projection = event(overrides);
    const listHtml = renderToStaticMarkup(
      createElement(EventsPage, {
        items: [projection],
        now,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
      }),
    );
    const detailHtml = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: projection,
        now,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: { status: "UNAVAILABLE" },
      }),
    );

    expect(listHtml).toContain(status);
    expect(detailHtml).toContain(status);
  });

  it("keeps the withdrawn response state label separate from the action copy", () => {
    const html = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: event({ rsvpEnabled: true }),
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: {
          status: "READY",
          state: "withdrawn",
          participationVersion: 4,
          idempotencyKey: "33333333-3333-4333-8333-333333333333",
        },
      }),
    );

    expect(html).toContain("Your response: Withdrawn.");
    expect(html).not.toContain("Withdraw response</button>");
    expect(html).not.toContain('value="withdrawn"');
  });

  it("keeps failed own-state reads unavailable instead of presenting an empty response", () => {
    const html = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: event({ rsvpEnabled: true }),
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: { status: "UNAVAILABLE" },
      }),
    );

    expect(html).toContain("Your response status is unavailable right now.");
    expect(html).not.toContain("No response yet.");
    expect(html).not.toContain("name=\"requestedState\"");
  });

  it("keeps the empty response and closed-event copy visible when no response exists", () => {
    const html = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: event(),
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: {
          status: "READY",
          state: null,
          participationVersion: 0,
          idempotencyKey: "33333333-3333-4333-8333-333333333333",
        },
      }),
    );

    expect(html).toContain("No response yet.");
    expect(html).toContain("Responses are closed for this event.");
  });

  it("renders a tenant-consistent recovery anchor for a refresh-required action result", () => {
    const html = renderToStaticMarkup(
      createElement(EventParticipationActionMessage, {
        state: {
          status: "refresh",
          eventId,
          message: "This response changed on another request.",
        },
        pending: false,
        eventId,
        tenantSlug: "campus-a",
      }),
    );

    expect(html).toContain("Reload event");
    expect(html).toContain('href="/events/22222222-2222-4222-8222-222222222222?tenant=campus-a"');
  });

  it("renders identical detail denial content without exposing the requested ID", () => {
    const first = renderToStaticMarkup(
      createElement(EventUnavailableState, { tenantSlug: "campus-a" }),
    );
    const second = renderToStaticMarkup(
      createElement(EventUnavailableState, { tenantSlug: "campus-a" }),
    );

    expect(first).toBe(second);
    expect(first).toContain("This event is not available.");
    expect(first).not.toContain(eventId);
  });
});
