import { PassThrough } from "node:stream";
import { cloneElement, type ReactElement } from "react";
import { renderToPipeableStream, renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/actions", () => ({ signOutAction: vi.fn() }));

import type { EventDetailParticipation } from "@/components/events/event-surfaces";

// Normalize only the approved decorative accent span, preserving all content, IDs and other markup.
const posterText=(markup:string)=>markup.replace(/<span class="cp-poster-accent">([^<]*)<\/span>/g,"$1");

const state = vi.hoisted(() => ({
  localReadOnlyProof: false,
  access: null as unknown,
  contextRequests: [] as unknown[],
  eventServicesModuleEvaluated: false,
  eventServicesCreated: 0,
  listCalls: [] as unknown[],
  detailCalls: [] as unknown[],
  listResult: null as unknown,
  detailResult: null as unknown,
  listThrows: false,
  detailThrows: false,
  detailErrorMessage: "private persistence details",
  ownParticipationCalls: [] as unknown[],
  ownParticipationResult: null as unknown,
  ownParticipationThrows: false,
  ownParticipationDeferred: null as Promise<unknown> | null,
}));

vi.mock("next/server", () => ({
  connection: vi.fn(async () => undefined),
}));

vi.mock("next/navigation", () => ({
  redirect: (destination: string) => {
    throw new Error("REDIRECT:" + destination);
  },
}));

vi.mock("@/server/config/local-hosted-proof-contract", () => ({ readLocalHostedTestContract: () => state.localReadOnlyProof ? {} : null }));

vi.mock("@/server/context/student-home-context", () => ({
  resolveStudentHomeContext: async (input: unknown) => {
    state.contextRequests.push(input);
    return state.access;
  },
}));

vi.mock("@/server/events/create-event-services", () => {
  state.eventServicesModuleEvaluated = true;
  return {
    createEventServices: () => {
      state.eventServicesCreated += 1;
      return {
        reads: {
          listEvents: async (input: unknown) => {
            state.listCalls.push(input);
            if (state.listThrows) {
              throw new Error("private persistence details");
            }
            return state.listResult;
          },
          getEventForRead: async (input: unknown) => {
            state.detailCalls.push(input);
            if (state.detailThrows) {
              throw new Error(state.detailErrorMessage);
            }
            return state.detailResult;
          },
        },
      };
    },
  };
});

vi.mock("@/server/events/create-event-rsvp-services", () => ({
  createEventRsvpServices: () => ({
    participation: {
      getOwnParticipation: async (input: unknown) => {
        state.ownParticipationCalls.push(input);
        if (state.ownParticipationThrows) {
          throw new Error("private participation persistence details");
        }
        if (state.ownParticipationDeferred !== null) {
          return state.ownParticipationDeferred;
        }
        return state.ownParticipationResult;
      },
    },
  }),
}));

const tenantAId = "00000000-0000-4000-8000-000000000001";
const membershipAId = "00000000-0000-4000-8000-000000000002";
const eventId = "00000000-0000-4000-8000-000000000011";
const tenantContext = {
  identitySubjectId: "synthetic-student",
  tenantId: tenantAId,
  membershipId: membershipAId,
  tenantStatus: "active",
  membershipStatus: "verified",
  assuranceLevel: "L2",
} as const;

const eventProjection = {
  id: eventId,
  tenantId: tenantAId,
  version: 1,
  title: "Welcome gathering",
  description: "Meet the campus community.",
  venue: "Main Hall",
  startsAt: new Date("2026-12-01T08:30:00.000Z"),
  endsAt: new Date("2026-12-01T10:00:00.000Z"),
  campusId: "00000000-0000-4000-8000-000000000003",
  organiserId: null,
  organiserName: null,
  visibility: "MEMBERS",
  rsvpEnabled: false,
  lifecycle: "published",
  postponedFrom: null,
  past: false,
};

function readyAccess() {
  return {
    status: "READY",
    tenantSlug: "campus-a",
    request: {
      context: tenantContext,
      tenantFacts: {
        tenantId: tenantAId,
        tenantStatus: "active",
        publicSurfacePermitted: false,
        onLeaveReadEnabled: false,
        alumniPublicReadEnabled: false,
      },
      tenantDisplayName: "Campus A",
      tenantTimezone: "Pacific/Kiritimati",
    },
  };
}

function expectState(output: unknown, componentName: string): void {
  expect(output).toMatchObject({ type: expect.any(Function) });
  expect((output as { type?: { name?: string } }).type?.name).toBe(
    componentName,
  );
}

function markup(output: unknown): string {
  return renderToStaticMarkup(output as never);
}

async function settledMarkup(output: unknown): Promise<string> {
  const element = output as ReactElement<{
    participation: EventDetailParticipation | Promise<EventDetailParticipation>;
  }>;
  return markup(cloneElement(element, {
    participation: await element.props.participation,
  }));
}

function expectCampusHomeLink(html: string): void {
  const campusHomeLink = html.match(/<a\b[^>]*>Campus Home<\/a>/)?.[0];
  expect(campusHomeLink).toBeDefined();
  expect(campusHomeLink).toContain("href=\"/\"");
  expect(campusHomeLink).toContain("min-h-11");
  expect(campusHomeLink).toContain("min-w-11");
  expect(campusHomeLink).toContain("focus-visible:outline-2");
  expect(campusHomeLink).toContain("focus-visible:outline-offset-4");
  expect(campusHomeLink).toContain("focus-visible:outline-slate-950");
  expect(html.match(/<a\b/g)).toHaveLength(2);
}

function resetState(): void {
  state.localReadOnlyProof = false;
  state.access = { status: "DENIED" };
  state.contextRequests.length = 0;
  state.eventServicesModuleEvaluated = false;
  state.eventServicesCreated = 0;
  state.listCalls.length = 0;
  state.detailCalls.length = 0;
  state.listResult = null;
  state.detailResult = null;
  state.listThrows = false;
  state.detailThrows = false;
  state.detailErrorMessage = "private persistence details";
  state.ownParticipationCalls.length = 0;
  state.ownParticipationResult = { ok: true, state: null, participationVersion: 0 };
  state.ownParticipationThrows = false;
  state.ownParticipationDeferred = null;
}

describe("Student Event route trusted-context guards", () => {
  beforeEach(() => {
    vi.resetModules();
    resetState();
  });

  it("renders only admitted local proof Events and does not read own participation", async () => {
    state.localReadOnlyProof = true;
    state.access = readyAccess();
    state.listResult = { outcome: "OK", items: [eventProjection] };
    state.detailResult = { outcome: "FOUND", event: { ...eventProjection, rsvpEnabled: true } };
    const { default: listRoute } = await import("./page");
    const list = await listRoute({ searchParams: Promise.resolve({ view: "responses" }) });
    expect(list.props).toMatchObject({ localReadOnlyProof: true, view: "upcoming" });
    expect(markup(list)).toContain("Event listings are read-only.");
    expect(markup(list)).not.toContain("Personal event participation");
    const { default: detailRoute } = await import("./[eventId]/page");
    const detail = await detailRoute({ params: Promise.resolve({ eventId }), searchParams: Promise.resolve({ view: "responses" }) });
    expect(detail.props).toMatchObject({localReadOnlyProof:true,fictionalCalendarDownload:true});
    expect(markup(detail)).toContain("Event responses are not enabled");
    expect(state.ownParticipationCalls).toEqual([]);
  });

  it.each([
    ["AUTH_REQUIRED", "/sign-in"],
    ["SELECTION_REQUIRED", "/select-university"],
  ])("redirects list and detail for %s before Event persistence loads", async (status, destination) => {
    state.access = { status };
    const { default: listRoute } = await import("./page");
    const { default: detailRoute } = await import("./[eventId]/page");

    await expect(
      listRoute({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow("REDIRECT:" + destination);
    await expect(
      detailRoute({
        params: Promise.resolve({ eventId }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toThrow("REDIRECT:" + destination);

    expect(state.eventServicesModuleEvaluated).toBe(false);
    expect(state.eventServicesCreated).toBe(0);
    expect(state.listCalls).toEqual([]);
    expect(state.detailCalls).toEqual([]);
  });

  it.each([
    ["DENIED", "EventsUnavailableState"],
    ["UNAVAILABLE", "EventsErrorState"],
  ])("renders safe list and detail %s states before Event persistence loads", async (status, componentName) => {
    state.access = { status };
    const requestHints = {
      tenant: "PRIVATE_TENANT_HINT_CANARY",
      query: "PRIVATE_QUERY_HINT_CANARY",
    };
    const eventPathHint = "PRIVATE_EVENT_PATH_CANARY";
    const { default: listRoute } = await import("./page");
    const { default: detailRoute } = await import("./[eventId]/page");

    const outputs = [
      await listRoute({ searchParams: Promise.resolve(requestHints) }),
      await detailRoute({
        params: Promise.resolve({ eventId: eventPathHint }),
        searchParams: Promise.resolve(requestHints),
      }),
    ];
    for (const output of outputs) {
      expectState(output, componentName);
      const html = markup(output);
      if (status === "UNAVAILABLE") {
        expect(html).toContain(">Events unavailable</h1>");
        expect(html).toContain("We couldn’t load events right now.");
        expect(html).toContain('<a href=""');
        expect(html).toContain(">Try again</a>");
        expectCampusHomeLink(html);
        expect(html).not.toContain("private persistence details");
        expect(html).not.toContain(requestHints.tenant);
        expect(html).not.toContain(requestHints.query);
        expect(html).not.toContain(eventPathHint);
      } else {
        expect(html).toContain("We can’t show events for this request.");
        const campusHomeLink = html.match(/<a\b[^>]*>Campus Home<\/a>/)?.[0];
        expect(campusHomeLink).toBeDefined();
        expect(campusHomeLink).toContain('href="/"');
        expect(html.match(/<a\b/g)).toHaveLength(1);
        expect(html).not.toContain(requestHints.tenant);
        expect(html).not.toContain(requestHints.query);
        expect(html).not.toContain(eventPathHint);
      }
    }
    expect(state.eventServicesModuleEvaluated).toBe(false);
    expect(state.eventServicesCreated).toBe(0);
    expect(state.listCalls).toEqual([]);
    expect(state.detailCalls).toEqual([]);
    expect(state.ownParticipationCalls).toEqual([]);
  });

  it("uses only a parsed visible Event page hint for Upcoming/Past and rejects ambiguous hints",async()=>{
    state.access=readyAccess();
    state.listResult={outcome:"OK",items:[eventProjection],pagination:{nextAfterId:eventProjection.id,complete:true}};
    const {default:route}=await import("./page");
    const result=await route({searchParams:Promise.resolve({tenant:"campus-a",after:eventProjection.id})});
    expect(state.listCalls[0]).toMatchObject({tenantId:tenantAId,viewer:{kind:"membership",context:tenantContext},page:{afterId:eventProjection.id}});
    expect((result as {props:Record<string,unknown>}).props.pagination).toEqual({afterId:eventProjection.id,nextAfterId:eventProjection.id,complete:true});
    state.listCalls.length=0;
    await route({searchParams:Promise.resolve({view:"past",q:"  CAFE\u0301 ",before:eventProjection.id})});
    expect(state.listCalls[0]).toMatchObject({pastOnly:true,page:{afterId:null,beforeId:eventProjection.id,searchQuery:"café"}});
    state.listCalls.length=0;
    await route({searchParams:Promise.resolve({before:eventProjection.id,after:eventProjection.id})});
    expect(state.listCalls).toEqual([]);
    await route({searchParams:Promise.resolve({q:["ambiguity","other"]})});
    expect(state.listCalls).toEqual([]);
    await route({searchParams:Promise.resolve({after:[eventProjection.id,eventProjection.id]})});
    expect(state.listCalls).toEqual([]);
    await route({searchParams:Promise.resolve({view:"month",after:eventProjection.id})});
    expect(state.listCalls[0]).not.toHaveProperty("page");
  });
  it("uses only the resolved Tenant, Membership, and tenant facts for discovery", async () => {
    state.access = readyAccess();
    state.listResult = { outcome: "OK", items: [eventProjection] };
    const { default: route } = await import("./page");
    const output = await route({
      searchParams: Promise.resolve({ tenant: "campus-b" }),
    });

    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "campus-b" },
    ]);
    expect(state.listCalls).toHaveLength(1);
    expect(state.listCalls[0]).toMatchObject({
      tenantId: tenantAId,
      viewer: { kind: "membership", context: tenantContext },
      tenantFacts: readyAccess().request.tenantFacts,
      surface: "discover",
      limit: 50,
      now: expect.any(Date),
    });
    const listProps = (output as { props: Record<string, unknown> }).props;
    expect(listProps).toMatchObject({
      tenantSlug: "campus-a",
      tenantDisplayName: "Campus A",
      tenantTimezone: "Pacific/Kiritimati",
      items: [eventProjection],
      now: expect.any(Date),
    });
    expect(listProps.now).toBe(
      (state.listCalls[0] as { now: Date }).now,
    );
  });

  it("rejects duplicate tenant hints without loading Event persistence", async () => {
    state.access = { status: "DENIED" };
    const { default: route } = await import("./page");

    const output = await route({
      searchParams: Promise.resolve({
        tenant: ["campus-a", "campus-b"],
      }),
    });
    expectState(output, "EventsUnavailableState");
    expect(markup(output)).not.toContain("Try again");
    expect(markup(output)).not.toContain('href=""');
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "" },
    ]);
    expect(state.eventServicesModuleEvaluated).toBe(false);
    expect(state.listCalls).toEqual([]);
  });

  it("renders an empty collection and actionable safe list errors", async () => {
    state.access = readyAccess();
    state.listResult = { outcome: "OK", items: [] };
    const { default: route } = await import("./page");

    const empty = await route({ searchParams: Promise.resolve({}) });
    expect(markup(empty)).toContain("No events are available right now.");

    state.listThrows = true;
    const requestHints = {
      tenant: "campus-a",
      query: "PRIVATE_LIST_QUERY_CANARY",
    };
    const output = await route({ searchParams: Promise.resolve(requestHints) });
    expectState(output, "EventsErrorState");
    const html = markup(output);
    expect(html).toContain(">Events unavailable</h1>");
    expect(html).toContain("We couldn’t load events right now.");
    expect(html).toContain('<a href=""');
    expect(html).toContain(">Try again</a>");
    expectCampusHomeLink(html);
    expect(html).not.toContain("private persistence details");
    expect(html).not.toContain(requestHints.tenant);
    expect(html).not.toContain(requestHints.query);
    expect(state.listCalls).toHaveLength(2);
    expect(state.eventServicesCreated).toBe(2);
  });

  it("reads detail under the resolved Tenant and displays trusted timezone context", async () => {
    state.access = readyAccess();
    state.detailResult = { outcome: "FOUND", event: eventProjection };
    const { default: route } = await import("./[eventId]/page");
    const output = await route({
      params: Promise.resolve({ eventId }),
      searchParams: Promise.resolve({ tenant: "campus-b" }),
    });

    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "campus-b" },
    ]);
    expect(state.detailCalls).toHaveLength(1);
    expect(state.detailCalls[0]).toMatchObject({
      tenantId: tenantAId,
      eventId,
      viewer: { kind: "membership", context: tenantContext },
      tenantFacts: readyAccess().request.tenantFacts,
      now: expect.any(Date),
    });
    const routeProps = (output as { props: Record<string, unknown> }).props;
    expect(routeProps).toMatchObject({
      tenantSlug: "campus-a",
      tenantDisplayName: "Campus A",
      tenantTimezone: "Pacific/Kiritimati",
      event: eventProjection,
    });
    expect(routeProps.now).toBe(
      (state.detailCalls[0] as { now: Date }).now,
    );
    expect(routeProps.participation).toBeInstanceOf(Promise);
    expect(await routeProps.participation).toMatchObject({
      status: "READY",
      state: null,
      participationVersion: 0,
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
    expect(state.ownParticipationCalls).toEqual([{
      trustedContext: tenantContext,
      eventId,
    }]);
  });

  it("returns malformed Event IDs to the resolved Events page before persistence loads", async () => {
    state.access = readyAccess();
    const malformedEventId = "malformed-event-id-canary";
    const { default: route } = await import("./[eventId]/page");
    const output = await route({
      params: Promise.resolve({ eventId: malformedEventId }),
      searchParams: Promise.resolve({}),
    });

    expectState(output, "EventUnavailableState");
    const html = markup(output);
    expect(html).toContain(">Event unavailable</h1>");
    expect(html).toContain("This event is not available.");
    expect(html).toContain('href="/events?tenant=campus-a"');
    expect(html).toContain(">Back to Events</a>");
    expect(html).not.toContain(malformedEventId);
    expect(html).not.toContain("Try again");
    expect(html).not.toContain('href=""');
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: undefined },
    ]);
    expect(state.eventServicesModuleEvaluated).toBe(false);
    expect(state.eventServicesCreated).toBe(0);
    expect(state.listCalls).toEqual([]);
    expect(state.detailCalls).toEqual([]);
    expect(state.ownParticipationCalls).toEqual([]);
  });

  it("streams authorized ongoing Event details while the own-participation read is pending", async () => {
    state.access = readyAccess();
    const observed = Date.now();
    const startsAt = new Date(observed - 60 * 60 * 1000);
    state.detailResult = {
      outcome: "FOUND",
      event: {
        ...eventProjection,
        rsvpEnabled: true,
        startsAt,
        endsAt: new Date(observed + 60 * 60 * 1000),
      },
    };
    let resolveOwnParticipation: ((value: unknown) => void) | undefined;
    let ownParticipationSettled = false;
    const ownParticipationPending = new Promise<unknown>((resolve) => {
      resolveOwnParticipation = resolve;
    });
    state.ownParticipationDeferred = ownParticipationPending;

    const { default: route } = await import("./[eventId]/page");
    const output = await route({
      params: Promise.resolve({ eventId }),
      searchParams: Promise.resolve({}),
    });
    const destination = new PassThrough();
    destination.setEncoding("utf8");
    let streamedMarkup = "";
    destination.on("data", (chunk: string) => {
      streamedMarkup += chunk;
    });

    function settleOwnParticipation(value: unknown): void {
      if (ownParticipationSettled) return;
      ownParticipationSettled = true;
      resolveOwnParticipation?.(value);
    }

    function waitForMarkup(expected: string): Promise<void> {
      if (streamedMarkup.includes(expected)) return Promise.resolve();
      return new Promise((resolve, reject) => {
        const onData = () => {
          if (!streamedMarkup.includes(expected)) return;
          destination.off("data", onData);
          destination.off("end", onEnd);
          destination.off("error", onError);
          resolve();
        };
        const onEnd = () => {
          destination.off("data", onData);
          destination.off("error", onError);
          reject(new Error(`Stream ended before ${expected} arrived.`));
        };
        const onError = (error: Error) => {
          destination.off("data", onData);
          destination.off("end", onEnd);
          reject(error);
        };
        destination.on("data", onData);
        destination.once("end", onEnd);
        destination.once("error", onError);
      });
    }

    let renderer: ReturnType<typeof renderToPipeableStream> | undefined;
    let rejectRenderFailure: (error: unknown) => void = () => {};
    const renderFailure = new Promise<never>((_resolve, reject) => {
      rejectRenderFailure = reject;
    });
    const shellMarkup = waitForMarkup("Checking your response…");
    const shellReady = new Promise<void>((resolve, reject) => {
      renderer = renderToPipeableStream(output as ReactElement, {
        onShellReady: () => {
          renderer?.pipe(destination);
          resolve();
        },
        onShellError: reject,
        onError: rejectRenderFailure,
      });
    });

    try {
      await Promise.race([Promise.all([shellReady, shellMarkup]), renderFailure]);

      expect(posterText(streamedMarkup)).toContain("Welcome gathering");
      expect(streamedMarkup).toContain("Meet the campus community.");
      const expectedSchedule = new Intl.DateTimeFormat("en-GB", {
        timeZone: "Pacific/Kiritimati",
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZoneName: "short",
      }).format(startsAt);
      expect(streamedMarkup).toContain(expectedSchedule);
      expect(streamedMarkup).toContain('href="/events?tenant=campus-a"');
      expect(streamedMarkup).toContain("Checking your response…");
      expect(streamedMarkup.match(/<button\b/g) ?? []).toHaveLength(1);
      expect(streamedMarkup).toContain(">Sign out</button>");
      expect(streamedMarkup).not.toContain('name="requestedState"');

      const responseMarkup = waitForMarkup("Your response: Interested.");
      settleOwnParticipation({
        ok: true,
        state: "interested",
        participationVersion: 5,
      });
      await Promise.race([responseMarkup, renderFailure]);

      expect(streamedMarkup).toContain("Your response: Interested.");
      expect(streamedMarkup).toContain(">Going</button>");
      expect(streamedMarkup).toContain(">Withdraw response</button>");
      expect(state.ownParticipationCalls).toEqual([{
        trustedContext: tenantContext,
        eventId,
      }]);
    } finally {
      settleOwnParticipation({
        ok: true,
        state: "interested",
        participationVersion: 5,
      });
      renderer?.abort();
      if (!destination.destroyed && !destination.writableEnded) {
        destination.end();
      }
    }
  });

  it("keeps missing, foreign, draft, and audience-ineligible detail denials identical", async () => {
    state.access = readyAccess();
    state.detailResult = { outcome: "NOT_FOUND" };
    const { default: route } = await import("./[eventId]/page");
    const unavailable = [];

    for (const requestedEventId of [
      "00000000-0000-4000-8000-000000000021",
      "00000000-0000-4000-8000-000000000022",
      "00000000-0000-4000-8000-000000000023",
      "00000000-0000-4000-8000-000000000024",
    ]) {
      unavailable.push(
        await route({
          params: Promise.resolve({ eventId: requestedEventId }),
          searchParams: Promise.resolve({ tenant: "campus-a" }),
        }),
      );
    }

    const rendered = unavailable.map(markup);
    expect(rendered.every((value) => value === rendered[0])).toBe(true);
    expect(rendered[0]).toContain("This event is not available.");
    expect(rendered.join(" ")).not.toContain("Try again");
    expect(rendered.join(" ")).not.toContain('href=""');
    expect(rendered.join(" ")).not.toContain("00000000-0000-4000-8000-000000000021");
    expect(state.detailCalls).toHaveLength(4);
    expect(state.detailCalls).toMatchObject([
      { tenantId: tenantAId, eventId: "00000000-0000-4000-8000-000000000021" },
      { tenantId: tenantAId, eventId: "00000000-0000-4000-8000-000000000022" },
      { tenantId: tenantAId, eventId: "00000000-0000-4000-8000-000000000023" },
      { tenantId: tenantAId, eventId: "00000000-0000-4000-8000-000000000024" },
    ]);
    expect(state.ownParticipationCalls).toEqual([]);
  });

  it("offers a scoped return to Events when the detail read fails after university resolution", async () => {
    state.access = readyAccess();
    state.detailThrows = true;
    const requestHints = {
      query: "PRIVATE_DETAIL_QUERY_CANARY",
    };
    const { default: route } = await import("./[eventId]/page");
    const output = await route({
      params: Promise.resolve({ eventId }),
      searchParams: Promise.resolve(requestHints),
    });

    expectState(output, "EventsErrorState");
    const html = markup(output);
    expect(html).toContain(">Event details unavailable</h1>");
    expect(html).toContain("We couldn’t load this event right now.");
    const actions = Array.from(
      html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g),
      (match) => ({ destination: match[1], label: match[2] }),
    );
    expect(actions).toEqual([
      { destination: "", label: "Try again" },
      { destination: "/events?tenant=campus-a", label: "Back to Events" },
      { destination: "/", label: "Campus Home" },
    ]);
    expect(html).not.toContain("private persistence details");
    expect(html).not.toContain(requestHints.query);
    expect(html).not.toContain(eventId);
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: undefined },
    ]);
    expect(state.detailCalls).toHaveLength(1);
    expect(state.ownParticipationCalls).toEqual([]);
  });

  it.each(["throws", "returns PERSISTENCE_FAILED"] as const)(
    "keeps the event readable and offers a scoped retry when the own-participation read %s",
    async (failureMode) => {
      state.access = readyAccess();
      state.detailResult = {
        outcome: "FOUND",
        event: {
          ...eventProjection,
          rsvpEnabled: true,
          startsAt: new Date("2099-12-01T08:30:00.000Z"),
          endsAt: null,
        },
      };
      if (failureMode === "throws") {
        state.ownParticipationThrows = true;
      } else {
        state.ownParticipationResult = {
          ok: false,
          error: "PERSISTENCE_FAILED",
        };
      }
      const { default: route } = await import("./[eventId]/page");
      const output = await route({
        params: Promise.resolve({ eventId }),
        searchParams: Promise.resolve({}),
      });

      const html = await settledMarkup(output);
      expect(posterText(html)).toContain("Welcome gathering");
      expect(html).toContain("Your response status is unavailable right now.");
      expect(html).toContain(`href="/events/${eventId}?tenant=campus-a"`);
      expect(html).toContain(">Reload event</a>");
      expect(html).not.toContain("No response yet.");
      expect(html).not.toContain('name="requestedState"');
    },
  );

  it("uses each authorized Event title for metadata and reads in the resolved context", async () => {
    state.access = readyAccess();
    const detailRoute = await import("./[eventId]/page");
    expect(detailRoute).not.toHaveProperty("metadata");
    const events = [
      {
        id: "00000000-0000-4000-8000-000000000012",
        title: "Careers fair",
      },
      {
        id: "00000000-0000-4000-8000-000000000013",
        title: "Study skills workshop",
      },
    ];

    for (const event of events) {
      state.detailResult = {
        outcome: "FOUND",
        event: { ...eventProjection, id: event.id, title: event.title },
      };
      const metadata = await detailRoute.generateMetadata({
        params: Promise.resolve({ eventId: event.id }),
        searchParams: Promise.resolve({ tenant: "campus-b" }),
      });

      expect(metadata).toEqual({ title: `${event.title} | CampusHub` });
      expect(state.detailCalls.at(-1)).toMatchObject({
        tenantId: tenantAId,
        eventId: event.id,
        viewer: { kind: "membership", context: tenantContext },
        tenantFacts: readyAccess().request.tenantFacts,
        now: expect.any(Date),
      });
      expect(state.ownParticipationCalls).toEqual([]);
    }

    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "campus-b" },
      { mode: "current", expectedTenantSlug: "campus-b" },
    ]);
    expect(state.detailCalls).toHaveLength(2);
    expect(state.ownParticipationCalls).toEqual([]);
  });

  it.each([
    ["AUTH_REQUIRED", eventId],
    ["SELECTION_REQUIRED", eventId],
    ["DENIED", eventId],
    ["UNAVAILABLE", eventId],
    ["READY", "malformed-event-id-canary"],
  ] as const)(
    "uses fixed fallback metadata for %s access or an invalid Event ID",
    async (status, requestedEventId) => {
      state.access = status === "READY" ? readyAccess() : { status };
      const { generateMetadata } = await import("./[eventId]/page");
      const metadata = await generateMetadata({
        params: Promise.resolve({ eventId: requestedEventId }),
        searchParams: Promise.resolve({ tenant: "PRIVATE_TENANT_HINT_CANARY" }),
      });

      expect(metadata).toEqual({ title: "Event details | CampusHub" });
      expect(state.eventServicesModuleEvaluated).toBe(false);
      expect(state.eventServicesCreated).toBe(0);
      expect(state.listCalls).toEqual([]);
      expect(state.detailCalls).toEqual([]);
      expect(state.ownParticipationCalls).toEqual([]);
    },
  );

  it.each(["NOT_FOUND", "THROWN_READ"] as const)(
    "uses fixed fallback metadata for %s Event reads without exposing canaries",
    async (failureMode) => {
      state.access = readyAccess();
      if (failureMode === "NOT_FOUND") {
        state.detailResult = { outcome: "NOT_FOUND" };
      } else {
        state.detailThrows = true;
        state.detailErrorMessage = "PRIVATE_EXCEPTION_CANARY";
      }
      const { generateMetadata } = await import("./[eventId]/page");
      const metadata = await generateMetadata({
        params: Promise.resolve({ eventId }),
        searchParams: Promise.resolve({ query: "PRIVATE_QUERY_CANARY" }),
      });

      expect(metadata).toEqual({ title: "Event details | CampusHub" });
      const metadataText = JSON.stringify(metadata);
      expect(metadataText).not.toContain("PRIVATE_QUERY_CANARY");
      expect(metadataText).not.toContain("PRIVATE_EXCEPTION_CANARY");
      expect(state.eventServicesCreated).toBe(1);
      expect(state.detailCalls).toHaveLength(1);
      expect(state.ownParticipationCalls).toEqual([]);
    },
  );
});

