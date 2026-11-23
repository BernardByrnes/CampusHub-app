import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  access: null as unknown,
  contextRequests: [] as unknown[],
  repositoryModuleEvaluated: false,
  repositoryConstructed: false,
  publishedCalls: [] as unknown[],
  historyCalls: [] as unknown[],
  historyPageCalls: [] as unknown[],
  publishedItems: [] as unknown[],
  historyByTenantAndResult: {} as Record<string, unknown>,
  historyPageByTenantAndResult: {} as Record<string, unknown>,
  publishedFailuresRemaining: 0,
  historyFailuresRemaining: 0,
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

vi.mock("@/server/repositories/result-repository", () => {
  state.repositoryModuleEvaluated = true;
  return {
    DrizzleResultRepository: class {
      public constructor() {
        state.repositoryConstructed = true;
      }

      public async listPublishedResultsForTenant(
        tenantId: string,
        options: unknown,
      ) {
        state.publishedCalls.push({ tenantId, options });
        if (state.publishedFailuresRemaining > 0) {
          state.publishedFailuresRemaining -= 1;
          throw new Error("PRIVATE_RESULT_FAILURE_CANARY");
        }
        return state.publishedItems;
      }

      public async listResultRevisionsForTenant(
        tenantId: string,
        resultId: string,
        limit: number,
      ) {
        state.historyCalls.push({ tenantId, resultId, limit });
        if (state.historyFailuresRemaining > 0) {
          state.historyFailuresRemaining -= 1;
          throw new Error("PRIVATE_HISTORY_FAILURE_CANARY");
        }
        return (
          state.historyByTenantAndResult[`${tenantId}:${resultId}`] ?? {
            ok: false,
            error: "NOT_FOUND",
          }
        );
      }

      public async listResultRevisionPageForTenant(
        tenantId: string,
        resultId: string,
        before?: number,
        limit?: number,
      ) {
        state.historyPageCalls.push({ tenantId, resultId, before, limit });
        state.historyCalls.push({ tenantId, resultId, limit });
        if (state.historyFailuresRemaining > 0) {
          state.historyFailuresRemaining -= 1;
          throw new Error("PRIVATE_HISTORY_FAILURE_CANARY");
        }
        const key = `${tenantId}:${resultId}`;
        const configured = state.historyPageByTenantAndResult[key];
        if (configured !== undefined) return configured;
        const legacy = state.historyByTenantAndResult[key] as
          | { ok: true; items: readonly unknown[] }
          | { ok: false; error: "NOT_FOUND" }
          | undefined;
        return legacy?.ok
          ? { ok: true, items: legacy.items, hasEarlier: false }
          : (legacy ?? { ok: false, error: "NOT_FOUND" });
      }
    },
  };
});

const tenantAId = "00000000-0000-4000-8000-000000000001";
const membershipAId = "00000000-0000-4000-8000-000000000002";
const resultAId = "00000000-0000-4000-8000-000000000011";
const resultBId = "00000000-0000-4000-8000-000000000021";
const missingResultId = "00000000-0000-4000-8000-000000000031";
const tenantContext = {
  identitySubjectId: "synthetic-student",
  tenantId: tenantAId,
  membershipId: membershipAId,
  tenantStatus: "active",
  membershipStatus: "verified",
  assuranceLevel: "L2",
} as const;
const resultDate = new Date("2026-06-01T15:00:00.000Z");
const correctionDate = new Date("2026-06-01T10:30:00.000Z");
const publishedResult = {
  result: { id: resultAId, fixtureId: "00000000-0000-4000-8000-000000000012" },
  revision: {
    revisionNumber: 2,
    homeScore: 2,
    awayScore: 1,
    correctionReason: "The referee confirmed the corrected score.",
    createdAt: correctionDate,
  },
  sportName: "Football",
  competitionName: "Campus League",
  homeTeamName: "Campus United",
  awayTeamName: "Rivals",
  campusLabel: "Main Campus",
  startsAt: resultDate,
  venue: "Main pitch",
} as unknown;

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

function unavailableMarkup(output: unknown): string {
  return renderToStaticMarkup(output as never);
}

function resetState(): void {
  state.access = { status: "DENIED" };
  state.contextRequests.length = 0;
  state.repositoryModuleEvaluated = false;
  state.repositoryConstructed = false;
  state.publishedCalls.length = 0;
  state.historyCalls.length = 0;
  state.historyPageCalls.length = 0;
  state.publishedItems = [];
  state.publishedFailuresRemaining = 0;
  state.historyFailuresRemaining = 0;
  state.historyByTenantAndResult = {};
  state.historyPageByTenantAndResult = {};
}

