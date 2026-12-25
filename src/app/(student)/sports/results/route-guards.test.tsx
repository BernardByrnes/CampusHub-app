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

function expectResolvedResultsRetryLink(markup: string) {
  expect(markup).toMatch(
    /<a\b(?=[^>]*href="\/sports\/results\?tenant=campus-a")(?=[^>]*>Results<\/a>)[^>]*>/,
  );
}

function expectSportsUnavailable(
  markup: string,
  surface: "Results" | "Correction history",
) {
  expect(markup).toContain(">CampusHub · Sports</p>");
  expect(markup).toMatch(
    new RegExp(`<h1\\b[^>]*>${surface} unavailable<\\/h1>`),
  );
  expect(markup).toContain(">We can’t show this page for this request.</p>");
  expect(markup).toMatch(
    /<a\b(?=[^>]*href="\/")[^>]*>Back to Campus Home<\/a>/,
  );
}

function expectResultsPageRecoveryLink(markup: string, expectedHref: string) {
  const unavailableStatus = (markup.match(/<p\b[^>]*>[\s\S]*?<\/p>/g) ?? []).find(
    (paragraph) => paragraph.includes('id="results-page-error"'),
  );
  expect(unavailableStatus).toContain('role="status"');
  expect(unavailableStatus).toContain(
    "This results page is unavailable. Return to the latest results.",
  );

  const latestResultsLink = markup.match(/<a\b([^>]*)>Latest results<\/a>/);
  const latestResultsAttributes = latestResultsLink?.[1] ?? "";
  expect(latestResultsAttributes.match(/\bhref="([^"]*)"/)?.[1]).toBe(
    expectedHref,
  );
  expect(
    latestResultsAttributes.match(/\baria-describedby="([^"]*)"/)?.[1],
  ).toBe("results-page-error");
}

function expectHistoryRecoveryLink(
  markup: string,
  expectedHref: string,
  expectedStatusMessage: string,
) {
  const recoveryStatus = (markup.match(/<p\b[^>]*>[\s\S]*?<\/p>/g) ?? []).find(
    (paragraph) => paragraph.includes('id="result-history-recovery-message"'),
  );
  expect(recoveryStatus).toContain('role="status"');
  expect(recoveryStatus).toContain(expectedStatusMessage);

  const latestRevisionsLink = markup.match(/<a\b([^>]*)>Latest revisions<\/a>/);
  const latestRevisionsAttributes = latestRevisionsLink?.[1] ?? "";
  expect(latestRevisionsAttributes.match(/\bhref="([^"]*)"/)?.[1]).toBe(
    expectedHref,
  );
  expect(
    latestRevisionsAttributes.match(/\baria-describedby="([^"]*)"/)?.[1],
  ).toBe("result-history-recovery-message");
}