describe("Student Events next seven campus dates", () => {
  beforeEach(() => {
    vi.resetModules();
    resetState();
  });

  it("restricts the same authorized Upcoming projection to seven campus dates across year-end", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-31T10:01:00.000Z"));
    try {
      state.access = readyAccess(); // Pacific/Kiritimati, UTC+14: today is Jan 1.
      const projected = (suffix: string, title: string, instant: string) => ({
        ...eventProjection, id: "00000000-0000-4000-8000-0000000000" + suffix,
        title, startsAt: new Date(instant), endsAt: null,
      });
      state.listResult = {
        outcome: "OK",
        items: [
          projected("21", "Previous campus date", "2026-12-31T09:59:59.999Z"),
          projected("22", "Welcome new year", "2026-12-31T10:05:00.000Z"),
          projected("23", "Last planning night", "2027-01-07T09:59:59.999Z"),
          projected("24", "Day eight lecture", "2027-01-07T10:00:00.000Z"),
        ],
      };
      const { default: route } = await import("./page");
      const html = markup(await route({ searchParams: Promise.resolve({ tenant: "campus-a", view: "week" }) }));
      expect(state.listCalls).toEqual([expect.objectContaining({ tenantId: tenantAId, viewer: { kind: "membership", context: tenantContext }, pastOnly: false, limit: 50 })]);
      const selected = html.match(/<a\b[^>]*>Next 7 days<\/a>/)?.[0];
      expect(selected).toContain('href="/events?tenant=campus-a&amp;view=week"');
      expect(selected).toContain('aria-current="page"');
      expect(posterText(html)).toContain("Welcome new year");
      expect(posterText(html)).toContain("Last planning night");
      expect(posterText(html)).not.toContain("Previous campus date");
      expect(posterText(html)).not.toContain("Day eight lecture");
      expect(html).toContain('href="/events/00000000-0000-4000-8000-000000000022?tenant=campus-a&amp;view=week"');
    } finally {
      vi.useRealTimers();
    }
  });

  it("composes the week and listed search, and does not label a genuinely empty week as a search miss", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T08:00:00.000Z"));
    try {
      state.access = readyAccess();
      const { default: route } = await import("./page");
      const load = async () => markup(await route({
        searchParams: Promise.resolve({ tenant: "campus-a", view: "week", q: "market" }),
      }));
      state.listResult = { outcome: "OK", items: [
        eventProjection,
        { ...eventProjection, id: "00000000-0000-4000-8000-000000000012", title: "Market later", startsAt: new Date("2026-12-14T08:00:00.000Z"), endsAt: null },
      ] };
      const noMatch = await load();
      expect(noMatch).toContain("No listed events match your search.");
      expect(noMatch).toContain('name="view" value="week"');
      expect(noMatch).toContain('href="/events?tenant=campus-a&amp;view=week"');
      expect(posterText(noMatch)).not.toContain("Market later");
      state.listResult = { outcome: "OK", items: [{ ...eventProjection, title: "Market later", startsAt: new Date("2026-12-14T08:00:00.000Z"), endsAt: null }] };
      expect(await load()).toContain("No listed events start in the next 7 days.");
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(["", "main hall"])("preserves the week return with search %j or without it", async (q) => {
    state.access = readyAccess();
    state.detailResult = { outcome: "FOUND", event: eventProjection };
    const { default: route } = await import("./[eventId]/page");
    const html = await settledMarkup(await route({
      params: Promise.resolve({ eventId }),
      searchParams: Promise.resolve({ tenant: "campus-a", view: "week", ...(q ? { q } : {}) }),
    }));
    const suffix = q ? "&amp;q=main%20hall" : "";
    expect(html).toMatch(new RegExp('href="/events\\?tenant=campus-a&amp;view=week' + suffix + '"[^>]*>Back to Next 7 days<'));
    expect(state.detailCalls).toHaveLength(1);
    expect(state.listCalls).toHaveLength(0);
  });

  it("does not treat a repeated view query as the week filter", async () => {
    state.access = readyAccess();
    state.listResult = { outcome: "OK", items: [eventProjection] };
    const { default: route } = await import("./page");
    const html = markup(await route({ searchParams: Promise.resolve({ view: ["week", "past"] }) }));
    const selected = html.match(/<a\b[^>]*>Upcoming<\/a>/)?.[0];
    expect(selected).toContain('href="/events?tenant=campus-a"');
    expect(selected).toContain('aria-current="page"');
    expect(posterText(html)).toContain("Welcome gathering");
    expect(state.listCalls).toEqual([expect.objectContaining({ pastOnly: false, limit: 50 })]);
  });
});

describe("Student Events month planner", () => {
  beforeEach(() => {
    vi.resetModules();
    resetState();
  });

  it("selects only an authorized listed month and links to its matching agenda dates", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-31T09:30:00.000Z"));
    try {
      state.access = readyAccess();
      const projected = (suffix: string, title: string, start: string) => ({
        ...eventProjection, id: "00000000-0000-4000-8000-0000000000"+suffix,
        title, startsAt: new Date(start), endsAt: null,
      });
      state.listResult = { outcome: "OK", items: [
        projected("31", "December gathering", "2026-12-31T09:45:00.000Z"),
        projected("32", "January welcome", "2026-12-31T10:15:00.000Z"),
        projected("33", "January lecture", "2027-01-01T05:30:00.000Z"),
        projected("34", "February sports", "2027-02-02T01:00:00.000Z"),
      ] };
      const { default: route } = await import("./page");
      const html = markup(await route({ searchParams: Promise.resolve({view:"month",month:"2027-01",tenant:"campus-a"}) }));
      expect(state.listCalls).toEqual([expect.objectContaining({tenantId:tenantAId,viewer:{kind:"membership",context:tenantContext},pastOnly:false,limit:50})]);
      expect(html).toContain("January 2027");
      expect(html).toContain('href="#event-day-2027-01-01"');
      expect(html).toContain("2 listed events");
      expect(posterText(html)).toContain("January welcome");
      expect(posterText(html)).toContain("January lecture");
      expect(posterText(html)).not.toContain("December gathering");
      expect(posterText(html)).not.toContain("February sports");
      expect(html).toContain('href="/events/00000000-0000-4000-8000-000000000032?tenant=campus-a&amp;view=month&amp;month=2027-01"');

      const fallback = markup(await route({searchParams:Promise.resolve({view:"month",month:"2030-01"})}));
      expect(posterText(fallback)).toContain("December gathering");
      expect(posterText(fallback)).not.toContain("January welcome");
      expect(fallback).not.toContain("2030-01");
    } finally { vi.useRealTimers(); }
  });

  it("does not show calendar indicators for dates excluded by the selected search", async () => {
    vi.useFakeTimers({toFake:["Date"]});
    vi.setSystemTime(new Date("2026-12-31T09:30:00.000Z"));
    try {
      state.access=readyAccess();
      state.listResult={outcome:"OK",items:[
        {...eventProjection,id:"00000000-0000-4000-8000-000000000041",title:"New Year market",startsAt:new Date("2027-01-01T01:00:00Z"),endsAt:null},
        {...eventProjection,id:"00000000-0000-4000-8000-000000000042",title:"Later lecture",startsAt:new Date("2027-01-04T01:00:00Z"),endsAt:null},
      ]};
      const {default:route}=await import("./page");
      const html=markup(await route({ searchParams:Promise.resolve({view:"month",month:"2027-01",q:"market"}) }));
      expect(html).toContain('name="month" value="2027-01"');
      expect(html).toContain('href="#event-day-2027-01-01"');
      expect(html).not.toContain('href="#event-day-2027-01-04"');
      expect(html).toContain('href="/events?tenant=campus-a&amp;view=month&amp;month=2027-01"');
      expect(posterText(html)).not.toContain("Later lecture");
    } finally { vi.useRealTimers(); }
  });

  it.each(["","main hall"])("retains valid month Back with or without a query (%j)", async(q)=>{
    state.access=readyAccess();
    state.detailResult={outcome:"FOUND",event:eventProjection};
    const {default:route}=await import("./[eventId]/page");
    const html=await settledMarkup(await route({params:Promise.resolve({eventId}),searchParams:Promise.resolve({view:"month",month:"2026-12",...(q?{q}:{})})}));
    const back=html.match(/<a\b[^>]*>Back to Month planner<\/a>/)?.[0];
    expect(back).toContain('href="/events?tenant=campus-a&amp;view=month&amp;month=2026-12'+(q?'&amp;q=main%20hall':'')+'"');
    expect(state.detailCalls).toHaveLength(1);
    expect(state.listCalls).toHaveLength(0);
  });
});


