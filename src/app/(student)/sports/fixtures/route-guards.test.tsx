import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  access: null as unknown,
  contextRequests: [] as unknown[],
  repositoryModuleEvaluated: false,
  repositoryConstructed: false,
  repositoryCalls: [] as unknown[],
  repositoryFailuresRemaining: 0,
  items: [] as unknown[],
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
    ["DENIED", "CampusHomeUnavailableState"],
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
    }
    expect(state.repositoryModuleEvaluated).toBe(false);
    expect(state.repositoryConstructed).toBe(false);
    expect(state.repositoryCalls).toEqual([]);
  });

  it("uses only the resolved Tenant and passes authorized filters through the existing service", async () => {
    state.access = readyAccess();
    const { default: route } = await import("./page");
    const output = await route({
      searchParams: Promise.resolve({
        tenant: "campus-b",
        sport: " Football ",
        competition: "Campus League",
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
          teamName: undefined,
          state: undefined,
          limit: 50,
        },
      },
    ]);
    expect((output as { props: Record<string, unknown> }).props).toMatchObject({
      tenantSlug: "campus-a",
      tenantDisplayName: "Campus A",
      tenantTimezone: "Pacific/Kiritimati",
      selectedSport: "Football",
      selectedCompetition: "Campus League",
    });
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
      },
    };
    const { default: route } = await import("./page");

    const failedOutput = await route(routeInput());
    expectState(failedOutput, "StudentSportsReadRetryState");
    const failedMarkup = renderToStaticMarkup(failedOutput as never);
    expect(failedMarkup).toContain("We couldn’t load Fixtures right now.");
    expect(failedMarkup).toContain('<a href=""');
    expect(failedMarkup).toContain(">Try again</a>");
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

  it("rejects duplicate tenant hints and malformed filters without broadening to another Tenant", async () => {
    state.access = { status: "DENIED" };
    const { default: route } = await import("./page");

    expectState(
      await route({
        searchParams: Promise.resolve({ tenant: ["campus-a", "campus-b"] }),
      }),
      "CampusHomeUnavailableState",
    );
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "" },
    ]);
    expect(state.repositoryModuleEvaluated).toBe(false);

    state.access = readyAccess();
    const invalidFilter = await route({
      searchParams: Promise.resolve({ sport: ["Football", "Rugby"] }),
    });
    expectState(invalidFilter, "CampusHomeUnavailableState");
    expect(state.repositoryCalls).toEqual([]);
  });
});