describe("Student Result route trusted-context guards", () => {
  beforeEach(() => {
    vi.resetModules();
    resetState();
  });

  it("redirects list and history routes for auth and selection before evaluating Result persistence", async () => {
    const { default: listRoute } = await import("./page");
    const { default: historyRoute } = await import("./[resultId]/history/page");

    for (const [status, destination] of [
      ["AUTH_REQUIRED", "/sign-in"],
      ["SELECTION_REQUIRED", "/select-university"],
    ]) {
      state.access = { status };
      await expect(
        listRoute({ searchParams: Promise.resolve({}) }),
      ).rejects.toThrow(`REDIRECT:${destination}`);
      await expect(
        historyRoute({
          params: Promise.resolve({ resultId: resultAId }),
          searchParams: Promise.resolve({ before: "1" }),
        }),
      ).rejects.toThrow(`REDIRECT:${destination}`);
    }

    expect(state.repositoryModuleEvaluated).toBe(false);
    expect(state.repositoryConstructed).toBe(false);
    expect(state.publishedCalls).toEqual([]);
    expect(state.historyCalls).toEqual([]);
  });

  it("keeps denied context unavailable without evaluating Result persistence", async () => {
    state.access = { status: "DENIED" };
    const { default: listRoute } = await import("./page");
    const { default: historyRoute } = await import("./[resultId]/history/page");

    expectState(
      await listRoute({ searchParams: Promise.resolve({}) }),
      "CampusHomeUnavailableState",
    );
    expectState(
      await historyRoute({
        params: Promise.resolve({ resultId: resultAId }),
        searchParams: Promise.resolve({ before: "1" }),
      }),
      "CampusHomeUnavailableState",
    );
    expect(state.repositoryModuleEvaluated).toBe(false);
    expect(state.repositoryConstructed).toBe(false);
    expect(state.publishedCalls).toEqual([]);
    expect(state.historyCalls).toEqual([]);
  });

  it("keeps a tenant-hint mismatch denied before reading a continuation page", async () => {
    state.access = { status: "DENIED" };
    const { default: route } = await import("./[resultId]/history/page");

    expectState(
      await route({
        params: Promise.resolve({ resultId: resultAId }),
        searchParams: Promise.resolve({ tenant: "campus-b", before: "1" }),
      }),
      "CampusHomeUnavailableState",
    );
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "campus-b" },
    ]);
    expect(state.repositoryModuleEvaluated).toBe(false);
    expect(state.historyPageCalls).toEqual([]);
  });

  it("keeps invalid Correction history IDs generic without adding a retry", async () => {
    state.access = readyAccess();
    const { default: route } = await import("./[resultId]/history/page");
    const output = await route({
      params: Promise.resolve({ resultId: "invalid-result-id" }),
      searchParams: Promise.resolve({ tenant: "campus-a" }),
    });

    expectState(output, "CampusHomeUnavailableState");
    const markup = unavailableMarkup(output);
    expect(markup).toContain("Campus updates are not available for this request.");
    expect(markup).toContain('href="/"');
    expect(markup).not.toContain('<a href=""');
    expect(state.historyCalls).toEqual([]);
  });

  it.each(["01", "2147483648", ["2", "1"]])(
    "rejects malformed or repeated history boundaries without loading Result persistence: %p",
    async (before) => {
      state.access = readyAccess();
      const { default: route } = await import("./[resultId]/history/page");
      const output = await route({
        params: Promise.resolve({ resultId: resultAId }),
        searchParams: Promise.resolve({ tenant: "campus-a", before }),
      });

      expectState(output, "StudentResultHistoryPage");
      const markup = unavailableMarkup(output);
      expect(markup).toContain(
        "This revision page is unavailable. Return to the latest revisions.",
      );
      expect(markup).toContain(">Latest revisions</a>");
      expect(markup).not.toContain("2147483648");
      expect(state.contextRequests).toEqual([
        { mode: "current", expectedTenantSlug: "campus-a" },
      ]);
      expect(state.repositoryModuleEvaluated).toBe(false);
      expect(state.repositoryConstructed).toBe(false);
      expect(state.historyCalls).toEqual([]);
      expect(state.historyPageCalls).toEqual([]);
    },
  );

  it("shows Latest revisions for a valid empty boundary after the published-result check", async () => {
    state.access = readyAccess();
    state.historyPageByTenantAndResult[`${tenantAId}:${resultAId}`] = {
      ok: true,
      items: [],
      hasEarlier: false,
    };
    const { default: route } = await import("./[resultId]/history/page");

    const output = await route({
      params: Promise.resolve({ resultId: resultAId }),
      searchParams: Promise.resolve({ tenant: "campus-a", before: "1" }),
    });

    expectState(output, "StudentResultHistoryPage");
    expect((output as { props: Record<string, unknown> }).props).toMatchObject({
      hasLatest: true,
      hasEarlier: false,
      history: [],
    });
    const markup = unavailableMarkup(output);
    expect(markup).toContain("No earlier revisions are available before this revision.");
    expect(markup).toContain(">Latest revisions</a>");
    expect(state.historyPageCalls).toEqual([
      { tenantId: tenantAId, resultId: resultAId, before: 1, limit: 50 },
    ]);
  });

  it("keeps foreign-tenant or unpublished Results denied on a valid continuation", async () => {
    state.access = readyAccess();
    const { default: route } = await import("./[resultId]/history/page");

    const foreignTenantResult = await route({
      params: Promise.resolve({ resultId: resultBId }),
      searchParams: Promise.resolve({ tenant: "campus-a", before: "2" }),
    });
    const unpublishedResult = await route({
      params: Promise.resolve({ resultId: missingResultId }),
      searchParams: Promise.resolve({ tenant: "campus-a", before: "2" }),
    });

    expectState(foreignTenantResult, "CampusHomeUnavailableState");
    expectState(unpublishedResult, "CampusHomeUnavailableState");
    expect(unavailableMarkup(foreignTenantResult)).toBe(
      unavailableMarkup(unpublishedResult),
    );
    expect(state.historyPageCalls).toEqual([
      { tenantId: tenantAId, resultId: resultBId, before: 2, limit: 50 },
      { tenantId: tenantAId, resultId: missingResultId, before: 2, limit: 50 },
    ]);
  });

  it("shows a Results-specific retry after temporary context failure without echoing request values", async () => {
    state.access = { status: "UNAVAILABLE" };
    const privateTenantHint = "PRIVATE_TENANT_QUERY_CANARY";
    const privateSportFilter = "PRIVATE_SPORT_QUERY_CANARY";
    const searchParams = {
      tenant: privateTenantHint,
      sport: privateSportFilter,
      team: "PRIVATE_TEAM_QUERY_CANARY",
    };
    const { default: listRoute } = await import("./page");
    const output = await listRoute({ searchParams: Promise.resolve(searchParams) });
    expectState(output, "StudentSportsReadRetryState");

    const markup = unavailableMarkup(output);
    expect(markup).toContain("We couldn’t load Results right now.");
    expect(markup).toContain('<a href=""');
    expect(markup).toContain(">Try again</a>");
    expect(markup).not.toContain(privateTenantHint);
    expect(markup).not.toContain(privateSportFilter);
    expect(markup).not.toContain("PRIVATE_TEAM_QUERY_CANARY");
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: privateTenantHint },
    ]);
    expect(state.repositoryModuleEvaluated).toBe(false);
    expect(state.repositoryConstructed).toBe(false);

    const { default: historyRoute } = await import("./[resultId]/history/page");
    const historyOutput = await historyRoute({
      params: Promise.resolve({ resultId: resultAId }),
      searchParams: Promise.resolve({ tenant: privateTenantHint }),
    });
    expectState(historyOutput, "StudentSportsReadRetryState");
    const historyMarkup = unavailableMarkup(historyOutput);
    expect(historyMarkup).toContain("We couldn’t load Correction history right now.");
    expect(historyMarkup).toContain('<a href=""');
    expect(historyMarkup).toContain(">Try again</a>");
    expect(historyMarkup).not.toContain(privateTenantHint);
    expect(historyMarkup).not.toContain(resultAId);
    expect(state.historyCalls).toEqual([]);
  });

  it("retries a Results persistence failure on the same URL and recovers with the same filters", async () => {
    state.access = readyAccess();
    state.publishedItems = [publishedResult];
    state.publishedFailuresRemaining = 1;
    const retrySearchParams = {
      tenant: "campus-a",
      sport: "PRIVATE_SPORT_QUERY_CANARY",
      competition: "Campus League",
      team: "PRIVATE_TEAM_QUERY_CANARY",
    };
    const routeInput = () => ({ searchParams: Promise.resolve(retrySearchParams) });
    const { ListResultsService } = await import("@/application/sports/list-results");
    const resultsServiceSpy = vi.spyOn(ListResultsService.prototype, "listResults");
    const { default: route } = await import("./page");

    const failedOutput = await route(routeInput());
    expectState(failedOutput, "StudentSportsReadRetryState");
    const firstServiceCall = resultsServiceSpy.mock.results[0];
    if (!firstServiceCall || firstServiceCall.type !== "return") {
      throw new Error("Results read service did not return its controlled persistence result.");
    }
    expect(await firstServiceCall.value).toEqual({
      outcome: "DENIED",
      code: "PERSISTENCE_FAILED",
    });
    const failedMarkup = unavailableMarkup(failedOutput);
    expect(failedMarkup).toContain('<a href=""');
    expect(failedMarkup).toContain(">Try again</a>");
    expect(failedMarkup).not.toContain("PRIVATE_RESULT_FAILURE_CANARY");
    expect(failedMarkup).not.toContain("PRIVATE_SPORT_QUERY_CANARY");
    expect(failedMarkup).not.toContain("PRIVATE_TEAM_QUERY_CANARY");
    expect(state.publishedFailuresRemaining).toBe(0);
    expect(state.publishedCalls).toEqual([
      {
        tenantId: tenantAId,
        options: {
          sportName: "PRIVATE_SPORT_QUERY_CANARY",
          competitionName: "Campus League",
          teamName: "PRIVATE_TEAM_QUERY_CANARY",
          fixtureId: undefined,
          limit: 50,
        },
      },
    ]);

    const recoveredOutput = await route(routeInput());
    expectState(recoveredOutput, "StudentResultsPage");
    expect(resultsServiceSpy).toHaveBeenCalledTimes(2);
    expect((recoveredOutput as { props: Record<string, unknown> }).props).toMatchObject({
      tenantSlug: "campus-a",
      selectedSport: "PRIVATE_SPORT_QUERY_CANARY",
      selectedCompetition: "Campus League",
      selectedTeam: "PRIVATE_TEAM_QUERY_CANARY",
      items: [{ resultId: resultAId, homeScore: 2, awayScore: 1 }],
    });
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "campus-a" },
      { mode: "current", expectedTenantSlug: "campus-a" },
    ]);
    expect(state.publishedCalls).toEqual([
      {
        tenantId: tenantAId,
        options: {
          sportName: "PRIVATE_SPORT_QUERY_CANARY",
          competitionName: "Campus League",
          teamName: "PRIVATE_TEAM_QUERY_CANARY",
          fixtureId: undefined,
          limit: 50,
        },
      },
      {
        tenantId: tenantAId,
        options: {
          sportName: "PRIVATE_SPORT_QUERY_CANARY",
          competitionName: "Campus League",
          teamName: "PRIVATE_TEAM_QUERY_CANARY",
          fixtureId: undefined,
          limit: 50,
        },
      },
    ]);
  });

  it("retries a Correction history repository failure on the same URL and recovers with the same query", async () => {
    state.access = readyAccess();
    state.historyFailuresRemaining = 1;
    state.historyByTenantAndResult[`${tenantAId}:${resultAId}`] = {
      ok: true,
      items: [
        {
          revisionNumber: 2,
          homeScore: 2,
          awayScore: 1,
          correctionReason: "The referee confirmed the corrected score.",
          createdAt: correctionDate,
          actorMembershipId: membershipAId,
        },
      ],
    };
    const retrySearchParams = {
      tenant: "PRIVATE_HISTORY_TENANT_QUERY_CANARY",
      sport: "PRIVATE_HISTORY_FILTER_CANARY",
    };
    const routeInput = () => ({
      params: Promise.resolve({ resultId: resultAId }),
      searchParams: Promise.resolve(retrySearchParams),
    });
    const { default: route } = await import("./[resultId]/history/page");

    const failedOutput = await route(routeInput());
    expectState(failedOutput, "StudentSportsReadRetryState");
    const failedMarkup = unavailableMarkup(failedOutput);
    expect(failedMarkup).toContain("We couldn’t load Correction history right now.");
    expect(failedMarkup).toContain('<a href=""');
    expect(failedMarkup).toContain(">Try again</a>");
    expect(failedMarkup).not.toContain("PRIVATE_HISTORY_FAILURE_CANARY");
    expect(failedMarkup).not.toContain(retrySearchParams.tenant);
    expect(failedMarkup).not.toContain(retrySearchParams.sport);
    expect(failedMarkup).not.toContain(resultAId);
    expect(state.historyFailuresRemaining).toBe(0);
    expect(state.historyCalls).toEqual([
      { tenantId: tenantAId, resultId: resultAId, limit: 50 },
    ]);

    const recoveredOutput = await route(routeInput());
    expectState(recoveredOutput, "StudentResultHistoryPage");
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: retrySearchParams.tenant },
      { mode: "current", expectedTenantSlug: retrySearchParams.tenant },
    ]);
    expect(state.historyCalls).toEqual([
      { tenantId: tenantAId, resultId: resultAId, limit: 50 },
      { tenantId: tenantAId, resultId: resultAId, limit: 50 },
    ]);
    expect((recoveredOutput as { props: Record<string, unknown> }).props).toMatchObject({
      tenantSlug: "campus-a",
      history: [
        {
          revisionNumber: 2,
          correctionReason: "The referee confirmed the corrected score.",
        },
      ],
    });
  });
  it("reads only the resolved Tenant's published Results and keeps the query tenant as a consistency hint", async () => {
    state.access = readyAccess();
    state.publishedItems = [publishedResult];
    const { default: route } = await import("./page");
    const output = await route({
      searchParams: Promise.resolve({ tenant: "campus-b", sport: "Football" }),
    });

    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "campus-b" },
    ]);
    expect(state.publishedCalls).toEqual([
      {
        tenantId: tenantAId,
        options: {
          sportName: "Football",
          competitionName: undefined,
          teamName: undefined,
          fixtureId: undefined,
          limit: 50,
        },
      },
    ]);
    expect(state.historyCalls).toEqual([]);
    expect((output as { props: Record<string, unknown> }).props).toMatchObject({
      tenantSlug: "campus-a",
      tenantDisplayName: "Campus A",
      tenantTimezone: "Pacific/Kiritimati",
      selectedSport: "Football",
      items: [
        {
          resultId: resultAId,
          homeScore: 2,
          awayScore: 1,
          revisionNumber: 2,
          corrected: true,
          correctedAt: correctionDate,
          startsAt: resultDate,
        },
      ],
    });
  });

  it("passes duplicate filters to the existing validator and does not query the repository", async () => {
    state.access = readyAccess();
    state.publishedItems = [publishedResult];
    const { default: route } = await import("./page");

    expectState(
      await route({
        searchParams: Promise.resolve({ sport: ["Football", "Rugby"] }),
      }),
      "CampusHomeUnavailableState",
    );
    expect(state.publishedCalls).toEqual([]);
  });

  it("reads history only under the resolved Tenant and maps a published revision without actor identity", async () => {
    state.access = readyAccess();
    const revisionDate = new Date("2026-06-01T15:00:00.000Z");
    state.historyByTenantAndResult[`${tenantAId}:${resultAId}`] = {
      ok: true,
      items: [
        {
          revisionNumber: 2,
          homeScore: 2,
          awayScore: 1,
          correctionReason: "The referee confirmed the corrected score.",
          createdAt: revisionDate,
          actorMembershipId: membershipAId,
        },
      ],
    };
    const { default: route } = await import("./[resultId]/history/page");
    const output = await route({
      params: Promise.resolve({ resultId: resultAId }),
      searchParams: Promise.resolve({ tenant: "campus-a" }),
    });

    expect(state.historyCalls).toEqual([
      { tenantId: tenantAId, resultId: resultAId, limit: 50 },
    ]);
    const props = (output as { props: Record<string, unknown> }).props;
    expect(props).toMatchObject({
      tenantSlug: "campus-a",
      tenantDisplayName: "Campus A",
      tenantTimezone: "Pacific/Kiritimati",
      history: [
        {
          revisionNumber: 2,
          correctionReason: "The referee confirmed the corrected score.",
        },
      ],
    });
    expect(JSON.stringify(props)).not.toContain(membershipAId);
  });

  it("keeps other-Tenant and missing history indistinguishable", async () => {
    state.access = readyAccess();
    const { default: route } = await import("./[resultId]/history/page");

    const otherTenantResult = await route({
      params: Promise.resolve({ resultId: resultBId }),
      searchParams: Promise.resolve({ tenant: "campus-a" }),
    });
    const missingResult = await route({
      params: Promise.resolve({ resultId: missingResultId }),
      searchParams: Promise.resolve({ tenant: "campus-a" }),
    });

    expectState(otherTenantResult, "CampusHomeUnavailableState");
    expectState(missingResult, "CampusHomeUnavailableState");
    expect(unavailableMarkup(otherTenantResult)).toBe(
      unavailableMarkup(missingResult),
    );
    expect(state.historyCalls).toEqual([
      { tenantId: tenantAId, resultId: resultBId, limit: 50 },
      { tenantId: tenantAId, resultId: missingResultId, limit: 50 },
    ]);
  });

  it("rejects an array tenant hint before evaluating Result persistence", async () => {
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
  });
});
