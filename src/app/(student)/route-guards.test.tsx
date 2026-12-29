import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { encodePublicationCursor } from "@/domain/content/publication-collection";
import { signOutAction } from "@/server/auth/actions";

const state = vi.hoisted(() => ({
  localReadOnlyProof: false,
  access: null as unknown,
  contextRequests: [] as unknown[],
  feedServicesCreated: 0,
  getFeedCalls: [] as unknown[],
  feedResult: null as unknown,
  getFeedThrows: false,
  opportunityReads: vi.fn(),
  fixtureReads: vi.fn(),
  resultReads: vi.fn(),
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

vi.mock("@/server/home/create-campus-home-service", () => {
  return {
    createCampusHomeService: () => {
      state.feedServicesCreated += 1;
      return {
        getFeed: async (input: unknown) => {
          state.getFeedCalls.push(input);
          if (state.getFeedThrows) {
            throw new Error("PRIVATE_FEED_FAILURE_CANARY");
          }
          return state.feedResult;
        },
      };
    },
  };
});

vi.mock("@/server/opportunities/read-student-opportunities", () => ({
  readStudentOpportunities: state.opportunityReads,
}));
vi.mock("@/server/sports/create-fixture-services", () => ({
  createListFixturesService: () => ({ listStudentFixturePage: state.fixtureReads }),
}));
vi.mock("@/application/sports/list-results", () => ({
  ListResultsService: class { listStudentResultPage = state.resultReads; },
}));
vi.mock("@/server/repositories/result-repository", () => ({
  DrizzleResultRepository: class {},
}));

vi.mock("@/server/auth/actions", () => ({
  signOutAction: vi.fn(),
}));

const tenantId = "00000000-0000-4000-8000-000000000001";
const membershipId = "00000000-0000-4000-8000-000000000002";
const trustedRequest = {
  context: {
    identitySubjectId: "synthetic-student",
    tenantId,
    membershipId,
    tenantStatus: "active",
    membershipStatus: "verified",
    assuranceLevel: "L2",
  },
  tenantFacts: {
    tenantId,
    tenantStatus: "active",
    publicSurfacePermitted: false,
    onLeaveReadEnabled: false,
    alumniPublicReadEnabled: false,
  },
  tenantDisplayName: "Trusted Campus",
  tenantTimezone: "Africa/Nairobi",
} as const;

const validCursor = encodePublicationCursor({
  publishAt: new Date("2026-12-01T08:30:00.000Z"),
  id: "00000000-0000-4000-8000-000000000011",
});
const nextPageCursor = encodePublicationCursor({
  publishAt: new Date("2026-11-30T08:30:00.000Z"),
  id: "00000000-0000-4000-8000-000000000012",
});
if (validCursor === null) {
  throw new Error("The synthetic publication cursor must encode.");
}
if (nextPageCursor === null) {
  throw new Error("The synthetic next-page cursor must encode.");
}

function readyAccess() {
  return {
    status: "READY",
    tenantSlug: "trusted-campus",
    request: trustedRequest,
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
  state.localReadOnlyProof = false;
  state.access = { status: "DENIED" };
  state.contextRequests.length = 0;
  state.feedServicesCreated = 0;
  state.getFeedCalls.length = 0;
  state.feedResult = {
    outcome: "READY",
    tenantDisplayName: "Trusted Campus",
    items: [],
    nextCursor: null,
  };
  state.getFeedThrows = false;
  state.opportunityReads.mockReset().mockResolvedValue({ status: "COLLECTION", tenantSlug: "trusted-campus", tenantDisplayName: "Trusted Campus", tenantTimezone: "Africa/Nairobi", opportunities: [], complete: true });
  state.fixtureReads.mockReset().mockResolvedValue({ outcome: "READY", items: [] });
  state.resultReads.mockReset().mockResolvedValue({ outcome: "READY", items: [] });
}

describe("Student Campus Home route cursor guards", () => {
  beforeEach(() => {
    vi.resetModules();
    resetState();
  });

  it("wires the strictly local hosted proof to read-only Home without optional sports or opportunity reads", async () => {
    state.localReadOnlyProof = true;
    state.access = readyAccess();
    const { default: route } = await import("./page");
    const html = markup(await route({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("Campus Home, Events and your profile are read-only");
    expect(html).toContain("Your profile");
    expect(html).toContain("/profile?tenant=trusted-campus");
    expect(html).not.toContain(">Fixtures<");
    expect(html).not.toContain(">Opportunities<");
    expect(state.opportunityReads).not.toHaveBeenCalled();
    expect(state.fixtureReads).not.toHaveBeenCalled();
    expect(state.resultReads).not.toHaveBeenCalled();
  });

  it.each([
    ["first page", undefined, null, true],
    ["codec-generated continuation", validCursor, validCursor, false],
  ])("loads the %s under the trusted request", async (_label, queryCursor, cursor, campusHomeIsCurrent) => {
    state.access = readyAccess();
    const { default: route } = await import("./page");

    const output = await route({
      searchParams: Promise.resolve(
        queryCursor === undefined ? {} : { cursor: queryCursor },
      ),
    });

    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: undefined },
    ]);
    expect(state.feedServicesCreated).toBe(1);
    expect(state.getFeedCalls).toEqual([
      { ...trustedRequest, cursor, limit: 3, now: expect.any(Date) },
    ]);
    expect((output as { props: Record<string, unknown> }).props).toMatchObject({
      tenantTimezone: trustedRequest.tenantTimezone,
    });
    const html = markup(output);
    const campusHomeLink = html.match(/<a\b([^>]*)>Campus Home<\/a>/);
    const campusHomeAttributes = campusHomeLink?.[1] ?? "";

    expect(campusHomeLink).not.toBeNull();
    expect(campusHomeAttributes.match(/\bhref="([^"]+)"/)?.[1]).toBe(
      "/?tenant=trusted-campus",
    );
    expect(html).toContain(
      campusHomeIsCurrent
        ? "The latest notices and news that your campus has published for you."
        : "Older notices and news that your campus has published for you.",
    );
    expect(html).not.toContain(
      campusHomeIsCurrent
        ? "Older notices and news that your campus has published for you."
        : "The latest notices and news that your campus has published for you.",
    );
    if (campusHomeIsCurrent) {
      expect(campusHomeAttributes).toContain('aria-current="page"');
    } else {
      expect(campusHomeAttributes).not.toMatch(/\baria-current(?:\s|=|$)/);
    }
  });

  it("composes bounded authorized highlights on newest Home only, in deterministic order and linking internally", async () => {
    state.access = readyAccess();
    const eventId = "00000000-0000-4000-8000-000000000061";
    const oppId = "00000000-0000-4000-8000-000000000062";
    const later = new Date("2099-01-01T10:00:00Z");
    state.feedResult = {
      outcome: "READY", tenantDisplayName: "Trusted Campus", items: [], nextCursor: nextPageCursor,
      events: [
        { id: eventId, title: "Welcome event", startsAt: later, past: false, lifecycle: "published" },
        { id: "00000000-0000-4000-8000-000000000063", title: "Extra event", startsAt: later, past: false, lifecycle: "published" },
      ],
    };
    state.opportunityReads.mockResolvedValue({ status: "COLLECTION", tenantSlug: "trusted-campus", tenantDisplayName: "Trusted Campus", tenantTimezone: "Africa/Nairobi", complete: false, opportunities: [
      { id: oppId, title: "Campus internship", state: "active", deadline: later, applicationUrl: "https://foreign.invalid/apply" },
      { id: "00000000-0000-4000-8000-000000000064", title: "Extra opportunity", state: "active", deadline: later },
    ] });
    state.fixtureReads.mockResolvedValue({ outcome: "READY", items: [
      { fixture: { tenantId, state: "scheduled", startsAt: later }, homeTeamName: "Campus Lions", awayTeamName: "Campus Bears" },
      { fixture: { tenantId, state: "scheduled", startsAt: later }, homeTeamName: "Extra team", awayTeamName: "Extra away" },
    ] });
    const { default: route } = await import("./page");
    const html = markup(await route({ searchParams: Promise.resolve({ tenant: "trusted-campus" }) }));
    const highlights = html.match(/<section\b[^>]*aria-labelledby="home-highlights-heading"[^>]*>[\s\S]*?<\/section>/)?.[0] ?? "";
    expect(highlights).toContain("Around campus");
    expect(html).toMatch(/<a\b[^>]*href="#home-highlights-heading"[^>]*>Jump to Around campus<\/a>/);
    expect(highlights).toMatch(/<h2\b[^>]*id="home-highlights-heading"[^>]*tabindex="-1"/);
    expect(highlights).toContain("lg:grid-cols-3");
    expect(highlights).toContain("Welcome event");
    expect(highlights).toContain("Campus internship");
    expect(highlights).toContain("Campus Lions vs Campus Bears");
    expect(highlights.indexOf("Welcome event")).toBeLessThan(highlights.indexOf("Campus internship"));
    expect(highlights.indexOf("Campus internship")).toBeLessThan(highlights.indexOf("Campus Lions"));
    expect(highlights).not.toMatch(/Extra|foreign\.invalid|identitySubjectId/);
    expect(highlights).toContain('href="/events/' + eventId + '?tenant=trusted-campus"');
    expect(highlights).toContain('href="/opportunities/' + oppId + '?tenant=trusted-campus"');
    expect(highlights).toContain('href="/sports/fixtures?tenant=trusted-campus"');
    expect(state.opportunityReads).toHaveBeenCalledExactlyOnceWith({ expectedTenantSlug: "trusted-campus" });
    expect(state.fixtureReads).toHaveBeenCalledExactlyOnceWith({
      trustedContext: trustedRequest.context, requestedTenantId: tenantId, filters: { state: "scheduled" },
    });
    expect(state.resultReads).not.toHaveBeenCalled();
    state.opportunityReads.mockClear(); state.fixtureReads.mockClear();
    const older = markup(await route({ searchParams: Promise.resolve({ cursor: validCursor }) }));
    expect(older).not.toContain("home-highlights-heading");
    expect(older).not.toContain("Jump to Around campus");
    expect(state.opportunityReads).not.toHaveBeenCalled();
    expect(state.fixtureReads).not.toHaveBeenCalled();
  });

  it("optional denied/foreign/malformed highlights cannot leak, and valid results remain useful independently", async () => {
    state.access = readyAccess();
    state.feedResult = { outcome: "READY", tenantDisplayName: "Trusted Campus", items: [], nextCursor: null, events: [
      { id: "00000000-0000-4000-8000-000000000061", title: "Past private event", startsAt: new Date("2000-01-01T10:00:00Z"), past: true, lifecycle: "published" },
    ] };
    state.opportunityReads.mockResolvedValue({ status: "COLLECTION", tenantSlug: "foreign-campus", opportunities: [
      { id: "00000000-0000-4000-8000-000000000062", title: "Foreign private internship", deadline: new Date("2099-01-01T10:00:00Z"), state: "active" },
    ] });
    state.fixtureReads.mockResolvedValue({ outcome: "READY", items: [{ fixture: { tenantId: "foreign", startsAt: new Date("2099-01-01T10:00:00Z"), state: "scheduled" }, homeTeamName: "Foreign private fixture", awayTeamName: "Other" }] });
    state.resultReads.mockResolvedValue({ outcome: "READY", items: [
      { homeTeamName: "Campus North", awayTeamName: "Campus South", homeScore: 2, awayScore: 1, resultId: "00000000-0000-4000-8000-000000000099" },
    ] });
    const { default: route } = await import("./page");
    const html = markup(await route({}));
    const highlights = html.match(/<section\b[^>]*aria-labelledby="home-highlights-heading"[^>]*>[\s\S]*?<\/section>/)?.[0] ?? "";
    expect(highlights).toContain("Campus North");
    expect(highlights).toContain("Campus South");
    expect(highlights).toContain("2–1");
    expect(highlights).not.toMatch(/Foreign private|Past private/);
    expect(state.resultReads).toHaveBeenCalledExactlyOnceWith({ trustedContext: trustedRequest.context, requestedTenantId: tenantId });
    state.opportunityReads.mockRejectedValue(new Error("PRIVATE_OPPORTUNITY_ERROR"));
    state.fixtureReads.mockRejectedValue(new Error("PRIVATE_FIXTURE_ERROR"));
    state.resultReads.mockRejectedValue(new Error("PRIVATE_RESULT_ERROR"));
    expect(markup(await route({}))).not.toMatch(/PRIVATE_|home-highlights-heading/);
  });

  it("never invokes optional Home readers for denied context or malformed cursor", async () => {
    const { default: route } = await import("./page");
    await route({});
    state.access = readyAccess();
    await route({ searchParams: Promise.resolve({ cursor: "invalid" }) });
    expect(state.opportunityReads).not.toHaveBeenCalled();
    expect(state.fixtureReads).not.toHaveBeenCalled();
    expect(state.resultReads).not.toHaveBeenCalled();
  });

  it("uses the older updates title for authorized item and empty continuations", async () => {
    const routeTitleExports: string[] = [];
    for (const continuation of [
      {
        label: "with items",
        items: [
          {
            id: "00000000-0000-4000-8000-000000000021",
            type: "notice",
            priority: "standard",
            title: "Registration notice",
            excerpt: "Registration closes Friday.",
            authorOfficeLabel: "Registrar",
            publishedAt: new Date("2026-12-02T08:30:00.000Z"),
            publishedAtLabel: "2 Dec 2026, 11:30",
          },
        ],
      },
      { label: "without items", items: [] },
    ]) {
      vi.resetModules();
      resetState();
      state.access = readyAccess();
      state.feedResult = {
        outcome: "READY",
        tenantDisplayName: "Trusted Campus",
        items: continuation.items,
        nextCursor: null,
      };
      const routeModule = await import("./page");
      const metadata = await routeModule.generateMetadata({
        searchParams: Promise.resolve({
          tenant: "trusted-campus",
          cursor: validCursor,
        }),
      });

      expect(metadata).toEqual({
        title: "Older campus updates | CampusHub",
      });
      expect(state.contextRequests).toEqual([
        { mode: "current", expectedTenantSlug: "trusted-campus" },
      ]);
      expect(state.getFeedCalls).toEqual([
        { ...trustedRequest, cursor: validCursor, limit: 3, now: expect.any(Date) },
      ]);
      routeTitleExports.push(
        ...Object.keys(routeModule).filter(
          (exportName) =>
            exportName === "metadata" || exportName === "generateMetadata",
        ),
      );
    }
    expect(routeTitleExports).toEqual([
      "generateMetadata",
      "generateMetadata",
    ]);
  });

  it("keeps the generic title for latest, invalid, unresolved, and failed continuations", async () => {
    const scenarios = [
      {
        label: "latest feed",
        searchParams: { tenant: "trusted-campus" },
        access: readyAccess(),
        feedCalls: false,
      },
      {
        label: "malformed cursor",
        searchParams: { tenant: "trusted-campus", cursor: "malformed" },
        access: readyAccess(),
        feedCalls: false,
      },
      {
        label: "repeated cursor",
        searchParams: {
          tenant: "trusted-campus",
          cursor: [validCursor, validCursor],
        },
        access: readyAccess(),
        feedCalls: false,
      },
      ...["AUTH_REQUIRED", "SELECTION_REQUIRED", "DENIED", "UNAVAILABLE"].map(
        (status) => ({
          label: `unresolved ${status} access`,
          searchParams: { tenant: "trusted-campus", cursor: validCursor },
          access: { status },
          feedCalls: false,
        }),
      ),
      {
        label: "unavailable feed",
        searchParams: { tenant: "trusted-campus", cursor: validCursor },
        access: readyAccess(),
        feedCalls: true,
        feedResult: { outcome: "UNAVAILABLE" },
      },
      {
        label: "throwing feed",
        searchParams: { tenant: "trusted-campus", cursor: validCursor },
        access: readyAccess(),
        feedCalls: true,
        getFeedThrows: true,
      },
    ];

    for (const scenario of scenarios) {
      vi.resetModules();
      resetState();
      state.access = scenario.access;
      if ("feedResult" in scenario) state.feedResult = scenario.feedResult;
      if ("getFeedThrows" in scenario) {
        state.getFeedThrows = scenario.getFeedThrows ?? false;
      }
      const { generateMetadata } = await import("./page");
      const metadata = await generateMetadata({
        searchParams: Promise.resolve(scenario.searchParams),
      });

      expect(metadata).toEqual({ title: "Campus Home | CampusHub" });
      if (scenario.label === "latest feed" || scenario.label.includes("cursor")) {
        expect(state.contextRequests).toEqual([]);
      } else {
        expect(state.contextRequests).toEqual([
          { mode: "current", expectedTenantSlug: "trusted-campus" },
        ]);
      }
      if (scenario.feedCalls) {
        expect(state.getFeedCalls).toEqual([
          { ...trustedRequest, cursor: validCursor, limit: 3, now: expect.any(Date) },
        ]);
      } else {
        expect(state.feedServicesCreated).toBe(0);
        expect(state.getFeedCalls).toEqual([]);
      }
    }
  });

  it.each([
    { label: "intermediate", nextCursor: nextPageCursor },
    { label: "terminal", nextCursor: null },
  ])("keeps the incoming cursor on publication links for a $label continuation", async ({ nextCursor }) => {
    state.access = readyAccess();
    state.feedResult = {
      outcome: "READY",
      tenantDisplayName: "Trusted Campus",
      items: [
        {
          id: "00000000-0000-4000-8000-000000000021",
          type: "notice",
          priority: "standard",
          title: "Registration notice",
          excerpt: "Registration closes Friday.",
          authorOfficeLabel: "Registrar",
          publishedAt: new Date("2026-12-02T08:30:00.000Z"),
          publishedAtLabel: "2 Dec 2026, 11:30",
        },
      ],
      nextCursor,
    };
    const { default: route } = await import("./page");

    const output = await route({
      searchParams: Promise.resolve({
        tenant: "trusted-campus",
        cursor: validCursor,
      }),
    });

    expect((output as { props: Record<string, unknown> }).props).toMatchObject({
      returnCursor: validCursor,
      nextCursor,
    });
    expect(nextPageCursor).not.toBe(validCursor);
    const html = markup(output);
    expect(html).toContain(
      "Older notices and news that your campus has published for you.",
    );
    expect(html).not.toContain(
      "The latest notices and news that your campus has published for you.",
    );
    const publicationLink = html.match(
      /<a\b(?=[^>]*href="([^"]+)")(?=[^>]*aria-labelledby="publication-title-00000000-0000-4000-8000-000000000021 publication-office-00000000-0000-4000-8000-000000000021 publication-time-00000000-0000-4000-8000-000000000021")[^>]*>[\s\S]*?<\/a>/,
    );
    const olderUpdatesLink = html.match(
      /<a\b(?=[^>]*href="([^"]+)")[^>]*>View older updates<\/a>/,
    );
    const latestUpdatesLinks = [...html.matchAll(
      /<a\b(?=[^>]*href="([^"]+)")[^>]*>View latest updates<\/a>/g,
    )];

    expect(publicationLink?.[1]).toBe(
      `/publications/00000000-0000-4000-8000-000000000021?tenant=trusted-campus&amp;fromCursor=${validCursor}`,
    );
    expect(html).not.toContain('id="campus-home-empty-continuation"');
    if (nextCursor !== null) {
      expect(olderUpdatesLink?.[1]).toBe(
        `/?tenant=trusted-campus&amp;cursor=${nextCursor}`,
      );
      expect(olderUpdatesLink?.[0]).not.toContain("aria-describedby");
      expect(latestUpdatesLinks).toHaveLength(0);
    } else {
      expect(olderUpdatesLink).toBeNull();
      expect(latestUpdatesLinks).toHaveLength(1);
      expect(latestUpdatesLinks[0]?.[1]).toBe("/?tenant=trusted-campus");
      expect(latestUpdatesLinks[0]?.[0]).toContain("min-h-11");
      expect(latestUpdatesLinks[0]?.[0]).toContain("min-w-11");
      expect(latestUpdatesLinks[0]?.[0]).toContain("focus-visible:outline-2");
      expect(latestUpdatesLinks[0]?.[0]).toContain("focus-visible:outline-offset-4");
      expect(latestUpdatesLinks[0]?.[0]).toContain("focus-visible:outline-slate-950");
      expect(latestUpdatesLinks[0]?.[0]).not.toContain("aria-describedby");
    }
  });

  it("renders the older updates link for an empty continuation", async () => {
    state.access = readyAccess();
    state.feedResult = {
      outcome: "READY",
      tenantDisplayName: "Trusted Campus",
      items: [],
      nextCursor: nextPageCursor,
    };
    const { default: route } = await import("./page");
    const output = await route({
      searchParams: Promise.resolve({
        tenant: "trusted-campus",
        cursor: validCursor,
      }),
    });

    const html = markup(output);
    expect(html).toContain(
      "Older notices and news that your campus has published for you.",
    );
    expect(html).not.toContain(
      "The latest notices and news that your campus has published for you.",
    );
    const olderUpdatesLink = html.match(
      /<a\b(?=[^>]*href="([^"]+)")[^>]*>View older updates<\/a>/,
    );
    expect(html).toMatch(
      /<p\b(?=[^>]*\bid="campus-home-empty-continuation")(?=[^>]*\brole="status")[^>]*>No campus updates on this page\.<\/p>/,
    );
    expect(olderUpdatesLink?.[1]).toBe(
      `/?tenant=trusted-campus&amp;cursor=${nextPageCursor}`,
    );
    expect(olderUpdatesLink?.[0]).toContain(
      'aria-describedby="campus-home-empty-continuation"',
    );
    expect(olderUpdatesLink?.[0]).toContain("min-h-11");
    expect(olderUpdatesLink?.[0]).toContain("px-5");
    expect(olderUpdatesLink?.[0]).toContain("focus-visible:outline-2");
    expect(olderUpdatesLink?.[0]).toContain("focus-visible:outline-offset-4");
    expect(olderUpdatesLink?.[0]).toContain("focus-visible:outline-slate-950");
  });

  it.each([
    ["duplicate values", [validCursor, validCursor]],
    ["empty value", ""],
    ["oversized value", "x".repeat(513)],
    ["malformed value", "not-a-valid-publication-cursor"],
  ])("offers a first-page recovery for %s without loading the feed service", async (_label, cursor) => {
    state.access = readyAccess();
    const { default: route } = await import("./page");

    const output = await route({
      searchParams: Promise.resolve({ cursor, other: "discarded-query" }),
    });

    expectState(output, "CampusHomeErrorState");
    const html = markup(output);
    expect(html).toContain(">View latest updates</a>");
    const recoveryAnchor = html.match(
      /<a\b(?=[^>]*href="\/\?tenant=trusted-campus")[^>]*>View latest updates<\/a>/,
    )?.[0];
    expect(recoveryAnchor).toBeDefined();
    expect(recoveryAnchor).toContain(
      'aria-describedby="campus-home-cursor-error"',
    );
    expect(html).toMatch(
      /<p\b(?=[^>]*\bid="campus-home-cursor-error")(?=[^>]*\brole="status")[^>]*>This link to older updates is invalid\.<\/p>/,
    );
    expect(html).toContain('href="/?tenant=trusted-campus"');
    expect(html).not.toContain("discarded-query");
    expect(html).not.toContain("cursor=");
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: undefined },
    ]);
    expect(state.feedServicesCreated).toBe(0);
    expect(state.getFeedCalls).toEqual([]);
  });

  it.each([
    ["AUTH_REQUIRED", { cursor: "malformed" }, "REDIRECT:/sign-in"],
    [
      "SELECTION_REQUIRED",
      { cursor: "malformed" },
      "REDIRECT:/select-university",
    ],
  ])("preserves the %s redirect ahead of cursor recovery", async (status, searchParams, expected) => {
    state.access = { status };
    const { default: route } = await import("./page");

    await expect(
      route({ searchParams: Promise.resolve(searchParams) }),
    ).rejects.toThrow(expected);
    expect(state.feedServicesCreated).toBe(0);
    expect(state.getFeedCalls).toEqual([]);
  });

  it.each([
    ["root denial", {}, undefined],
    [
      "tenant-hint denial with malformed cursor",
      { tenant: "foreign-campus", cursor: "malformed" },
      "foreign-campus",
    ],
  ])("offers university selection and sign out for the %s without loading a feed", async (_label, searchParams, expectedTenantSlug) => {
    state.access = { status: "DENIED" };
    const { default: route } = await import("./page");
    const output = await route({ searchParams: Promise.resolve(searchParams) });

    expectState(output, "CampusHomeUnavailableState");
    expect(
      (output as { props?: Record<string, unknown> }).props?.signOutAction,
    ).toBe(signOutAction);
    expect(
      (output as { props?: Record<string, unknown> }).props
        ?.showUniversitySelection,
    ).toBe(true);
    const html = markup(output);
    expect(html.match(/<form\b/g)).toHaveLength(1);
    expect(html).toMatch(
      /<form\b[^>]*>[\s\S]*?<button\b(?=[^>]*\btype="submit")[^>]*>Sign out<\/button>[\s\S]*?<\/form>/,
    );
    const retryLink = html.match(
      /<a\b(?=[^>]*href="\/")[^>]*>Try again<\/a>/,
    )?.[0];
    expect(retryLink).toBeDefined();
    expect(retryLink).toContain("href=\"/\"");
    const selectionLinks = [
      ...html.matchAll(/<a\b(?=[^>]*href="([^"]+)")[^>]*>(.*?)<\/a>/g),
    ].filter(
      ([, href, label]) =>
        href === "/select-university" || label === "Choose a university",
    );
    expect(selectionLinks).toHaveLength(1);
    const selectionLink = selectionLinks[0]?.[0];
    expect(selectionLink).toContain('href="/select-university"');
    expect(selectionLink).toContain(">Choose a university</a>");
    for (const className of [
      "min-h-11",
      "min-w-11",
      "focus-visible:outline-2",
      "focus-visible:outline-offset-4",
      "focus-visible:outline-slate-950",
    ]) {
      expect(selectionLink).toContain(className);
    }
    expect(html).not.toContain("foreign-campus");
    expect(html).not.toContain("malformed");
    expect(html).not.toContain("tenant=");
    expect(html).not.toContain("cursor=");
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug },
    ]);
    expect(state.feedServicesCreated).toBe(0);
    expect(state.getFeedCalls).toEqual([]);
  });

  it("preserves the context-unavailable retry ahead of cursor recovery", async () => {
    state.access = { status: "UNAVAILABLE" };
    const { default: route } = await import("./page");
    const output = await route({
      searchParams: Promise.resolve({ cursor: "malformed" }),
    });

    expectState(output, "CampusHomeErrorState");
    const html = markup(output);
    expect(html).toMatch(/<a\b[^>]*href=""/);
    expect(html).toContain(">Try again</a>");
    const retryLink = html.match(
      /<a\b(?=[^>]*href="")[^>]*>Try again<\/a>/,
    )?.[0];
    expect(retryLink).toBeDefined();
    expect(retryLink).not.toContain("aria-describedby");
    expect(html).not.toContain("View latest updates");
    expect(state.feedServicesCreated).toBe(0);
    expect(state.getFeedCalls).toEqual([]);
  });

  it.each([
    {
      label: "a thrown feed read",
      configure: () => {
        state.getFeedThrows = true;
      },
    },
    {
      label: "an UNAVAILABLE feed result",
      configure: () => {
        state.feedResult = {
          outcome: "UNAVAILABLE",
          error: "PRIVATE_FEED_FAILURE_CANARY",
        };
      },
    },
  ])("keeps same-address retry and module navigation for $label", async ({
    configure,
  }) => {
    state.access = readyAccess();
    configure();
    const { default: route } = await import("./page");
    const output = await route({
      searchParams: Promise.resolve({
        tenant: "trusted-campus",
        cursor: validCursor,
      }),
    });

    expectState(output, "CampusHomeErrorState");
    expect(
      (output as { props?: Record<string, unknown> }).props
        ?.feedFailureSignOutAction,
    ).toBe(signOutAction);
    const html = markup(output);
    const signOutForm = html.match(
      /<form\b[^>]*>[\s\S]*?<button\b(?=[^>]*\btype="submit")[^>]*>Sign out<\/button>[\s\S]*?<\/form>/,
    );
    expect(signOutForm).not.toBeNull();
    expect(html.match(/<form\b/g)).toHaveLength(1);
    const anchors = [
      ...html.matchAll(/<a\b(?=[^>]*href="([^"]*)")[^>]*>(.*?)<\/a>/g),
    ];
    const retryLink = anchors.find(([, , label]) => label === "Try again");
    expect(retryLink?.[1]).toBe("");
    const moduleLinks = anchors.filter(([, , label]) =>
      ["Fixtures", "Results", "Events", "Opportunities"].includes(label ?? ""),
    );
    expect(moduleLinks.map(([, href, label]) => [label, href])).toEqual([
      ["Fixtures", "/sports/fixtures?tenant=trusted-campus"],
      ["Results", "/sports/results?tenant=trusted-campus"],
      ["Events", "/events?tenant=trusted-campus"],
      ["Opportunities", "/opportunities?tenant=trusted-campus"],
    ]);
    expect(moduleLinks).toHaveLength(4);
    expect(anchors).toHaveLength(6);
    expect(anchors.find(([, , label]) => label === "Switch university")?.[1]).toBe("/select-university");
    for (const [, href] of moduleLinks) {
      expect(href).not.toMatch(/cursor=|error=|PRIVATE_FEED_FAILURE_CANARY/);
    }
    expect(html).not.toContain("PRIVATE_FEED_FAILURE_CANARY");
    expect(state.feedServicesCreated).toBe(1);
    expect(state.getFeedCalls).toEqual([
      { ...trustedRequest, cursor: validCursor, limit: 3, now: expect.any(Date) },
    ]);
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "trusted-campus" },
    ]);
  });
});


describe("browse intentionally skips nonrendered event highlights",()=>{
 beforeEach(()=>{vi.resetModules();resetState();});
 it("requests authorized DB-keyset publication feed without unused event read in browse mode",async()=>{
   state.access=readyAccess();const {default:route}=await import("./page");
   await route({searchParams:Promise.resolve({tenant:"trusted-campus",view:"updates"})});
   expect(state.getFeedCalls[0]).toMatchObject({limit:20,includeHomeEvents:false});
 });
});
