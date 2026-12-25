import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/actions", () => ({ signOutAction: vi.fn() }));

function expectCampusHomeRetryLink(markup: string) {
  const campusHomeLink = markup.match(
    /<a\b(?=[^>]*href="([^"]*)")(?=[^>]*class="([^"]*)")[^>]*>Back to Campus Home<\/a>/,
  );
  expect(campusHomeLink?.[1]).toBe("/");
  const linkClasses = campusHomeLink?.[2].split(/\s+/) ?? [];
  expect(linkClasses).toContain("min-h-11");
  expect(linkClasses).toContain("min-w-11");
  expect(linkClasses).toContain("focus-visible:outline-2");
  expect(linkClasses).toContain("focus-visible:outline-offset-4");
  expect(linkClasses).toContain("focus-visible:outline-slate-950");
  expect(markup).toMatch(/<a\b(?=[^>]*href="")[^>]*>Try again<\/a>/);
}

function expectFixturesUnavailable(markup: string) {
  expect(markup).toContain(">CampusHub · Sports</p>");
  expect(markup).toMatch(/<h1\b[^>]*>Fixtures unavailable<\/h1>/);
  expect(markup).toContain(">We can’t show this page for this request.</p>");
  expect(markup).toMatch(
    /<a\b(?=[^>]*href="\/")[^>]*>Back to Campus Home<\/a>/,
  );
}

const state = vi.hoisted(() => ({
  access: null as unknown,
  contextRequests: [] as unknown[],
  repositoryModuleEvaluated: false,
  repositoryConstructed: false,
  repositoryCalls: [] as unknown[],
  repositoryFailuresRemaining: 0,
  items: [] as unknown[],
  pageResult: null as unknown,
}));

vi.mock("next/server", () => ({
  connection: vi.fn(async () => undefined),
}));

vi.mock("next/navigation", () => ({
  redirect: (destination: string) => {
    throw new Error(`REDIRECT:${destination}`);
  },
}));

vi.mock("@/server/context/student-home-context", () => ({
  resolveStudentHomeContext: async (input: unknown) => {
    state.contextRequests.push(input);
    return state.access;
  },
}));

vi.mock("@/server/repositories/fixture-repository", () => {
  state.repositoryModuleEvaluated = true;
  return {
    DrizzleFixtureRepository: class {
      public constructor() {
        state.repositoryConstructed = true;
      }

      public async listFixturesForTenant(tenantId: string, options: unknown) {
        state.repositoryCalls.push({ tenantId, options });
        if (state.repositoryFailuresRemaining > 0) {
          state.repositoryFailuresRemaining -= 1;
          throw new Error("PRIVATE_FIXTURE_FAILURE_CANARY");
        }
        return state.items;
      }

      public async listStudentFixturePageForTenant(
        tenantId: string,
        options: unknown,
        boundary?: unknown,
      ) {
        state.repositoryCalls.push({
          tenantId,
          options,
          boundary,
        });
        if (state.repositoryFailuresRemaining > 0) {
          state.repositoryFailuresRemaining -= 1;
          throw new Error("PRIVATE_FIXTURE_FAILURE_CANARY");
        }
        return state.pageResult ?? { ok: true, items: state.items };
      }
    },
  };
});

const tenantAId = "00000000-0000-4000-8000-000000000001";
const membershipAId = "00000000-0000-4000-8000-000000000002";
const tenantContext = {
  identitySubjectId: "synthetic-student",
  tenantId: tenantAId,
  membershipId: membershipAId,
  tenantStatus: "active",
  membershipStatus: "verified",
  assuranceLevel: "L2",
} as const;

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
  expect((output as { type?: { name?: string } }).type?.name).toBe(componentName);
}

function resetState(): void {
  state.access = { status: "DENIED" };
  state.contextRequests.length = 0;
  state.repositoryModuleEvaluated = false;
  state.repositoryConstructed = false;
  state.repositoryCalls.length = 0;
  state.repositoryFailuresRemaining = 0;
  state.items = [];
  state.pageResult = null;
}

