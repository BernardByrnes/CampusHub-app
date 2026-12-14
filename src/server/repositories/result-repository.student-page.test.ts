import { drizzle } from "drizzle-orm/node-postgres";
import { describe, expect, it, vi } from "vitest";

import * as schema from "@/server/db/schema";
import type { ResultRevisionRow, ResultRow } from "@/server/db/schema";

vi.mock("@/server/db/client", () => ({ db: {} }));

import { DrizzleResultRepository } from "./result-repository";

const tenantId = "00000000-0000-4000-8000-000000000001";
const actorId = "00000000-0000-4000-8000-000000000002";
const fixtureId = "00000000-0000-4000-8000-000000000003";
const createdAt = new Date("2026-11-01T12:00:00.000Z");
const updatedAt = new Date("2026-11-24T10:15:30.123Z");

type CompiledQuery = Readonly<{ sql: string; params: unknown[] }>;
type CompiledThenable = PromiseLike<unknown[]> & { toSQL(): CompiledQuery };
type QueryBuilder = {
  from(table: never): QueryBuilder;
  innerJoin(table: never, condition: never): QueryBuilder;
  leftJoin(table: never, condition: never): QueryBuilder;
  where(condition: never): QueryBuilder;
  orderBy(...expressions: never[]): QueryBuilder;
  limit(limit: number): CompiledThenable;
};

