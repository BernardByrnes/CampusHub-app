import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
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
  ownParticipationCalls: [] as unknown[],
  ownParticipationResult: null as unknown,
  ownParticipationThrows: false,
}));

vi.mock("next/server", () => ({
  connection: vi.fn(async () => undefined),
}));

vi.mock("next/navigation", () => ({
  redirect: (destination: string) => {
    throw new Error("REDIRECT:" + destination);
  },
}));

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
              throw new Error("private persistence details");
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

function resetState(): void {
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
  state.ownParticipationCalls.length = 0;
  state.ownParticipationResult = { ok: true, state: null, participationVersion: 0 };
  state.ownParticipationThrows = false;
}

describe("Student Event route trusted-context guards", () => {
  beforeEach(() => {
    vi.resetModules();
    resetState();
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
    const { default: listRoute } = await import("./page");
    const { default: detailRoute } = await import("./[eventId]/page");

    const outputs = [
      await listRoute({ searchParams: Promise.resolve(requestHints) }),
      await detailRoute({
        params: Promise.resolve({ eventId: "PRIVATE_EVENT_PATH_CANARY" }),
        searchParams: Promise.resolve(requestHints),
      }),
    ];
    for (const output of outputs) {
      expectState(output, componentName);
      const html = markup(output);
      if (status === "UNAVAILABLE") {
        expect(html).toContain('<a href=""');
        expect(html).toContain(">Try again</a>");
        expect(html).not.toContain("private persistence details");
        expect(html).not.toContain(requestHints.tenant);
        expect(html).not.toContain(requestHints.query);
        expect(html).not.toContain("PRIVATE_EVENT_PATH_CANARY");
      } else {
        expect(html).not.toContain("Try again");
        expect(html).not.toContain('href=""');
      }
    }
    expect(state.eventServicesModuleEvaluated).toBe(false);
    expect(state.eventServicesCreated).toBe(0);
    expect(state.listCalls).toEqual([]);
    expect(state.detailCalls).toEqual([]);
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
    expect(html).toContain('<a href=""');
    expect(html).toContain(">Try again</a>");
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
    expect((output as { props: Record<string, unknown> }).props).toMatchObject({
      tenantSlug: "campus-a",
      tenantDisplayName: "Campus A",
      tenantTimezone: "Pacific/Kiritimati",
      event: eventProjection,
      participation: {
        status: "READY",
        state: null,
        participationVersion: 0,
        idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
      },
    });
    expect((output as { props: Record<string, unknown> }).props.now).toBe(
      (state.detailCalls[0] as { now: Date }).now,
    );
    expect(state.ownParticipationCalls).toEqual([{
      trustedContext: tenantContext,
      eventId,
    }]);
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

  it("offers an actionable retry for detail service errors without disclosing storage details", async () => {
    state.access = readyAccess();
    state.detailThrows = true;
    const requestHints = {
      tenant: "campus-a",
      query: "PRIVATE_DETAIL_QUERY_CANARY",
    };
    const { default: route } = await import("./[eventId]/page");
    const output = await route({
      params: Promise.resolve({ eventId }),
      searchParams: Promise.resolve(requestHints),
    });

    expectState(output, "EventsErrorState");
    const html = markup(output);
    expect(html).toContain('<a href=""');
    expect(html).toContain(">Try again</a>");
    expect(html).not.toContain("private persistence details");
    expect(html).not.toContain(requestHints.tenant);
    expect(html).not.toContain(requestHints.query);
    expect(html).not.toContain(eventId);
    expect(state.detailCalls).toHaveLength(1);
    expect(state.ownParticipationCalls).toEqual([]);
  });

  it("shows no assumed empty response when the own-participation read fails", async () => {
    state.access = readyAccess();
    state.detailResult = { outcome: "FOUND", event: eventProjection };
    state.ownParticipationThrows = true;
    const { default: route } = await import("./[eventId]/page");
    const output = await route({
      params: Promise.resolve({ eventId }),
      searchParams: Promise.resolve({}),
    });

    const html = markup(output);
    expect(html).toContain("Your response status is unavailable right now.");
    expect(html).not.toContain("No response yet.");
    expect(html).not.toContain("value=\"going\"");
  });
});
