import { describe, expect, it, vi } from "vitest";

import type { TrustedRequestContext } from "@/domain/authorization/trusted-request-context";
import type { ResultRevision } from "@/domain/sports/results";
import type { ResultListItem } from "@/server/repositories/result-repository";

import { ListResultsService } from "./list-results";

const tenantId = "00000000-0000-4000-8000-000000000001";
const context: TrustedRequestContext = {
  identitySubjectId: "identity-a",
  tenantId,
  membershipId: "00000000-0000-4000-8000-000000000002",
  tenantStatus: "active",
  membershipStatus: "verified",
  assuranceLevel: "L2",
};
const date = new Date("2026-09-10T12:00:00.000Z");
const item: ResultListItem = {
  result: {
    id: "00000000-0000-4000-8000-000000000003",
    tenantId,
    fixtureId: "00000000-0000-4000-8000-000000000004",
    lifecycle: "published",
    draftHomeScore: null,
    draftAwayScore: null,
    currentRevisionNumber: 1,
    version: 2,
    createdAt: date,
    updatedAt: date,
  },
  revision: {
    id: "00000000-0000-4000-8000-000000000005",
    tenantId,
    resultId: "00000000-0000-4000-8000-000000000003",
    revisionNumber: 1,
    homeScore: 0,
    awayScore: 0,
    actorMembershipId: "00000000-0000-4000-8000-000000000002",
    correctionReason: null,
    createdAt: date,
  },
  sportName: "Football",
  competitionName: "Campus League",
  homeTeamName: "Home",
  awayTeamName: "Away",
  campusLabel: "Main Campus",
  startsAt: date,
  venue: "Main pitch",
};