const state = vi.hoisted(() => ({
  access: null as unknown,
  contextRequests: [] as unknown[],
  historyServiceModuleEvaluated: false,
  repositoryModuleEvaluated: false,
  repositoryConstructed: false,
  publishedCalls: [] as unknown[],
  studentPageCalls: [] as unknown[],
  studentPageResponse: null as unknown,
  studentNextBoundary: null as unknown,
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

vi.mock("@/application/sports/list-results", async (importOriginal) => {
  state.historyServiceModuleEvaluated = true;
  return importOriginal<typeof import("@/application/sports/list-results")>();
});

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

      public async listStudentResultPageForTenant(
        tenantId: string,
        options: unknown,
        boundary?: unknown,
      ) {
        state.studentPageCalls.push({ tenantId, options, boundary });
        if (state.publishedFailuresRemaining > 0) {
          state.publishedFailuresRemaining -= 1;
          throw new Error("PRIVATE_RESULT_FAILURE_CANARY");
        }
        if (state.studentPageResponse !== null) {
          return state.studentPageResponse;
        }
        return {
          ok: true,
          items: state.publishedItems,
          nextBoundary: state.studentNextBoundary ?? undefined,
        };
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
function syntheticResultId(value: number): string {
  return `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
}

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
  state.historyServiceModuleEvaluated = false;
  state.repositoryModuleEvaluated = false;
  state.repositoryConstructed = false;
  state.publishedCalls.length = 0;
  state.studentPageCalls.length = 0;
  state.historyCalls.length = 0;
  state.historyPageCalls.length = 0;
  state.publishedItems = [];
  state.studentPageResponse = null;
  state.studentNextBoundary = null;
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
    expect(state.studentPageCalls).toEqual([]);
    expect(state.historyCalls).toEqual([]);
  });

  it("keeps denied context unavailable without evaluating Result persistence", async () => {
    state.access = { status: "DENIED" };
    const { default: listRoute } = await import("./page");
    const { default: historyRoute } = await import("./[resultId]/history/page");

    const deniedResults = await listRoute({
      searchParams: Promise.resolve({}),
    });
    expectState(deniedResults, "StudentSportsUnavailableState");
    expectSportsUnavailable(unavailableMarkup(deniedResults), "Results");
    const deniedHistory = await historyRoute({
      params: Promise.resolve({ resultId: resultAId }),
      searchParams: Promise.resolve({ before: "1" }),
    });
    expectState(deniedHistory, "StudentSportsUnavailableState");
    expectSportsUnavailable(
      unavailableMarkup(deniedHistory),
      "Correction history",
    );
    expect(state.repositoryModuleEvaluated).toBe(false);
    expect(state.repositoryConstructed).toBe(false);
    expect(state.publishedCalls).toEqual([]);
    expect(state.studentPageCalls).toEqual([]);
    expect(state.historyCalls).toEqual([]);
  });

  it("keeps a tenant-hint mismatch denied before reading a continuation page", async () => {
    state.access = { status: "DENIED" };
    const { default: route } = await import("./[resultId]/history/page");

    const output = await route({
      params: Promise.resolve({ resultId: resultAId }),
      searchParams: Promise.resolve({ tenant: "campus-b", before: "1" }),
    });
    expectState(output, "StudentSportsUnavailableState");
    expectSportsUnavailable(unavailableMarkup(output), "Correction history");
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "campus-b" },
    ]);
    expect(state.repositoryModuleEvaluated).toBe(false);
    expect(state.historyPageCalls).toEqual([]);
  });

  it("keeps invalid Correction history IDs generic across revision boundary shapes", async () => {
    state.access = readyAccess();
    const invalidResultId = "invalid-result-id";
    const boundaryCases: readonly {
      before?: string | string[];
    }[] = [
      {},
      { before: "1" },
      { before: "01" },
      { before: ["2", "1"] },
    ];
    const { default: route } = await import("./[resultId]/history/page");
    let genericMarkup: string | undefined;

    for (const { before } of boundaryCases) {
      const output = await route({
        params: Promise.resolve({ resultId: invalidResultId }),
        searchParams: Promise.resolve({
          tenant: "campus-a",
          ...(before === undefined ? {} : { before }),
        }),
      });

      expectState(output, "StudentSportsUnavailableState");
      const markup = unavailableMarkup(output);
      expectSportsUnavailable(markup, "Correction history");
      expect(markup).not.toContain(invalidResultId);
      expect(markup).not.toContain('href=""');
      expect(markup).not.toContain("Latest revisions");
      if (genericMarkup === undefined) {
        genericMarkup = markup;
      } else {
        expect(markup).toBe(genericMarkup);
      }

      expect(state.historyServiceModuleEvaluated).toBe(false);
      expect(state.repositoryModuleEvaluated).toBe(false);
      expect(state.repositoryConstructed).toBe(false);
      expect(state.historyCalls).toEqual([]);
      expect(state.historyPageCalls).toEqual([]);
    }

    expect(state.contextRequests).toEqual(
      Array.from({ length: boundaryCases.length }, () => ({
        mode: "current",
        expectedTenantSlug: "campus-a",
      })),
    );
  });

  it.each(["01", "2147483648", ["2", "1"]])(
    "rejects malformed or repeated history boundaries without loading Result persistence: %p",
    async (before) => {
      state.access = readyAccess();
      const returnCursor = `${resultBId}.4`;
      const { default: route } = await import("./[resultId]/history/page");
      const output = await route({
        params: Promise.resolve({ resultId: resultAId }),
        searchParams: Promise.resolve({
          tenant: "campus-b",
          sport: "  Track & Field / 100?  ",
          competition: " Campus League ",
          team: " Campus United ",
          fromCursor: returnCursor,
          before,
        }),
      });

      expectState(output, "StudentResultHistoryPage");
      const markup = unavailableMarkup(output);
      expect(markup).toContain(
        "This revision page is unavailable. Return to the latest revisions.",
      );
      expect(markup).not.toContain('aria-label="Result revisions"');
      const encodedFilters =
        "sport=Track+%26+Field+%2F+100%3F&amp;competition=Campus+League&amp;team=Campus+United";
      expect(markup).toContain(
        "href=\"/sports/results?tenant=campus-a&amp;" +
          encodedFilters +
          "&amp;cursor=" +
          returnCursor +
          "\">Results</a>",
      );
      expectHistoryRecoveryLink(
        markup,
        "/sports/results/" +
          resultAId +
          "/history?tenant=campus-a&amp;" +
          encodedFilters +
          "&amp;fromCursor=" +
          returnCursor,
        "This revision page is unavailable. Return to the latest revisions.",
      );
      expect(markup).not.toContain("before=");
      expect(markup).not.toContain("2147483648");
      expect(state.contextRequests).toEqual([
        { mode: "current", expectedTenantSlug: "campus-b" },
      ]);
      expect(state.historyServiceModuleEvaluated).toBe(false);
      expect(state.repositoryModuleEvaluated).toBe(false);
      expect(state.repositoryConstructed).toBe(false);
      expect(state.historyCalls).toEqual([]);
      expect(state.historyPageCalls).toEqual([]);
    },
  );

  it("omits repeated, blank, and overlong filters during malformed-boundary recovery", async () => {
    state.access = readyAccess();
    const longTeam = "T".repeat(121);
    const { default: route } = await import("./[resultId]/history/page");
    const output = await route({
      params: Promise.resolve({ resultId: resultAId }),
      searchParams: Promise.resolve({
        tenant: "campus-b",
        sport: ["Football", "Netball"],
        competition: "   ",
        team: longTeam,
        before: "01",
      }),
    });

    expectState(output, "StudentResultHistoryPage");
    const props = (output as { props: Record<string, unknown> }).props;
    expect(props).toMatchObject({
      resultLabel: "Published Result correction history",
      tenantSlug: "campus-a",
      invalidBoundary: true,
      returnFilters: {
        sport: undefined,
        competition: undefined,
        team: undefined,
      },
    });
    const markup = unavailableMarkup(output);
    expect(markup).toContain(
      "This revision page is unavailable. Return to the latest revisions.",
    );
    expect(markup).toContain("href=\"/sports/results?tenant=campus-a\"");
    expect(markup).toContain(">Results</a>");
    expectHistoryRecoveryLink(
      markup,
      "/sports/results/" + resultAId + "/history?tenant=campus-a",
      "This revision page is unavailable. Return to the latest revisions.",
    );
    expect(markup).toContain(">Latest revisions</a>");
    expect(markup).not.toContain("sport=");
    expect(markup).not.toContain("competition=");
    expect(markup).not.toContain("team=");
    expect(markup).not.toContain("before=");
    expect(markup).not.toContain(longTeam);
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "campus-b" },
    ]);
    expect(state.historyServiceModuleEvaluated).toBe(false);
    expect(state.repositoryModuleEvaluated).toBe(false);
    expect(state.repositoryConstructed).toBe(false);
    expect(state.historyCalls).toEqual([]);
    expect(state.historyPageCalls).toEqual([]);
  });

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
      searchParams: Promise.resolve({
        tenant: "campus-b",
        sport: "  Track & Field / 100?  ",
        competition: " Campus League ",
        team: " Campus United ",
        fromCursor: `${resultBId}.4`,
        before: "1",
      }),
    });

    expectState(output, "StudentResultHistoryPage");
    expect((output as { props: Record<string, unknown> }).props).toMatchObject({
      hasLatest: true,
      hasEarlier: false,
      history: [],
    });
    const markup = unavailableMarkup(output);
    const returnCursor = `${resultBId}.4`;
    const encodedFilters =
      "sport=Track+%26+Field+%2F+100%3F&amp;competition=Campus+League&amp;team=Campus+United";
    expectHistoryRecoveryLink(
      markup,
      "/sports/results/" +
        resultAId +
        "/history?tenant=campus-a&amp;" +
        encodedFilters +
        "&amp;fromCursor=" +
        returnCursor,
      "No earlier revisions are available before this revision.",
    );
    expect(markup).not.toContain("before=");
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

    expectState(foreignTenantResult, "StudentSportsUnavailableState");
    expectState(unpublishedResult, "StudentSportsUnavailableState");
    expectSportsUnavailable(
      unavailableMarkup(foreignTenantResult),
      "Correction history",
    );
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
    expectCampusHomeRetryLink(markup);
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
    expectCampusHomeRetryLink(historyMarkup);
    expect(historyMarkup).not.toContain(">Results</a>");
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
    const resultsServiceSpy = vi.spyOn(ListResultsService.prototype, "listStudentResultPage");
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
    expectCampusHomeRetryLink(failedMarkup);
    expect(failedMarkup).not.toContain("PRIVATE_RESULT_FAILURE_CANARY");
    expect(failedMarkup).not.toContain("PRIVATE_SPORT_QUERY_CANARY");
    expect(failedMarkup).not.toContain("PRIVATE_TEAM_QUERY_CANARY");
    expect(state.publishedFailuresRemaining).toBe(0);
    expect(state.studentPageCalls).toEqual([
      {
        tenantId: tenantAId,
        options: {
          sportName: "PRIVATE_SPORT_QUERY_CANARY",
          competitionName: "Campus League",
          teamName: "PRIVATE_TEAM_QUERY_CANARY",
          fixtureId: undefined,
          limit: 50,
        },
        boundary: undefined,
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
    expect(state.studentPageCalls).toEqual([
      {
        tenantId: tenantAId,
        options: {
          sportName: "PRIVATE_SPORT_QUERY_CANARY",
          competitionName: "Campus League",
          teamName: "PRIVATE_TEAM_QUERY_CANARY",
          fixtureId: undefined,
          limit: 50,
        },
        boundary: undefined,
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
        boundary: undefined,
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
      competition: "PRIVATE_HISTORY_COMPETITION_CANARY",
      team: "PRIVATE_HISTORY_TEAM_CANARY",
      before: "2147483647",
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
    expectCampusHomeRetryLink(failedMarkup);
    expectResolvedResultsRetryLink(failedMarkup);
    expect(failedMarkup).not.toContain("PRIVATE_HISTORY_FAILURE_CANARY");
    expect(failedMarkup).not.toContain(retrySearchParams.tenant);
    expect(failedMarkup).not.toContain(retrySearchParams.sport);
    expect(failedMarkup).not.toContain(retrySearchParams.competition);
    expect(failedMarkup).not.toContain(retrySearchParams.team);
    expect(failedMarkup).not.toContain(retrySearchParams.before);
    expect(failedMarkup).not.toContain("before=");
    expect(failedMarkup).not.toContain(resultAId);
    expect(state.historyFailuresRemaining).toBe(0);
    expect(state.historyCalls).toEqual([
      { tenantId: tenantAId, resultId: resultAId, limit: 50 },
    ]);
    expect(state.historyPageCalls).toEqual([
      {
        tenantId: tenantAId,
        resultId: resultAId,
        before: 2147483647,
        limit: 50,
      },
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
    expect(state.historyPageCalls).toEqual([
      {
        tenantId: tenantAId,
        resultId: resultAId,
        before: 2147483647,
        limit: 50,
      },
      {
        tenantId: tenantAId,
        resultId: resultAId,
        before: 2147483647,
        limit: 50,
      },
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

  it("offers Results after the Correction history service itself rejects", async () => {
    state.access = readyAccess();
    const before = 2147483647;
    const searchParams = {
      tenant: "PRIVATE_HISTORY_TENANT_QUERY_CANARY",
      sport: "PRIVATE_HISTORY_SPORT_CANARY",
      competition: "PRIVATE_HISTORY_COMPETITION_CANARY",
      team: "PRIVATE_HISTORY_TEAM_CANARY",
      before: String(before),
    };
    const { ListResultsService } = await import("@/application/sports/list-results");
    const historyServiceSpy = vi
      .spyOn(ListResultsService.prototype, "listCorrectionHistoryPage")
      .mockRejectedValueOnce(new Error("PRIVATE_HISTORY_SERVICE_FAILURE_CANARY"));
    const { default: route } = await import("./[resultId]/history/page");
    const output = await route({
      params: Promise.resolve({ resultId: resultAId }),
      searchParams: Promise.resolve(searchParams),
    });
    const historyServiceCalls = [...historyServiceSpy.mock.calls];
    historyServiceSpy.mockRestore();

    expectState(output, "StudentSportsReadRetryState");
    const markup = unavailableMarkup(output);
    expect(markup).toContain("We couldn’t load Correction history right now.");
    expectCampusHomeRetryLink(markup);
    expectResolvedResultsRetryLink(markup);
    expect(markup).not.toContain("PRIVATE_HISTORY_SERVICE_FAILURE_CANARY");
    expect(markup).not.toContain(searchParams.tenant);
    expect(markup).not.toContain(searchParams.sport);
    expect(markup).not.toContain(searchParams.competition);
    expect(markup).not.toContain(searchParams.team);
    expect(markup).not.toContain(searchParams.before);
    expect(markup).not.toContain("before=");
    expect(markup).not.toContain(resultAId);
    expect(historyServiceCalls).toHaveLength(1);
    expect(historyServiceCalls[0]?.[0]).toEqual({
      trustedContext: tenantContext,
      requestedTenantId: tenantAId,
      resultId: resultAId,
      before,
    });
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: searchParams.tenant },
    ]);
    expect(state.historyCalls).toEqual([]);
  });
  it("reads only the resolved Tenant's published Results and keeps the query tenant as a consistency hint", async () => {
    state.access = readyAccess();
    state.publishedItems = [publishedResult];
    const { default: route, metadata } = await import("./page");
    expect(metadata.title).toBe("Results | CampusHub");
    const output = await route({
      searchParams: Promise.resolve({ tenant: "campus-b", sport: "Football" }),
    });

    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "campus-b" },
    ]);
    expect(state.studentPageCalls).toEqual([
      {
        tenantId: tenantAId,
        options: {
          sportName: "Football",
          competitionName: undefined,
          teamName: undefined,
          fixtureId: undefined,
          limit: 50,
        },
        boundary: undefined,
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

  it("passes a versioned continuation under the resolved Tenant and keeps filters for Latest results", async () => {
    state.access = readyAccess();
    state.publishedItems = [publishedResult];
    const cursor = `${resultAId}.2`;
    const { default: route } = await import("./page");
    const output = await route({
      searchParams: Promise.resolve({
        tenant: "campus-a",
        sport: " Football ",
        competition: " Campus League ",
        team: " Campus United ",
        cursor,
      }),
    });

    expectState(output, "StudentResultsPage");
    expect(state.studentPageCalls).toEqual([
      {
        tenantId: tenantAId,
        options: {
          sportName: "Football",
          competitionName: "Campus League",
          teamName: "Campus United",
          fixtureId: undefined,
          limit: 50,
        },
        boundary: { resultId: resultAId, version: 2 },
      },
    ]);
    expect((output as { props: Record<string, unknown> }).props).toMatchObject({
      tenantSlug: "campus-a",
      selectedSport: "Football",
      selectedCompetition: "Campus League",
      selectedTeam: "Campus United",
      hasLatest: true,
      items: [{ resultId: resultAId }],
    });
    const markup = unavailableMarkup(output);
    expect(markup).toContain(
      'href="/sports/results?tenant=campus-a&amp;sport=Football&amp;competition=Campus+League&amp;team=Campus+United">Latest results</a>',
    );
    expect(markup).toContain(
      `href="/sports/results/${resultAId}/history?tenant=campus-a&amp;sport=Football&amp;competition=Campus+League&amp;team=Campus+United&amp;fromCursor=${cursor}"`,
    );
    expect(markup).not.toContain("cursor=");
  });

  it("describes Latest results with the status on an empty filtered continuation", async () => {
    state.access = readyAccess();
    state.studentPageResponse = { ok: true, items: [] };
    const cursor = `${resultAId}.2`;
    const { default: route } = await import("./page");
    const output = await route({
      searchParams: Promise.resolve({
        tenant: "campus-a",
        sport: " Football ",
        competition: " Campus League ",
        team: " Campus United ",
        cursor,
      }),
    });

    expectState(output, "StudentResultsPage");
    expect(state.studentPageCalls).toEqual([
      {
        tenantId: tenantAId,
        options: {
          sportName: "Football",
          competitionName: "Campus League",
          teamName: "Campus United",
          fixtureId: undefined,
          limit: 50,
        },
        boundary: { resultId: resultAId, version: 2 },
      },
    ]);
    expect((output as { props: Record<string, unknown> }).props).toMatchObject({
      tenantSlug: "campus-a",
      selectedSport: "Football",
      selectedCompetition: "Campus League",
      selectedTeam: "Campus United",
      hasLatest: true,
      items: [],
    });

    const markup = unavailableMarkup(output);
    const emptyContinuationStatus = (
      markup.match(/<p\b[^>]*>[\s\S]*?<\/p>/g) ?? []
    ).find((paragraph) =>
      paragraph.includes('id="results-empty-continuation"'),
    );
    expect(emptyContinuationStatus).toMatch(
      /^<p\b(?=[^>]*\bid="results-empty-continuation")(?=[^>]*\brole="status")[^>]*>No more published Results appear after this page\.<\/p>$/,
    );

    const latestResultsLink = markup.match(/<a\b([^>]*)>Latest results<\/a>/);
    const latestResultsAttributes = latestResultsLink?.[1] ?? "";
    expect(latestResultsAttributes.match(/\bhref="([^"]*)"/)?.[1]).toBe(
      "/sports/results?tenant=campus-a&amp;sport=Football&amp;competition=Campus+League&amp;team=Campus+United",
    );
    expect(
      latestResultsAttributes.match(/\baria-describedby="([^"]*)"/)?.[1],
    ).toBe("results-empty-continuation");
    expect(markup).not.toContain("<article");
    expect(markup).not.toMatch(/<a\b[^>]*>Next page<\/a>/);
  });

  it("renders 50 distinct Results and uses item 50 for Next, with no Next on the terminal page", async () => {
    state.access = readyAccess();
    const rows = Array.from({ length: 50 }, (_, index) => ({
      result: {
        id: syntheticResultId(index + 100),
        fixtureId: syntheticResultId(index + 1_000),
        version: index + 1,
      },
      revision: {
        revisionNumber: 2,
        homeScore: index,
        awayScore: index + 1,
        createdAt: correctionDate,
      },
      sportName: "Football",
      competitionName: "Campus League",
      homeTeamName: `Home ${index + 1}`,
      awayTeamName: `Away ${index + 1}`,
      campusLabel: "Main Campus",
      startsAt: resultDate,
      venue: "Main pitch",
    }));
    const boundaryResult = rows[49]!.result;
    state.publishedItems = rows;
    state.studentNextBoundary = {
      resultId: boundaryResult.id,
      version: boundaryResult.version,
    };
    const searchParams = {
      tenant: "campus-a",
      sport: " Football ",
      competition: " Campus League ",
      team: " Campus United ",
    };
    const { default: route } = await import("./page");

    const nextPageOutput = await route({
      searchParams: Promise.resolve(searchParams),
    });
    expectState(nextPageOutput, "StudentResultsPage");
    const nextPageMarkup = unavailableMarkup(nextPageOutput);
    expect(nextPageMarkup.match(/<article\b/g)).toHaveLength(50);
    expect(nextPageMarkup).toContain(
      `href="/sports/results?tenant=campus-a&amp;sport=Football&amp;competition=Campus+League&amp;team=Campus+United&amp;cursor=${boundaryResult.id}.${boundaryResult.version}">Next page</a>`,
    );

    state.studentPageCalls.length = 0;
    state.studentNextBoundary = null;
    const terminalOutput = await route({
      searchParams: Promise.resolve(searchParams),
    });
    expectState(terminalOutput, "StudentResultsPage");
    const terminalMarkup = unavailableMarkup(terminalOutput);
    expect(terminalMarkup.match(/<article\b/g)).toHaveLength(50);
    expect(terminalMarkup).not.toContain(">Next page</a>");
    expect(state.studentPageCalls).toHaveLength(1);
  });

  it("shows a generic recovery page for an invalid result cursor with no result cards", async () => {
    state.access = readyAccess();
    state.studentPageResponse = { ok: false, error: "INVALID_CURSOR" };
    const { default: route } = await import("./page");
    const output = await route({
      searchParams: Promise.resolve({
        tenant: "campus-a",
        sport: "Football",
        competition: "Campus League",
        team: "Campus United",
        cursor: `${resultBId}.4`,
      }),
    });

    expectState(output, "StudentResultsPage");
    expect((output as { props: Record<string, unknown> }).props).toMatchObject({
      items: [],
      invalidPage: true,
      hasLatest: true,
    });
    const markup = unavailableMarkup(output);
    expectResultsPageRecoveryLink(
      markup,
      "/sports/results?tenant=campus-a&amp;sport=Football&amp;competition=Campus+League&amp;team=Campus+United",
    );
    expect(markup).not.toContain(`View correction history for`);
    expect(markup).not.toContain(resultAId);
    expect(state.studentPageCalls).toHaveLength(1);
  });

  it("treats a repeated cursor as generic recovery before calling the repository", async () => {
    state.access = readyAccess();
    const cursor = `${resultAId}.2`;
    const { default: route } = await import("./page");
    const output = await route({
      searchParams: Promise.resolve({
        tenant: "campus-a",
        sport: "Football",
        cursor: [cursor, cursor],
      }),
    });

    expectState(output, "StudentResultsPage");
    const markup = unavailableMarkup(output);
    expectResultsPageRecoveryLink(
      markup,
      "/sports/results?tenant=campus-a&amp;sport=Football",
    );
    expect(markup).not.toContain("cursor=");
    expect(markup).not.toContain('<article');
    expect(state.studentPageCalls).toEqual([]);
  });

  it("shows Results recovery for repeated and overlong filters without reading the repository", async () => {
    state.access = readyAccess();
    state.publishedItems = [publishedResult];
    const longTeam = "T".repeat(121);
    const invalidRequests: readonly {
      searchParams: Record<string, string | string[] | undefined>;
      rejectedValues: readonly string[];
    }[] = [
      {
        searchParams: { sport: ["Football", "Rugby"] },
        rejectedValues: ["Football", "Rugby"],
      },
      {
        searchParams: { team: longTeam },
        rejectedValues: [longTeam],
      },
    ];
    const { default: route } = await import("./page");

    for (const { searchParams, rejectedValues } of invalidRequests) {
      const output = await route({ searchParams: Promise.resolve(searchParams) });

      expectState(output, "StudentResultsPage");
      const props = (output as { props: Record<string, unknown> }).props;
      expect(props).toMatchObject({
        items: [],
        invalidRequest: true,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Pacific/Kiritimati",
      });
      for (const omittedProp of [
        "selectedSport",
        "selectedCompetition",
        "selectedTeam",
        "nextCursor",
        "hasLatest",
        "invalidPage",
      ]) {
        expect(props).not.toHaveProperty(omittedProp);
      }

      const markup = unavailableMarkup(output);
      expect(markup).toContain(
        "This Results request is invalid. Clear filters or enter new ones and try again.",
      );
      expect(markup).toContain('href="/sports/results?tenant=campus-a"');
      expect(markup).not.toContain('/sports/results?tenant=campus-a&amp;');
      expect(markup).toContain(">Clear filters</a>");
      for (const field of ["sport", "competition", "team"]) {
        expect(markup).toContain('name="' + field + '" value=""');
      }
      for (const rejectedValue of rejectedValues) {
        expect(markup).not.toContain(rejectedValue);
      }
      expect(markup).not.toContain("<article");
      expect(markup).not.toContain(resultAId);
      expect(markup).not.toContain("Campus United");
    }

    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: undefined },
      { mode: "current", expectedTenantSlug: undefined },
    ]);
    expect(state.publishedCalls).toEqual([]);
    expect(state.studentPageCalls).toEqual([]);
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
    const { default: route, metadata } = await import("./[resultId]/history/page");
    expect(metadata.title).toBe("Correction history | CampusHub");
    const output = await route({
      params: Promise.resolve({ resultId: resultAId }),
      searchParams: Promise.resolve({ tenant: "campus-a" }),
    });

    expect(state.historyCalls).toEqual([
      { tenantId: tenantAId, resultId: resultAId, limit: 50 },
    ]);
    const props = (output as { props: Record<string, unknown> }).props;
    expect(props).toMatchObject({
      resultLabel: "Published Result correction history",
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
    const markup = unavailableMarkup(output);
    expect(markup).toContain('href="/sports/results?tenant=campus-a"');
    expect(markup).not.toContain("sport=");
    expect(markup).not.toContain("competition=");
    expect(markup).not.toContain("team=");
    expect(JSON.stringify(props)).not.toContain(membershipAId);
  });

  it("keeps resolved Results filters in history navigation and revision links", async () => {
    state.access = readyAccess();
    const normalizedTeam = "T".repeat(120);
    const returnCursor = `${resultBId}.4`;
    state.historyPageByTenantAndResult[`${tenantAId}:${resultAId}`] = {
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
      hasEarlier: true,
    };
    const { ListResultsService } = await import("@/application/sports/list-results");
    const historyServiceSpy = vi.spyOn(
      ListResultsService.prototype,
      "listCorrectionHistoryPage",
    );
    const { default: route } = await import("./[resultId]/history/page");
    const output = await route({
      params: Promise.resolve({ resultId: resultAId }),
      searchParams: Promise.resolve({
        tenant: "campus-b",
        sport: "  Track & Field / 100?  ",
        competition: " Campus League ",
        team: `  ${normalizedTeam}  `,
        fromCursor: returnCursor,
        before: "3",
      }),
    });

    expectState(output, "StudentResultHistoryPage");
    const props = (output as { props: Record<string, unknown> }).props;
    expect(props).toMatchObject({
      tenantSlug: "campus-a",
      returnCursor,
      returnFilters: {
        sport: "Track & Field / 100?",
        competition: "Campus League",
        team: normalizedTeam,
      },
    });
    expect(state.historyPageCalls).toEqual([
      { tenantId: tenantAId, resultId: resultAId, before: 3, limit: 50 },
    ]);
    expect(state.historyCalls).toEqual([
      { tenantId: tenantAId, resultId: resultAId, limit: 50 },
    ]);
    expect(historyServiceSpy.mock.calls).toEqual([
      [
        {
          trustedContext: tenantContext,
          requestedTenantId: tenantAId,
          resultId: resultAId,
          before: 3,
        },
      ],
    ]);

    const markup = unavailableMarkup(output);
    const encodedFilters =
      `sport=Track+%26+Field+%2F+100%3F&amp;competition=Campus+League&amp;team=${normalizedTeam}`;
    expect(markup).toContain(
      `href="/sports/results?tenant=campus-a&amp;${encodedFilters}&amp;cursor=${returnCursor}">Results</a>`,
    );
    expect(markup).toContain(
      `href="/sports/results/${resultAId}/history?tenant=campus-a&amp;${encodedFilters}&amp;fromCursor=${returnCursor}">Latest revisions</a>`,
    );
    expect(markup).toContain(
      `href="/sports/results/${resultAId}/history?tenant=campus-a&amp;${encodedFilters}&amp;fromCursor=${returnCursor}&amp;before=2">Earlier revisions</a>`,
    );
    expect(markup).not.toContain("before=3");
  });

  it("omits repeated, blank, and overlong history return filters", async () => {
    state.access = readyAccess();
    const longTeam = "T".repeat(121);
    state.historyPageByTenantAndResult[`${tenantAId}:${resultAId}`] = {
      ok: true,
      items: [
        {
          revisionNumber: 2,
          homeScore: 2,
          awayScore: 1,
          correctionReason: null,
          createdAt: correctionDate,
          actorMembershipId: membershipAId,
        },
      ],
      hasEarlier: true,
    };
    const { default: route } = await import("./[resultId]/history/page");
    const output = await route({
      params: Promise.resolve({ resultId: resultAId }),
      searchParams: Promise.resolve({
        tenant: "campus-a",
        sport: ["Football", "Netball"],
        competition: "   ",
        team: longTeam,
        before: "3",
      }),
    });

    expectState(output, "StudentResultHistoryPage");
    expect((output as { props: Record<string, unknown> }).props).toMatchObject({
      tenantSlug: "campus-a",
      returnCursor: undefined,
      returnFilters: {
        sport: undefined,
        competition: undefined,
        team: undefined,
      },
    });
    const markup = unavailableMarkup(output);
    expect(markup).toContain('href="/sports/results?tenant=campus-a">Results</a>');
    expect(markup).toContain(
      `href="/sports/results/${resultAId}/history?tenant=campus-a">Latest revisions</a>`,
    );
    expect(markup).toContain(
      `href="/sports/results/${resultAId}/history?tenant=campus-a&amp;before=2">Earlier revisions</a>`,
    );
    expect(markup).not.toContain("fromCursor=");
    expect(markup).not.toContain("sport=");
    expect(markup).not.toContain("competition=");
    expect(markup).not.toContain("team=");
    expect(markup).not.toContain(longTeam);
    expect(state.historyPageCalls).toEqual([
      { tenantId: tenantAId, resultId: resultAId, before: 3, limit: 50 },
    ]);
    expect(state.historyCalls).toEqual([
      { tenantId: tenantAId, resultId: resultAId, limit: 50 },
    ]);
  });

  it.each([
    { label: "absent", fromCursor: undefined },
    { label: "repeated", fromCursor: [`${resultBId}.4`, `${resultBId}.4`] },
    { label: "malformed revision", fromCursor: `${resultBId}.04` },
    { label: "malformed UUID", fromCursor: "invalid.4" },
    { label: "multiple separators", fromCursor: `${resultBId}.4.5` },
    { label: "overlong", fromCursor: `${resultBId}.${"9".repeat(11)}` },
  ])("drops a $label return cursor while preserving valid filters", async ({ fromCursor }) => {
    state.access = readyAccess();
    state.historyPageByTenantAndResult[`${tenantAId}:${resultAId}`] = {
      ok: true,
      items: [
        {
          revisionNumber: 2,
          homeScore: 2,
          awayScore: 1,
          correctionReason: null,
          createdAt: correctionDate,
        },
      ],
      hasEarlier: true,
    };
    const { default: route } = await import("./[resultId]/history/page");
    const output = await route({
      params: Promise.resolve({ resultId: resultAId }),
      searchParams: Promise.resolve({
        tenant: "campus-b",
        sport: " Football ",
        competition: " Campus League ",
        team: " Campus United ",
        before: "3",
        ...(fromCursor === undefined ? {} : { fromCursor }),
      }),
    });

    expectState(output, "StudentResultHistoryPage");
    expect((output as { props: Record<string, unknown> }).props).toMatchObject({
      tenantSlug: "campus-a",
      returnCursor: undefined,
      returnFilters: {
        sport: "Football",
        competition: "Campus League",
        team: "Campus United",
      },
    });
    const markup = unavailableMarkup(output);
    const encodedFilters =
      "sport=Football&amp;competition=Campus+League&amp;team=Campus+United";
    expect(markup).toContain(
      `href="/sports/results?tenant=campus-a&amp;${encodedFilters}">Results</a>`,
    );
    expect(markup).toContain(
      `href="/sports/results/${resultAId}/history?tenant=campus-a&amp;${encodedFilters}">Latest revisions</a>`,
    );
    expect(markup).toContain(
      `href="/sports/results/${resultAId}/history?tenant=campus-a&amp;${encodedFilters}&amp;before=2">Earlier revisions</a>`,
    );
    expect(markup).not.toContain("cursor=");
    expect(markup).not.toContain("fromCursor=");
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

    expectState(otherTenantResult, "StudentSportsUnavailableState");
    expectState(missingResult, "StudentSportsUnavailableState");
    const otherTenantMarkup = unavailableMarkup(otherTenantResult);
    const missingMarkup = unavailableMarkup(missingResult);
    expectSportsUnavailable(otherTenantMarkup, "Correction history");
    expectSportsUnavailable(missingMarkup, "Correction history");
    expect(otherTenantMarkup).toBe(missingMarkup);

    state.access = { status: "DENIED" };
    const deniedResult = await route({
      params: Promise.resolve({ resultId: resultBId }),
      searchParams: Promise.resolve({ tenant: "campus-a" }),
    });
    const deniedMarkup = unavailableMarkup(deniedResult);
    expectState(deniedResult, "StudentSportsUnavailableState");
    expectSportsUnavailable(deniedMarkup, "Correction history");
    expect(deniedMarkup).toBe(otherTenantMarkup);
    expect(deniedMarkup).toBe(missingMarkup);
    expect(state.historyCalls).toEqual([
      { tenantId: tenantAId, resultId: resultBId, limit: 50 },
      { tenantId: tenantAId, resultId: missingResultId, limit: 50 },
    ]);
  });

  it("rejects an array tenant hint before evaluating Result persistence", async () => {
    state.access = { status: "DENIED" };
    const { default: route } = await import("./page");

    const output = await route({
      searchParams: Promise.resolve({ tenant: ["campus-a", "campus-b"] }),
    });
    expectState(output, "StudentSportsUnavailableState");
    expectSportsUnavailable(unavailableMarkup(output), "Results");
    expect(state.contextRequests).toEqual([
      { mode: "current", expectedTenantSlug: "" },
    ]);
    expect(state.repositoryModuleEvaluated).toBe(false);
  });
});