describe("Student Events private own responses view",()=>{
  beforeEach(()=>{vi.resetModules();resetState();});
  it("reads existing own state only in the requested personal view and renders a response on its listed event",async()=>{
    state.access=readyAccess();state.listResult={outcome:"OK",items:[eventProjection]};state.ownParticipationResult={ok:true,state:"going",participationVersion:1};
    const {default:route}=await import("./page");
    const html=markup(await route({searchParams:Promise.resolve({tenant:"campus-a",view:"responses"})}));
    expect(state.listCalls).toEqual([expect.objectContaining({tenantId:tenantAId,viewer:{kind:"membership",context:tenantContext},pastOnly:false,limit:50})]);
    expect(state.ownParticipationCalls).toEqual([{trustedContext:tenantContext,eventId}]);
    expect(html).toContain("Your recorded response: Going");
    expect(html).toContain("1 confirmed response shown");
    expect(html).toContain("Events no longer listed are not included.");
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('href="/events/'+eventId+'?tenant=campus-a&amp;view=responses"');
    expect(html).not.toContain("No recorded responses in the loaded events.");
  });
  it("does not read or display own-state projection on the ordinary list",async()=>{
    state.access=readyAccess();state.listResult={outcome:"OK",items:[eventProjection]};
    const {default:route}=await import("./page");
    const html=markup(await route({searchParams:Promise.resolve({tenant:"campus-a"})}));
    expect(state.ownParticipationCalls).toEqual([]);
    expect(html).not.toContain("Your recorded response:");
    expect(html).toContain("My responses");
  });
  it("keeps unavailable own reads distinct from confirmed empty results",async()=>{
    state.access=readyAccess();state.listResult={outcome:"OK",items:[eventProjection]};
    const {default:route}=await import("./page");
    state.ownParticipationResult={ok:false,error:"PERSISTENCE_FAILED"};
    const unknown=markup(await route({searchParams:Promise.resolve({view:"responses"})}));
    expect(unknown).toContain("Some response statuses could not be checked.");
    expect(unknown).toContain("We could not confirm any responses in the checked list right now.");
    expect(unknown).not.toContain("No recorded responses in the loaded events.");
    expect(unknown).not.toContain(eventProjection.title);
    state.ownParticipationResult={ok:true,state:null,participationVersion:0};
    const empty=markup(await route({searchParams:Promise.resolve({view:"responses"})}));
    expect(empty).toContain("No recorded responses in the loaded events.");
    expect(empty).not.toContain("Some response statuses could not be checked.");
    expect(posterText(empty)).not.toContain(eventProjection.title);
  });
  it("keeps the recorded response separate from a postponed event's current status",async()=>{
    state.access=readyAccess();state.listResult={outcome:"OK",items:[{...eventProjection,lifecycle:"postponed"}]};state.ownParticipationResult={ok:true,state:"interested",participationVersion:1};
    const {default:route}=await import("./page");
    const html=markup(await route({searchParams:Promise.resolve({view:"responses"})}));
    expect(html).toContain("Your recorded response: Interested");
    expect(html).toContain("Postponed");
    expect(posterText(html)).toContain(eventProjection.title);
  });
  it("retains the personal view on detail Back even with an empty search",async()=>{
    state.access=readyAccess();state.detailResult={outcome:"FOUND",event:eventProjection};
    const {default:route}=await import("./[eventId]/page");
    const html=await settledMarkup(await route({params:Promise.resolve({eventId}),searchParams:Promise.resolve({tenant:"campus-a",view:"responses"})}));
    const back=html.match(/<a\b[^>]*>Back to My responses<\/a>/)?.[0];
    expect(back).toContain('href="/events?tenant=campus-a&amp;view=responses"');
  });
});