describe("ListResultsService", () => {
  it("carries the current published revision date only for a corrected Result", async () => {
    const correctionDate = new Date("2026-06-01T10:30:00.000Z");
    const correctedItem: ResultListItem = {
      ...item,
      revision: {
        ...item.revision,
        revisionNumber: 2,
        homeScore: 2,
        awayScore: 1,
        correctionReason: "The referee confirmed the corrected score.",
        createdAt: correctionDate,
      },
    };
    const listPublishedResultsForTenant = vi.fn(async () => [item]);
    listPublishedResultsForTenant
      .mockResolvedValueOnce([item])
      .mockResolvedValueOnce([correctedItem]);
    const service = new ListResultsService({
      results: {
        listPublishedResultsForTenant,
        listResultRevisionsForTenant: vi.fn(async () => ({ ok: true as const, items: [item.revision] })),
      },
    });

    await expect(
      service.listResults({ trustedContext: context, requestedTenantId: tenantId }),
    ).resolves.toMatchObject({
      outcome: "READY",
      items: [
        {
          startsAt: date,
          revisionNumber: 1,
          corrected: false,
          correctedAt: null,
        },
      ],
    });
    await expect(
      service.listResults({ trustedContext: context, requestedTenantId: tenantId }),
    ).resolves.toMatchObject({
      outcome: "READY",
      items: [
        {
          startsAt: date,
          revisionNumber: 2,
          corrected: true,
          correctedAt: correctionDate,
        },
      ],
    });
  });

  it("reads published results with normalized bounded filters and redacts actor identity", async () => {
    const listPublishedResultsForTenant = vi.fn(async () => [item]);
    const service = new ListResultsService({
      results: {
        listPublishedResultsForTenant,
        listResultRevisionsForTenant: vi.fn(async () => ({ ok: true as const, items: [item.revision] })),
      },
    });
    await expect(
      service.listResults({
        trustedContext: context,
        requestedTenantId: tenantId,
        filters: { sportName: " Football ", teamName: "  " },
      }),
    ).resolves.toMatchObject({ outcome: "READY", items: [{ resultId: item.result.id, homeScore: 0, awayScore: 0, venue: "Main pitch" }] });
    expect(listPublishedResultsForTenant).toHaveBeenCalledWith(tenantId, {
      sportName: "Football",
      competitionName: undefined,
      teamName: undefined,
      fixtureId: undefined,
      limit: 50,
    });
    const readResult = await service.listResults({ trustedContext: context, requestedTenantId: tenantId });
    expect(JSON.stringify(readResult)).not.toContain(item.revision.actorMembershipId);
  });

  it("does not call the repository for a wrong Tenant or unbounded filters", async () => {
    const listPublishedResultsForTenant = vi.fn(async () => [item]);
    const listResultRevisionsForTenant = vi.fn(async () => ({ ok: true as const, items: [item.revision] }));
    const service = new ListResultsService({ results: { listPublishedResultsForTenant, listResultRevisionsForTenant } });
    await expect(service.listResults({ trustedContext: context, requestedTenantId: "00000000-0000-4000-8000-000000000099", filters: {} })).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
    await expect(service.listResults({ trustedContext: context, requestedTenantId: tenantId, filters: { limit: 101 } })).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
    await expect(service.listCorrectionHistory({ trustedContext: context, requestedTenantId: tenantId, resultId: item.result.id, limit: 50 })).resolves.toMatchObject({ outcome: "HISTORY", items: [{ revisionNumber: 1 }] });
    expect(listPublishedResultsForTenant).toHaveBeenCalledTimes(0);
    expect(listResultRevisionsForTenant).toHaveBeenCalledTimes(1);
  });

  it.each([null, undefined, "invalid", 42, true, {}, { trustedContext: context }, { requestedTenantId: tenantId }])(
    "denies malformed root input for listResults without calling the repository: %p",
    async (input) => {
      const listPublishedResultsForTenant = vi.fn(async () => [item]);
      const service = new ListResultsService({
        results: {
          listPublishedResultsForTenant,
          listResultRevisionsForTenant: vi.fn(async () => ({ ok: true as const, items: [item.revision] })),
        },
      });

      await expect(service.listResults(input as never)).resolves.toEqual({
        outcome: "DENIED",
        code: "INVALID_INPUT",
      });
      expect(listPublishedResultsForTenant).not.toHaveBeenCalled();
    },
  );

  it.each([null, undefined, "invalid", 42, true, {}, { trustedContext: context }, { requestedTenantId: tenantId }])(
    "denies malformed root input for listCorrectionHistory without calling the repository: %p",
    async (input) => {
      const listResultRevisionsForTenant = vi.fn(async () => ({ ok: true as const, items: [item.revision] }));
      const service = new ListResultsService({
        results: {
          listPublishedResultsForTenant: vi.fn(async () => [item]),
          listResultRevisionsForTenant,
        },
      });

      await expect(service.listCorrectionHistory(input as never)).resolves.toEqual({
        outcome: "DENIED",
        code: "INVALID_INPUT",
      });
      expect(listResultRevisionsForTenant).not.toHaveBeenCalled();
    },
  );

  it("reads a fixed 50-result page and encodes its displayed boundary", async () => {
    const listStudentResultPageForTenant = vi.fn(async () => ({
      ok: true as const,
      items: [item],
      nextBoundary: { resultId: item.result.id, version: item.result.version },
    }));
    const service = new ListResultsService({
      results: {
        listPublishedResultsForTenant: vi.fn(async () => [item]),
        listResultRevisionsForTenant: vi.fn(async () => ({
          ok: true as const,
          items: [item.revision],
        })),
        listStudentResultPageForTenant,
      },
    });

    await expect(
      service.listStudentResultPage({
        trustedContext: context,
        requestedTenantId: tenantId,
        filters: {
          sportName: " Football ",
          competitionName: " Campus League ",
          teamName: " Home ",
          limit: 2,
        },
      }),
    ).resolves.toMatchObject({
      outcome: "READY",
      items: [{ resultId: item.result.id, homeScore: 0, awayScore: 0 }],
      nextCursor: `${item.result.id}.${item.result.version}`,
    });
    expect(listStudentResultPageForTenant).toHaveBeenCalledWith(
      tenantId,
      {
        sportName: "Football",
        competitionName: "Campus League",
        teamName: "Home",
        fixtureId: undefined,
        limit: 50,
      },
      undefined,
    );
  });

  it.each([
    "",
    "not-a-result.1",
    `${item.result.id}.`,
    `${item.result.id}.0`,
    `${item.result.id}.01`,
    `${item.result.id}.2147483648`,
    `${item.result.id}.1.extra`,
    [item.result.id, "1"],
    1,
    null,
  ])("rejects malformed Student Results cursor %p before repository access", async (cursor) => {
    const listStudentResultPageForTenant = vi.fn();
    const service = new ListResultsService({
      results: {
        listPublishedResultsForTenant: vi.fn(async () => [item]),
        listResultRevisionsForTenant: vi.fn(async () => ({
          ok: true as const,
          items: [item.revision],
        })),
        listStudentResultPageForTenant,
      },
    });

    await expect(
      service.listStudentResultPage({
        trustedContext: context,
        requestedTenantId: tenantId,
        cursor,
      }),
    ).resolves.toEqual({ outcome: "INVALID_CURSOR" });
    expect(listStudentResultPageForTenant).not.toHaveBeenCalled();
  });

  it("validates trusted Tenant and filters before parsing or reading a cursor", async () => {
    const listStudentResultPageForTenant = vi.fn();
    const service = new ListResultsService({
      results: {
        listPublishedResultsForTenant: vi.fn(async () => [item]),
        listResultRevisionsForTenant: vi.fn(async () => ({
          ok: true as const,
          items: [item.revision],
        })),
        listStudentResultPageForTenant,
      },
    });

    await expect(
      service.listStudentResultPage({
        trustedContext: context,
        requestedTenantId: "00000000-0000-4000-8000-000000000099",
        cursor: "malformed",
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
    await expect(
      service.listStudentResultPage({
        trustedContext: context,
        requestedTenantId: tenantId,
        filters: { teamName: ["Home"] },
        cursor: "malformed",
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
    expect(listStudentResultPageForTenant).not.toHaveBeenCalled();
  });

  it("maps stale repository boundaries to the generic recovery outcome", async () => {
    const listStudentResultPageForTenant = vi.fn(async () => ({
      ok: false as const,
      error: "INVALID_CURSOR" as const,
    }));
    const service = new ListResultsService({
      results: {
        listPublishedResultsForTenant: vi.fn(async () => [item]),
        listResultRevisionsForTenant: vi.fn(async () => ({
          ok: true as const,
          items: [item.revision],
        })),
        listStudentResultPageForTenant,
      },
    });

    await expect(
      service.listStudentResultPage({
        trustedContext: context,
        requestedTenantId: tenantId,
        cursor: `${item.result.id}.${item.result.version}`,
      }),
    ).resolves.toEqual({ outcome: "INVALID_CURSOR" });
  });

  it("maps an unpublished or missing history to NOT_FOUND", async () => {
    const service = new ListResultsService({
      results: {
        listPublishedResultsForTenant: vi.fn(async () => []),
        listResultRevisionsForTenant: vi.fn(async () => ({ ok: false as const, error: "NOT_FOUND" as const })),
      },
    });
    await expect(
      service.listCorrectionHistory({
        trustedContext: context,
        requestedTenantId: tenantId,
        resultId: item.result.id,
        limit: 50,
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "NOT_FOUND" });
  });

  it("pages first, middle, terminal and empty boundaries without shifting after a newer revision is appended", async () => {
    const revisions: ResultRevision[] = Array.from(
      { length: 101 },
      (_, index) => ({
        ...item.revision,
        revisionNumber: index + 1,
        homeScore: index + 1,
        awayScore: index + 2,
        correctionReason:
          index === 0 ? null : `Synthetic correction ${index + 1}`,
      }),
    );
    const boundaries: unknown[] = [];
    const listResultRevisionPageForTenant = vi.fn(
      async (
        _requestedTenantId: string,
        _resultId: string,
        before?: unknown,
        limit?: unknown,
      ) => {
        boundaries.push(before);
        const parsedBefore = typeof before === "number" ? before : Infinity;
        const pageSize = typeof limit === "number" ? limit : 50;
        const fetched = revisions
          .filter((revision) => revision.revisionNumber < parsedBefore)
          .slice()
          .sort((left, right) => right.revisionNumber - left.revisionNumber)
          .slice(0, pageSize + 1);
        return {
          ok: true as const,
          items: fetched.slice(0, pageSize).reverse(),
          hasEarlier: fetched.length > pageSize,
        };
      },
    );
    const service = new ListResultsService({
      results: {
        listPublishedResultsForTenant: vi.fn(async () => [item]),
        listResultRevisionsForTenant: vi.fn(async () => ({
          ok: true as const,
          items: [item.revision],
        })),
        listResultRevisionPageForTenant,
      },
    });

    const first = await service.listCorrectionHistoryPage({
      trustedContext: context,
      requestedTenantId: tenantId,
      resultId: item.result.id,
    });
    expect(first).toMatchObject({ outcome: "HISTORY_PAGE", hasEarlier: true, hasLatest: false });
    if (first.outcome !== "HISTORY_PAGE") throw new Error("Expected first history page");
    expect(first.items.map((revision) => revision.revisionNumber)).toEqual(
      Array.from({ length: 50 }, (_, index) => index + 52),
    );

    revisions.push({
      ...item.revision,
      revisionNumber: 102,
      homeScore: 102,
      awayScore: 103,
      correctionReason: "Appended after page one",
    });
    const middle = await service.listCorrectionHistoryPage({
      trustedContext: context,
      requestedTenantId: tenantId,
      resultId: item.result.id,
      before: String(first.items[0]?.revisionNumber),
    });
    expect(middle).toMatchObject({ outcome: "HISTORY_PAGE", hasEarlier: true, hasLatest: true });
    if (middle.outcome !== "HISTORY_PAGE") throw new Error("Expected middle history page");
    expect(middle.items.map((revision) => revision.revisionNumber)).toEqual(
      Array.from({ length: 50 }, (_, index) => index + 2),
    );
    expect(middle.items.some((revision) => revision.revisionNumber === 102)).toBe(false);

    const terminal = await service.listCorrectionHistoryPage({
      trustedContext: context,
      requestedTenantId: tenantId,
      resultId: item.result.id,
      before: "2",
    });
    expect(terminal).toMatchObject({ outcome: "HISTORY_PAGE", hasEarlier: false, hasLatest: true });
    if (terminal.outcome !== "HISTORY_PAGE") throw new Error("Expected terminal history page");
    expect(terminal.items.map((revision) => revision.revisionNumber)).toEqual([1]);

    const empty = await service.listCorrectionHistoryPage({
      trustedContext: context,
      requestedTenantId: tenantId,
      resultId: item.result.id,
      before: "1",
    });
    expect(empty).toMatchObject({ outcome: "HISTORY_PAGE", items: [], hasEarlier: false, hasLatest: true });
    expect(boundaries).toEqual([undefined, 52, 2, 1]);

    const visited = [
      ...first.items,
      ...middle.items,
      ...terminal.items,
    ].map((revision) => revision.revisionNumber);
    expect(new Set(visited).size).toBe(101);
    expect(visited.slice().sort((left, right) => left - right)).toEqual(
      Array.from({ length: 101 }, (_, index) => index + 1),
    );
  });

  it.each(["", "0", "01", "+1", "2147483648", ["2", "1"]])(
    "rejects malformed or repeated before boundary %p before the repository read",
    async (before) => {
      const listResultRevisionPageForTenant = vi.fn();
      const service = new ListResultsService({
        results: {
          listPublishedResultsForTenant: vi.fn(async () => [item]),
          listResultRevisionsForTenant: vi.fn(async () => ({
            ok: true as const,
            items: [item.revision],
          })),
          listResultRevisionPageForTenant,
        },
      });

      await expect(
        service.listCorrectionHistoryPage({
          trustedContext: context,
          requestedTenantId: tenantId,
          resultId: item.result.id,
          before,
        }),
      ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
      expect(listResultRevisionPageForTenant).not.toHaveBeenCalled();
    },
  );

  it("keeps tenant and membership checks ahead of paginated history reads", async () => {
    const listResultRevisionPageForTenant = vi.fn();
    const service = new ListResultsService({
      results: {
        listPublishedResultsForTenant: vi.fn(async () => [item]),
        listResultRevisionsForTenant: vi.fn(async () => ({
          ok: true as const,
          items: [item.revision],
        })),
        listResultRevisionPageForTenant,
      },
    });

    await expect(
      service.listCorrectionHistoryPage({
        trustedContext: context,
        requestedTenantId: "00000000-0000-4000-8000-000000000099",
        resultId: item.result.id,
        before: "1",
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
    await expect(
      service.listCorrectionHistoryPage({
        trustedContext: { ...context, membershipStatus: "suspended" },
        requestedTenantId: tenantId,
        resultId: item.result.id,
        before: "1",
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "MEMBERSHIP_NOT_ELIGIBLE" });
    expect(listResultRevisionPageForTenant).not.toHaveBeenCalled();
  });
});

it("uses the exact published team identity, rejects malformed hints and mismatched rows",async()=>{
  const homeTeamId="00000000-0000-4000-8000-000000000021",awayTeamId="00000000-0000-4000-8000-000000000022";
  const exact={...item,homeTeamId,awayTeamId};
  const page=vi.fn(async()=>({ok:true as const,items:[exact]}));
  const service=new ListResultsService({results:{listPublishedResultsForTenant:vi.fn(async()=>[exact]),
    listResultRevisionsForTenant:vi.fn(async()=>({ok:true as const,items:[item.revision]})),listStudentResultPageForTenant:page}});
  const input={trustedContext:context,requestedTenantId:tenantId,filters:{teamId:awayTeamId}};
  await expect(service.listStudentResultPage(input)).resolves.toMatchObject({outcome:"READY",items:[{homeTeamId,awayTeamId}]});
  expect(page).toHaveBeenCalledWith(tenantId,expect.objectContaining({teamId:awayTeamId,limit:50}),undefined);
  for(const teamId of [[awayTeamId], "bad", null])await expect(service.listStudentResultPage({...input,filters:{teamId}})).resolves.toEqual({outcome:"DENIED",code:"INVALID_INPUT"});
  expect(page).toHaveBeenCalledTimes(1);
  const wrong="00000000-0000-4000-8000-000000000023";
  await expect(service.listStudentResultPage({...input,filters:{teamId:wrong}})).resolves.toEqual({outcome:"DENIED",code:"PERSISTENCE_FAILED"});
});