function id(value: number): string {
  return `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
}

function joinedResult(
  value: number,
  overrides: Partial<ResultRow> = {},
  revision?: ResultRevisionRow | null,
) {
  const result: ResultRow = {
    id: id(value),
    tenantId,
    fixtureId,
    lifecycle: "published",
    draftHomeScore: null,
    draftAwayScore: null,
    currentRevisionNumber: 2,
    version: 5,
    createdAt,
    updatedAt,
    ...overrides,
  };
  const currentRevision: ResultRevisionRow = {
    id: id(10_000 + value),
    tenantId,
    resultId: result.id,
    revisionNumber: 2,
    homeScore: 2,
    awayScore: 1,
    actorMembershipId: actorId,
    correctionReason: "Corrected score",
    createdAt,
  };
  return {
    result,
    revision: revision === undefined ? currentRevision : revision,
    sportName: "Football",
    competitionName: "Campus League",
    homeTeamName: "Campus United",
    awayTeamName: "Rivals",
    campusLabel: "Main Campus",
    startsAt: createdAt,
    venue: "Main pitch",
  };
}

function repositoryFor(
  queryRows: readonly (readonly unknown[])[],
  resolveQueryRows?: (
    query: CompiledQuery,
    limit: number,
    queryIndex: number,
  ) => readonly unknown[],
) {
  const compiler = drizzle.mock({ schema });
  const queries: Array<{ query: CompiledQuery; limit: number }> = [];
  const transactionConfigs: unknown[] = [];
  let queryIndex = 0;

  const select = (selection?: unknown) => {
    const builder = selection === undefined
      ? compiler.select()
      : compiler.select(selection as never);
    const wrap = (current: QueryBuilder): QueryBuilder => ({
      from: (table) => wrap(current.from(table)),
      innerJoin: (table, condition) => wrap(current.innerJoin(table, condition)),
      leftJoin: (table, condition) => wrap(current.leftJoin(table, condition)),
      where: (condition) => wrap(current.where(condition)),
      orderBy: (...expressions) => wrap(current.orderBy(...expressions)),
      limit: (limit) => {
        const limited = current.limit(limit);
        const query = limited.toSQL();
        queries.push({ query, limit });
        const rows = resolveQueryRows?.(query, limit, queryIndex) ??
          queryRows[queryIndex] ?? [];
        queryIndex += 1;
        return Object.assign(Promise.resolve([...rows]), {
          toSQL: () => query,
        });
      },
    });
    return wrap(builder as unknown as QueryBuilder);
  };

  const transaction = { select };
  const database = {
    select,
    transaction: async (
      callback: (transaction: never) => Promise<unknown>,
      config: unknown,
    ) => {
      transactionConfigs.push(config);
      return callback(transaction as never);
    },
  };
  return {
    repository: new DrizzleResultRepository(database as never),
    queries,
    transactionConfigs,
  };
}

function boundParameter(
  query: CompiledQuery,
  column: string,
  occurrence = 0,
): unknown {
  const marker = `${column} = $`;
  let searchFrom = 0;
  let markerIndex = -1;
  for (let index = 0; index <= occurrence; index += 1) {
    markerIndex = query.sql.indexOf(marker, searchFrom);
    if (markerIndex === -1) return undefined;
    searchFrom = markerIndex + marker.length;
  }
  const parameterIndex = Number(query.sql.slice(searchFrom).match(/^\d+/)?.[0]);
  return Number.isInteger(parameterIndex)
    ? query.params[parameterIndex - 1]
    : undefined;
}

function candidateMatchesBoundaryBindings(
  query: CompiledQuery,
  candidate: ReturnType<typeof joinedResult>,
): boolean {
  const tenantBinding = boundParameter(query, '"results"."tenant_id"');
  const lifecycleBinding = boundParameter(query, '"results"."lifecycle"');
  const resultIdBinding = boundParameter(query, '"results"."id"');
  const versionBinding = boundParameter(query, '"results"."version"');
  const sportBinding = boundParameter(query, '"sports"."name"');
  const competitionBinding = boundParameter(query, '"competitions"."name"');
  const homeTeamBinding = boundParameter(query, '"result_home_team"."name"');
  const awayTeamBinding = boundParameter(query, '"result_away_team"."name"');

  return (
    candidate.result.tenantId === tenantBinding &&
    candidate.result.lifecycle === lifecycleBinding &&
    candidate.result.id === resultIdBinding &&
    candidate.result.version === versionBinding &&
    candidate.sportName === sportBinding &&
    candidate.competitionName === competitionBinding &&
    (candidate.homeTeamName === homeTeamBinding ||
      candidate.awayTeamName === awayTeamBinding)
  );
}

const filteredOptions = {
  sportName: "Football",
  competitionName: "Campus League",
  teamName: "Campus United",
  limit: 50,
};

describe("DrizzleResultRepository Student result pages", () => {
  it.each([
    { count: 50, expectedCursor: undefined },
    { count: 51, expectedCursor: { resultId: id(2), version: 5 } },
  ])("limits $count candidates to 50 and uses item 50 as the next boundary", async ({
    count,
    expectedCursor,
  }) => {
    const rows = Array.from({ length: count }, (_, index) =>
      joinedResult(count - index),
    );
    const setup = repositoryFor([rows]);

    const page = await setup.repository.listStudentResultPageForTenant(
      tenantId,
      {},
    );

    expect(page).toMatchObject({ ok: true });
    if (!page.ok) return;
    expect(page.items).toHaveLength(Math.min(count, 50));
    expect(page.items[0]?.result.id).toBe(id(count));
    expect(page.items.at(-1)?.result.id).toBe(id(Math.max(count - 49, 1)));
    expect(page.nextBoundary).toEqual(expectedCursor);
    expect(setup.queries).toHaveLength(1);
    expect(setup.queries[0]?.limit).toBe(51);
    expect(setup.queries[0]?.query.sql).toContain(
      'order by "results"."updated_at" desc, "results"."id" desc',
    );
    expect(setup.transactionConfigs).toEqual([
      { isolationLevel: "repeatable read", accessMode: "read only" },
    ]);
  });

  it("compiles exact timestamp and ID tuple continuation with Tenant, filters and current revision scope", async () => {
    const boundary = { resultId: id(50), version: 9 };
    const setup = repositoryFor([
      [joinedResult(50, { version: boundary.version })],
      [joinedResult(49), joinedResult(48)],
    ]);

    const page = await setup.repository.listStudentResultPageForTenant(
      tenantId,
      filteredOptions,
      boundary,
    );

    expect(page).toMatchObject({
      ok: true,
      items: [{ result: { id: id(49) } }, { result: { id: id(48) } }],
    });
    expect(setup.queries.map(({ limit }) => limit)).toEqual([1, 51]);
    expect(setup.transactionConfigs).toEqual([
      { isolationLevel: "repeatable read", accessMode: "read only" },
    ]);

    const [boundaryQuery, pageQuery] = setup.queries.map(({ query }) => query);
    for (const query of [boundaryQuery!, pageQuery!]) {
      expect(query.sql).toContain('"results"."tenant_id" = $1');
      expect(query.sql).toContain('"results"."lifecycle" =');
      expect(query.sql).toContain('"sports"."name" =');
      expect(query.sql).toContain('"competitions"."name" =');
      expect(query.sql).toContain('"result_home_team"."name" =');
      expect(query.sql).toContain('"result_away_team"."name" =');
      expect(query.sql).toContain(
        '"result_revisions"."tenant_id" = "results"."tenant_id"',
      );
      expect(query.sql).toContain(
        '"result_revisions"."result_id" = "results"."id"',
      );
      expect(query.sql).toContain(
        '"result_revisions"."revision_number" = "results"."current_revision_number"',
      );
      expect(query.params).toContain(tenantId);
      expect(query.params).toContain("published");
      expect(query.params).toContain("Football");
      expect(query.params).toContain("Campus League");
      expect(query.params).toContain("Campus United");
      expect(query.params).toContain(boundary.resultId);
      expect(query.params).toContain(boundary.version);
    }

    expect(boundaryQuery?.sql).toContain('"results"."id" =');
    expect(boundaryQuery?.sql).toContain('"results"."version" =');
    expect(pageQuery?.sql).toContain(
      '("results"."updated_at", "results"."id") < (',
    );
    expect(pageQuery?.sql).toMatch(
      /select "results"\."updated_at", "results"\."id"\s+from "results"/,
    );
    expect(pageQuery?.sql).toContain('"results"."version" =');
    expect(pageQuery?.sql).toContain(
      'order by "results"."updated_at" desc, "results"."id" desc',
    );
    expect(pageQuery?.params).not.toContain(updatedAt.toISOString());
  });

  it("accepts an eligible published boundary and returns an empty terminal page when there are no successors", async () => {
    const boundary = { resultId: id(99), version: 7 };
    const candidate = joinedResult(99, { version: boundary.version });
    const setup = repositoryFor([], (query, limit) =>
      limit === 1 && candidateMatchesBoundaryBindings(query, candidate)
        ? [candidate]
        : [],
    );

    await expect(
      setup.repository.listStudentResultPageForTenant(
        tenantId,
        filteredOptions,
        boundary,
      ),
    ).resolves.toEqual({ ok: true, items: [], nextBoundary: undefined });
    expect(setup.queries.map(({ limit }) => limit)).toEqual([1, 51]);
    expect(setup.queries[0]?.query.params).toEqual(
      expect.arrayContaining([
        tenantId,
        "published",
        "Football",
        "Campus League",
        "Campus United",
        boundary.resultId,
        boundary.version,
      ]),
    );
  });

  it.each([
    {
      name: "stale version",
      candidate: () => joinedResult(99, { version: 8 }),
    },
    {
      name: "foreign Tenant",
      candidate: () => {
        const row = joinedResult(99, { version: 7 });
        row.result.tenantId = "00000000-0000-4000-8000-000000000099";
        if (row.revision !== null) {
          row.revision.tenantId = "00000000-0000-4000-8000-000000000099";
        }
        return row;
      },
    },
    {
      name: "draft lifecycle",
      candidate: () => joinedResult(
        99,
        {
          lifecycle: "draft",
          draftHomeScore: 2,
          draftAwayScore: 1,
          currentRevisionNumber: null,
          version: 7,
        },
        null,
      ),
    },
    {
      name: "out-of-filter team",
      candidate: () => {
        const row = joinedResult(99, { version: 7 });
        row.homeTeamName = "Outside Campus";
        row.awayTeamName = "Other Campus";
        return row;
      },
    },
  ])(
    "rejects a $name candidate by its compiled boundary scope without reading a page",
    async ({ candidate: createCandidate }) => {
      const boundary = { resultId: id(99), version: 7 };
      const candidate = createCandidate();
      const setup = repositoryFor([], (query, limit) =>
        limit === 1 && candidateMatchesBoundaryBindings(query, candidate)
          ? [candidate]
          : [],
      );

      await expect(
        setup.repository.listStudentResultPageForTenant(
          tenantId,
          filteredOptions,
          boundary,
        ),
      ).resolves.toEqual({ ok: false, error: "INVALID_CURSOR" });
      expect(setup.queries).toHaveLength(1);
      expect(setup.queries[0]?.limit).toBe(1);
      expect(setup.queries[0]?.query.sql).toContain(
        '"results"."tenant_id" = $1',
      );
      expect(setup.queries[0]?.query.params).toEqual(
        expect.arrayContaining([
          tenantId,
          "published",
          "Football",
          "Campus League",
          "Campus United",
          boundary.resultId,
          boundary.version,
        ]),
      );
    },
  );

  it("rejects a matching Result without its current joined revision as an invalid cursor", async () => {
    const boundary = { resultId: id(40), version: 5 };
    const noRevision = joinedResult(
      40,
      { version: boundary.version },
      null,
    );
    const setup = repositoryFor([[noRevision]]);

    await expect(
      setup.repository.listStudentResultPageForTenant(
        tenantId,
        filteredOptions,
        boundary,
      ),
    ).resolves.toEqual({ ok: false, error: "INVALID_CURSOR" });
    expect(setup.queries).toHaveLength(1);
  });

  it("preserves the legacy managed draft list path through the shared joined query mapper", async () => {
    const draft = joinedResult(
      1,
      {
        lifecycle: "draft",
        draftHomeScore: 2,
        draftAwayScore: 1,
        currentRevisionNumber: null,
      },
      null,
    );
    const setup = repositoryFor([[draft]]);

    await expect(
      setup.repository.listManagedResultsForTenant(tenantId),
    ).resolves.toMatchObject([
      { result: { lifecycle: "draft" }, revision: null },
    ]);
    expect(setup.queries[0]?.query.sql).not.toContain(
      '"results"."lifecycle" =',
    );
    expect(setup.queries[0]?.query.sql).toContain(
      'left join "result_revisions"',
    );
    expect(setup.queries[0]?.query.sql).toContain(
      'order by "results"."updated_at" desc, "results"."id" desc',
    );
    expect(setup.queries[0]?.limit).toBe(50);
  });

  it("fails closed on a persistence error without exposing candidate rows", async () => {
    const throwingDatabase = {
      transaction: async () => {
        throw new Error("synthetic persistence failure");
      },
    };
    const repository = new DrizzleResultRepository(throwingDatabase as never);

    await expect(
      repository.listStudentResultPageForTenant(tenantId, {}),
    ).resolves.toEqual({ ok: false, error: "PERSISTENCE_FAILED" });
  });
});