describe("Student Fixture route trusted-context guards", () => {
  beforeEach(() => {
    vi.resetModules();
    resetState();
  });

  it.each([
    ["AUTH_REQUIRED", "/sign-in"],
    ["SELECTION_REQUIRED", "/select-university"],
  ])("redirects %s before evaluating Fixture persistence", async (status, destination) => {
    state.access = { status };
    const { default: route } = await import("./page");

    await expect(
      route({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow(`REDIRECT:${destination}`);
    expect(state.repositoryModuleEvaluated).toBe(false);
    expect(state.repositoryConstructed).toBe(false);
    expect(state.repositoryCalls).toEqual([]);
  });

  it.each([
    ["DENIED", "StudentSportsUnavailableState"],
    ["UNAVAILABLE", "StudentSportsReadRetryState"],
  ])("renders a safe %s state before evaluating Fixture persistence", async (status, componentName) => {
    state.access = { status };
    const { default: route } = await import("./page");
    const privateTenantHint = "PRIVATE_FIXTURE_TENANT_QUERY_CANARY";
    const privateSportFilter = "PRIVATE_FIXTURE_SPORT_QUERY_CANARY";
    const output = await route({
      searchParams: Promise.resolve({
        tenant: privateTenantHint,
        sport: privateSportFilter,
      }),
    });

    expectState(output, componentName);
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: privateTenantHint },
    ]);
    if (status === "UNAVAILABLE") {
      const markup = renderToStaticMarkup(output as never);
      expect(markup).toContain("We couldn’t load Fixtures right now.");
      expect(markup).toContain('<a href=""');
      expect(markup).toContain(">Try again</a>");
      expect(markup).not.toContain(privateTenantHint);
      expect(markup).not.toContain(privateSportFilter);
    } else {
      const markup = renderToStaticMarkup(output as never);
      expectFixturesUnavailable(markup);
      expect(markup).not.toContain(privateTenantHint);
      expect(markup).not.toContain(privateSportFilter);
    }
    expect(state.repositoryModuleEvaluated).toBe(false);
    expect(state.repositoryConstructed).toBe(false);
    expect(state.repositoryCalls).toEqual([]);
  });

  it("uses the resolved Tenant for off-page names and starts the filter at the first page", async () => {
    state.access = readyAccess();
    const { default: route, metadata } = await import("./page");
    expect(metadata.title).toBe("Fixtures | CampusHub");
    const output = await route({
      searchParams: Promise.resolve({
        tenant: "campus-b",
        sport: " Football ",
        competition: "Campus League",
        team: "East Campus",
      }),
    });

    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "campus-b" },
    ]);
    expect(state.repositoryCalls).toEqual([
      {
        tenantId: tenantAId,
        options: {
          sportName: "Football",
          competitionName: "Campus League",
          teamName: "East Campus",
          state: undefined,
          limit: 50,
          order: "upcoming",
        },
        boundary: undefined,
      },
    ]);
    expect((output as { props: Record<string, unknown> }).props).toMatchObject({
      tenantSlug: "campus-a",
      tenantDisplayName: "Campus A",
      tenantTimezone: "Pacific/Kiritimati",
      selectedSport: "Football",
      selectedCompetition: "Campus League",
      selectedTeam: "East Campus",
      selectedState: undefined,
    });
    const markup = renderToStaticMarkup(output as never);
    expect(markup).toContain("No fixtures match these filters.");
    expect(markup).not.toContain("No more fixtures match these filters.");
    const teamInput = markup.match(
      /<input\b(?=[^>]*\bname="team")[^>]*>/,
    )?.[0];
    expect(teamInput).toContain('value="East Campus"');
    expect(markup).not.toContain('name="cursor"');
  });

  it("explains when a valid Fixtures continuation is empty", async () => {
    state.access = readyAccess();
    state.pageResult = { ok: true, items: [] };
    const cursor = "00000000-0000-4000-8000-000000000009.3";
    const { default: route } = await import("./page");
    const output = await route({
      searchParams: Promise.resolve({
        sport: "Football",
        competition: "Campus League",
        team: "North Campus",
        state: "scheduled",
        cursor,
      }),
    });

    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: undefined },
    ]);
    expect(state.repositoryCalls).toEqual([
      {
        tenantId: tenantAId,
        options: {
          sportName: "Football",
          competitionName: "Campus League",
          teamName: "North Campus",
          state: "scheduled",
          limit: 50,
          order: "upcoming",
        },
        boundary: {
          fixtureId: "00000000-0000-4000-8000-000000000009",
          version: 3,
        },
      },
    ]);
    expect((output as { props: Record<string, unknown> }).props).toMatchObject({
      currentCursor: cursor,
    });

    const markup = renderToStaticMarkup(output as never);
    expect(markup).toMatch(
      /<p\b(?=[^>]*\bid="fixtures-empty-continuation")(?=[^>]*\brole="status")[^>]*>No more fixtures match these filters\.<\/p>/,
    );
    expect(markup).toContain("Fixture status filter: Scheduled");
    expect(markup).not.toContain("No fixtures match these filters.");
    expect(markup).not.toContain("Next page");
    expect(markup).not.toContain("<article");
    const firstPageHref = markup.match(
      /<a\b[^>]*href="([^"]+)"[^>]*>First page<\/a>/,
    )?.[1]?.replaceAll("&amp;", "&");
    expect(firstPageHref).toBe(
      "/sports/fixtures?tenant=campus-a&sport=Football&competition=Campus+League&team=North+Campus&state=scheduled",
    );
    const firstPageLink = markup.match(/<a\b[^>]*>First page<\/a>/)?.[0];
    expect(firstPageLink).toBeDefined();
    expect(firstPageLink).toContain(
      'aria-describedby="fixtures-empty-continuation"',
    );
  });

  it("retries a Fixture repository failure on the same URL and recovers with the same filters", async () => {
    state.access = readyAccess();
    state.repositoryFailuresRemaining = 1;
    const retrySearchParams = {
      tenant: "PRIVATE_FIXTURE_TENANT_QUERY_CANARY",
      sport: "PRIVATE_FIXTURE_SPORT_QUERY_CANARY",
      competition: "Campus League",
      team: "PRIVATE_FIXTURE_TEAM_QUERY_CANARY",
      state: "scheduled",
    };
    const routeInput = () => ({
      searchParams: Promise.resolve(retrySearchParams),
    });
    const expectedRepositoryCall = {
      tenantId: tenantAId,
      options: {
        sportName: retrySearchParams.sport,
        competitionName: retrySearchParams.competition,
        teamName: retrySearchParams.team,
        state: retrySearchParams.state,
        limit: 50,
        order: "upcoming",
      },
      boundary: undefined,
    };
    const { default: route } = await import("./page");

    const failedOutput = await route(routeInput());
    expectState(failedOutput, "StudentSportsReadRetryState");
    const failedMarkup = renderToStaticMarkup(failedOutput as never);
    expect(failedMarkup).toContain("We couldn’t load Fixtures right now.");
    expectCampusHomeRetryLink(failedMarkup);
    expect(failedMarkup).not.toContain("PRIVATE_FIXTURE_FAILURE_CANARY");
    expect(failedMarkup).not.toContain(retrySearchParams.tenant);
    expect(failedMarkup).not.toContain(retrySearchParams.sport);
    expect(failedMarkup).not.toContain(retrySearchParams.team);
    expect(state.repositoryFailuresRemaining).toBe(0);
    expect(state.repositoryCalls).toEqual([expectedRepositoryCall]);

    const recoveredOutput = await route(routeInput());
    expectState(recoveredOutput, "StudentFixturesPage");
    expect(state.repositoryCalls).toEqual([
      expectedRepositoryCall,
      expectedRepositoryCall,
    ]);
    expect(state.contextRequests).toEqual([
      {
        mode: "current",
        expectedTenantSlug: retrySearchParams.tenant,
      },
      {
        mode: "current",
        expectedTenantSlug: retrySearchParams.tenant,
      },
    ]);
    expect((recoveredOutput as { props: Record<string, unknown> }).props).toMatchObject({
      tenantSlug: "campus-a",
      selectedSport: retrySearchParams.sport,
      selectedCompetition: retrySearchParams.competition,
      selectedTeam: retrySearchParams.team,
    });
  });

  it("keeps duplicate tenant hints on generic denial before evaluating Fixture persistence", async () => {
    state.access = { status: "DENIED" };
    const { default: route } = await import("./page");

    const duplicateTenantHint = ["campus-a", "campus-b"];
    const output = await route({
      searchParams: Promise.resolve({ tenant: duplicateTenantHint }),
    });

    expectState(output, "StudentSportsUnavailableState");
    expectFixturesUnavailable(renderToStaticMarkup(output as never));
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "" },
    ]);
    expect(state.repositoryModuleEvaluated).toBe(false);
    expect(state.repositoryConstructed).toBe(false);
    expect(state.repositoryCalls).toEqual([]);
  });

  it.each([
    ["repeated sport", { sport: ["Football", "Rugby"] }, ["Football", "Rugby"]],
    ["121-character competition", { competition: "C".repeat(121) }, ["C".repeat(121)]],
    ["unrecognised state", { state: "PRIVATE_UNRECOGNISED_FIXTURE_STATE" }, ["PRIVATE_UNRECOGNISED_FIXTURE_STATE"]],
  ])("recovers from a %s filter on Fixtures after university access resolves", async (_label, filters, rejectedValues) => {
    state.access = readyAccess();
    const { default: route } = await import("./page");
    const output = await route({ searchParams: Promise.resolve(filters) });

    expectState(output, "StudentFixturesPage");
    expect((output as { props: Record<string, unknown> }).props).toEqual({
      items: [],
      invalidRequest: true,
      tenantSlug: "campus-a",
      tenantDisplayName: "Campus A",
      tenantTimezone: "Pacific/Kiritimati",
    });
    const markup = renderToStaticMarkup(output as never);
    expect(markup).toContain(
      "These fixture filters are invalid. Clear filters to start again.",
    );
    expect(markup).toMatch(
      /<p\b(?=[^>]*\bid="fixtures-filter-error")(?=[^>]*\brole="status")[^>]*>These fixture filters are invalid\. Clear filters to start again\.<\/p>/,
    );
    for (const [name, placeholder] of [
      ["sport", "All sports"],
      ["competition", "All competitions"],
      ["team", "All teams"],
    ] as const) {
      const input = markup.match(
        new RegExp(`<input\\b(?=[^>]*\\bname="${name}")[^>]*>`),
      )?.[0];
      expect(input).toContain('value=""');
      expect(input).toContain(`placeholder="${placeholder}"`);
    }
    expect(markup).toMatch(
      /<a\b[^>]*href="\/sports\/fixtures\?tenant=campus-a"[^>]*>Clear filters<\/a>/,
    );
    for (const rejectedValue of rejectedValues) {
      expect(markup).not.toContain(rejectedValue);
    }
    expect(markup).not.toContain("No fixtures match these filters.");
    expect(markup).not.toContain("Fixture pages");
    expect(markup).not.toContain("First page");
    expect(markup).not.toContain("Next page");
    expect(markup).not.toContain("<article");
    expect(state.repositoryCalls).toEqual([]);
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: undefined },
    ]);
  });

  it.each([
    ["malformed", "not-a-cursor"],
    ["duplicate", ["00000000-0000-4000-8000-000000000009.2", "00000000-0000-4000-8000-000000000010.1"]],
  ])("rejects a %s cursor after access checks without querying persistence", async (_label, cursor) => {
    state.access = readyAccess();
    const { default: route } = await import("./page");
    const output = await route({
      searchParams: Promise.resolve({ cursor, sport: "Football" }),
    });

    expectState(output, "StudentFixturesPage");
    expect((output as { props: Record<string, unknown> }).props).toMatchObject({
      invalidCursor: true,
      continuationPage: true,
    });
    const markup = renderToStaticMarkup(output as never);
    expect(markup).toMatch(
      /<p\b(?=[^>]*id="fixtures-cursor-error")(?=[^>]*role="status")[^>]*>This fixture page is unavailable\. Return to the first page\.<\/p>/,
    );
    const firstPageLink = markup.match(
      /<a\b(?=[^>]*aria-describedby="fixtures-cursor-error")[^>]*>First page<\/a>/,
    )?.[0];
    expect(firstPageLink?.match(/\bhref="([^"]+)"/)?.[1]).toBe(
      "/sports/fixtures?tenant=campus-a&amp;sport=Football",
    );
    expect(state.repositoryCalls).toEqual([]);
    expect(state.contextRequests).toHaveLength(1);
  });

  it.each(["stale", "foreign", "out-of-filter"])(
    "uses the same safe first-page recovery state for a %s boundary",
    async (boundaryKind) => {
      state.access = readyAccess();
      state.pageResult = { ok: false, error: "INVALID_CURSOR" };
      const { default: route } = await import("./page");
      const cursor = "00000000-0000-4000-8000-000000000009.4";
      const output = await route({
        searchParams: Promise.resolve({
          tenant: "untrusted-hint",
          sport: "Football",
          competition: "Campus League",
          team: "North Campus",
          state: "scheduled",
          cursor,
        }),
      });

      expectState(output, "StudentFixturesPage");
      const markup = renderToStaticMarkup(output as never);
      expect(markup).toMatch(
        /<p\b(?=[^>]*id="fixtures-cursor-error")(?=[^>]*role="status")[^>]*>This fixture page is unavailable\. Return to the first page\.<\/p>/,
      );
      expect(markup).toContain("This fixture page is unavailable. Return to the first page.");
      expect(markup).toContain("Fixture status filter: Scheduled");
      const firstPageLink = markup.match(
        /<a\b(?=[^>]*aria-describedby="fixtures-cursor-error")[^>]*>First page<\/a>/,
      )?.[0];
      expect(firstPageLink?.match(/\bhref="([^"]+)"/)?.[1]).toBe(
        "/sports/fixtures?tenant=campus-a&amp;sport=Football&amp;competition=Campus+League&amp;team=North+Campus&amp;state=scheduled",
      );
      expect(markup).not.toContain(cursor);
      expect(markup).not.toContain(boundaryKind);
      expect(markup).not.toContain("PRIVATE_");
      expect(markup).not.toContain("total");
      expect(state.repositoryCalls).toHaveLength(1);
    },
  );
});
