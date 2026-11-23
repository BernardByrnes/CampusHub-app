import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

vi.mock("@/server/db/client", () => ({ db: {} }));

import type { ResultRevisionRow } from "@/server/db/schema";
import { resultRevisions, results } from "@/server/db/schema";

import { DrizzleResultRepository } from "./result-repository";

const tenantId = "00000000-0000-4000-8000-000000000001";
const resultId = "00000000-0000-4000-8000-000000000002";
const memberId = "00000000-0000-4000-8000-000000000003";
const createdAt = new Date("2026-11-01T12:00:00.000Z");

function revisionRow(revisionNumber: number): ResultRevisionRow {
  return {
    id: `00000000-0000-4000-8000-${String(revisionNumber).padStart(12, "0")}`,
    tenantId,
    resultId,
    revisionNumber,
    homeScore: revisionNumber,
    awayScore: revisionNumber + 1,
    actorMembershipId: memberId,
    correctionReason:
      revisionNumber === 1 ? null : `Correction ${revisionNumber}`,
    createdAt,
  };
}

function repositoryFor(
  revisionRows: readonly ResultRevisionRow[],
  resultLifecycle: string | null = "published",
) {
  const whereCalls: Array<{ table: unknown; expression: unknown }> = [];
  const orderByCalls: unknown[][] = [];
  const limitCalls: number[] = [];
  const database = {
    select: () => ({
      from: (table: unknown) => ({
        where: (expression: unknown) => {
          whereCalls.push({ table, expression });
          const query = {
            orderBy: (...expressions: unknown[]) => {
              orderByCalls.push(expressions);
              return query;
            },
            limit: async (limit: number) => {
              limitCalls.push(limit);
              return table === results
                ? resultLifecycle === null
                  ? []
                  : [{ lifecycle: resultLifecycle }]
                : revisionRows;
            },
          };
          return query;
        },
      }),
    }),
  };

  return {
    repository: new DrizzleResultRepository(database as never),
    whereCalls,
    orderByCalls,
    limitCalls,
  };
}

function compile(expression: unknown): { sql: string; params: unknown[] } {
  return new PgDialect().sqlToQuery(expression as never);
}

describe("DrizzleResultRepository correction history pages", () => {
  it.each([
    { rowCount: 50, hasEarlier: false },
    { rowCount: 51, hasEarlier: true },
  ])("uses a bounded one-row lookahead for $rowCount revisions", async ({
    rowCount,
    hasEarlier,
  }) => {
    const rows = Array.from({ length: rowCount }, (_, index) =>
      revisionRow(rowCount - index),
    );
    const setup = repositoryFor(rows);

    const page = await setup.repository.listResultRevisionPageForTenant(
      tenantId,
      resultId,
    );

    expect(page).toMatchObject({ ok: true, hasEarlier });
    if (page.ok) {
      expect(page.items).toHaveLength(Math.min(rowCount, 50));
      expect(page.items[0]?.revisionNumber).toBe(
        rowCount === 51 ? 2 : 1,
      );
      expect(page.items.at(-1)?.revisionNumber).toBe(rowCount);
    }
    expect(setup.limitCalls).toEqual([1, 51]);
    expect(setup.whereCalls[1]?.table).toBe(resultRevisions);
  });

  it("compiles tenant, result and strict before predicates with descending bounded order", async () => {
    const setup = repositoryFor(
      Array.from({ length: 51 }, (_, index) => revisionRow(99 - index)),
    );

    const page = await setup.repository.listResultRevisionPageForTenant(
      tenantId,
      resultId,
      "100",
    );

    expect(page).toMatchObject({ ok: true, hasEarlier: true });
    const publishedResultSql = compile(setup.whereCalls[0]?.expression);
    expect(publishedResultSql.sql).toContain('"results"."tenant_id" = $1');
    expect(publishedResultSql.sql).toContain('"results"."id" = $2');
    expect(publishedResultSql.params).toEqual([tenantId, resultId]);

    const revisionSql = compile(setup.whereCalls[1]?.expression);
    expect(revisionSql.sql).toContain(
      '"result_revisions"."tenant_id" = $1',
    );
    expect(revisionSql.sql).toContain(
      '"result_revisions"."result_id" = $2',
    );
    expect(revisionSql.sql).toContain(
      '"result_revisions"."revision_number" < $3',
    );
    expect(revisionSql.params).toEqual([tenantId, resultId, 100]);
    expect(setup.orderByCalls).toHaveLength(1);
    expect(compile(setup.orderByCalls[0]?.[0]).sql).toContain(
      '"result_revisions"."revision_number" desc',
    );
    expect(setup.limitCalls).toEqual([1, 51]);
  });

  it("fails closed when any returned or lookahead row is invalid or out of order", async () => {
    const invalid = { ...revisionRow(2), revisionNumber: 0 };
    const setup = repositoryFor([revisionRow(3), revisionRow(2), invalid]);

    await expect(
      setup.repository.listResultRevisionPageForTenant(
        tenantId,
        resultId,
        undefined,
        2,
      ),
    ).resolves.toEqual({ ok: false, error: "PERSISTENCE_FAILED" });
  });

  it.each([null, "draft"])(
    "does not query revisions when the tenant-scoped Result is missing or unpublished: %p",
    async (lifecycle) => {
      const setup = repositoryFor([revisionRow(2)], lifecycle);

      await expect(
        setup.repository.listResultRevisionPageForTenant(
          tenantId,
          resultId,
          "3",
        ),
      ).resolves.toEqual({ ok: false, error: "NOT_FOUND" });
      expect(setup.whereCalls).toHaveLength(1);
      expect(setup.whereCalls[0]?.table).toBe(results);
      expect(setup.limitCalls).toEqual([1]);
    },
  );
});
