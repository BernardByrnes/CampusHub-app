import { drizzle } from "drizzle-orm/node-postgres";
import { describe, expect, it, vi } from "vitest";

import * as schema from "@/server/db/schema";
import type { FixtureRow } from "@/server/db/schema";

vi.mock("@/server/db/client", () => ({ db: {} }));

import {
  DrizzleFixtureRepository,
  type StudentFixtureBoundary,
} from "./fixture-repository";

const tenantId = "00000000-0000-4000-8000-000000000001";
const createdAt = new Date("2026-11-01T12:00:00.000Z");
const startsAt = new Date("2026-11-10T12:00:00.000Z");

type CompiledQuery = Readonly<{ sql: string; params: unknown[] }>;
type CompiledThenable = PromiseLike<unknown[]> & { toSQL(): CompiledQuery };
type QueryBuilder = {
  from(table: never): QueryBuilder;
  innerJoin(table: never, condition: never): QueryBuilder;
  where(condition: never): QueryBuilder;
  orderBy(...expressions: never[]): QueryBuilder;
  limit(limit: number): CompiledThenable;
};

function fixtureId(value: number): string {
  return `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
}

function joinedFixture(
  id: string,
  overrides: Partial<FixtureRow> = {},
) {
  const fixture: FixtureRow = {
    id,
    tenantId,
    competitionId: fixtureId(2),
    homeTeamId: fixtureId(3),
    awayTeamId: fixtureId(4),
    campusId: fixtureId(5),
    startsAt,
    venue: "Main pitch",
    state: "scheduled",
    reason: null,
    version: 1,
    createdAt,
    updatedAt: createdAt,
    ...overrides,
  };
  return {
    fixture,
    sportName: "Football",
    competitionName: "Campus League",
    homeTeamName: "Campus United",
    awayTeamName: "Rivals",
    campusLabel: "Main Campus",
  };
}

function repositoryFor(queryRows: readonly (readonly unknown[])[]) {
  const compileDatabase = drizzle.mock({ schema });
  const queries: Array<{ query: CompiledQuery; limit: number }> = [];
  const transactionConfigs: unknown[] = [];
  let queryIndex = 0;

  const wrap = (builder: QueryBuilder): QueryBuilder => ({
    from: (table) => wrap(builder.from(table)),
    innerJoin: (table, condition) => wrap(builder.innerJoin(table, condition)),
    where: (condition) => wrap(builder.where(condition)),
    orderBy: (...expressions) => wrap(builder.orderBy(...expressions)),
    limit: (limit) => {
      const limited = builder.limit(limit);
      const query = limited.toSQL();
      queries.push({ query, limit });
      const rows = queryRows[queryIndex] ?? [];
      queryIndex += 1;
      return Object.assign(Promise.resolve([...rows]), {
        toSQL: () => query,
      });
    },
  });

  const transaction = {
    execute: async () => ({}),
    select: (selection?: unknown) => {
      const builder = selection === undefined
        ? compileDatabase.select()
        : compileDatabase.select(selection as never);
      return wrap(builder as unknown as QueryBuilder);
    },
  };
  const database = {
    transaction: async (
      callback: (transaction: never) => Promise<unknown>,
      config: unknown,
    ) => {
      transactionConfigs.push(config);
      return callback(transaction as never);
    },
  };
  return {
    repository: new DrizzleFixtureRepository(database as never),
    queries,
    transactionConfigs,
  };
}

describe("DrizzleFixtureRepository Student fixture pages", () => {
  it.each([
    { count: 50, expected: 50, hasNext: false },
    { count: 51, expected: 50, hasNext: true },
  ])("keeps the page at 50 rows with one lookahead for $count candidates", async ({
    count,
    expected,
    hasNext,
  }) => {
    const rows = Array.from({ length: count }, (_, index) =>
      joinedFixture(fixtureId(index + 1)),
    );
    const setup = repositoryFor([rows]);

    const page = await setup.repository.listStudentFixturePageForTenant(
      tenantId,
      {},
    );

    expect(page).toMatchObject({ ok: true });
    if (!page.ok) return;
    expect(page.items).toHaveLength(expected);
    expect(page.items.at(-1)?.fixture.id).toBe(fixtureId(50));
    expect(page.nextBoundary).toEqual(
      hasNext ? { fixtureId: fixtureId(50), version: 1 } : undefined,
    );
    expect(setup.queries).toHaveLength(1);
    expect(setup.queries[0]?.limit).toBe(51);
    expect(setup.queries[0]?.query.sql).toContain('order by "fixtures"."starts_at" asc, "fixtures"."id" asc');
    expect(setup.transactionConfigs).toEqual([
      { isolationLevel: "repeatable read", accessMode: "read only" },
    ]);
  });

  it("compiles filtered continuation with an exact SQL tuple boundary and terminal page", async () => {
    const boundary: StudentFixtureBoundary = {
      fixtureId: fixtureId(50),
      version: 2,
    };
    const filters = {
      sportName: "Football",
      competitionName: "Campus League",
      teamName: "North Campus",
      state: "scheduled" as const,
      limit: 50,
      order: "upcoming" as const,
    };
    const setup = repositoryFor([
      [joinedFixture(boundary.fixtureId, { version: boundary.version })],
      [joinedFixture(fixtureId(51)), joinedFixture(fixtureId(52))],
    ]);

    const page = await setup.repository.listStudentFixturePageForTenant(
      tenantId,
      filters,
      boundary,
    );

    expect(page).toMatchObject({ ok: true });
    if (!page.ok) return;
    expect(page.items.map((item) => item.fixture.id)).toEqual([
      fixtureId(51),
      fixtureId(52),
    ]);
    expect(page.nextBoundary).toBeUndefined();
    expect(setup.queries.map((query) => query.limit)).toEqual([1, 51]);
    for (const { query } of setup.queries) {
      expect(query.sql).toContain('"fixtures"."tenant_id" = $1');
      expect(query.sql).toContain('"sports"."name"');
      expect(query.sql).toContain('"competitions"."name"');
      expect(query.sql).toContain('"fixture_home_team"."name"');
      expect(query.sql).toContain('"fixture_away_team"."name"');
      expect(query.sql).toContain('"fixtures"."state"');
    }
    const continuationSql = setup.queries[1]?.query;
    expect(continuationSql?.sql).toContain(
      '("fixtures"."starts_at", "fixtures"."id") > (',
    );
    expect(continuationSql?.sql).toMatch(
      /select "fixtures"\."starts_at", "fixtures"\."id"\s+from "fixtures"/,
    );
    expect(continuationSql?.sql).toContain('"fixtures"."version" =');
    expect(continuationSql?.params).toContain(boundary.fixtureId);
    expect(continuationSql?.params).toContain(boundary.version);
    expect(continuationSql?.params).not.toContain(startsAt.toISOString());
    expect(continuationSql?.sql).toContain('order by "fixtures"."starts_at" asc, "fixtures"."id" asc');
  });

  it.each(["stale", "foreign", "out-of-filter"])(
    "rejects a %s cursor through the tenant and filtered boundary query",
    async () => {
      const boundary: StudentFixtureBoundary = {
        fixtureId: fixtureId(99),
        version: 3,
      };
      const setup = repositoryFor([[]]);
      const page = await setup.repository.listStudentFixturePageForTenant(
        tenantId,
        { sportName: "Football", state: "scheduled" },
        boundary,
      );

      expect(page).toEqual({ ok: false, error: "INVALID_CURSOR" });
      expect(setup.queries).toHaveLength(1);
      expect(setup.queries[0]?.limit).toBe(1);
      expect(setup.queries[0]?.query.params).toContain(tenantId);
      expect(setup.queries[0]?.query.params).toContain(boundary.fixtureId);
      expect(setup.queries[0]?.query.params).toContain(boundary.version);
    },
  );

  it("fails closed when an unmappable candidate would make the lookahead unreliable", async () => {
    const invalid = joinedFixture(fixtureId(1), { version: 0 });
    const setup = repositoryFor([[invalid]]);

    await expect(
      setup.repository.listStudentFixturePageForTenant(tenantId, {}),
    ).resolves.toEqual({ ok: false, error: "PERSISTENCE_FAILED" });
  });
});
