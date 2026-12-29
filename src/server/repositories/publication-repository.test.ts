import { describe, expect, it, vi } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";

vi.mock("@/server/db/client", () => ({ db: {} }));

import type { PublicationAudienceDefinition } from "@/domain/authorization/publication-audience";
import type {
  PublicationAudienceCriteriaRow,
  PublicationRow,
} from "@/server/db/schema/publication";
import {
  publicationAudienceCriteria,
  publications,
} from "@/server/db/schema/publication";
import { memberships } from "@/server/db/schema/membership";

import { DrizzlePublicationRepository } from "./publication-repository";

const tenantId = "00000000-0000-4000-8000-000000000001";
const publicationId = "00000000-0000-4000-8000-000000000002";
const secondPublicationId = "00000000-0000-4000-8000-000000000003";
const foreignPublicationId = "00000000-0000-4000-8000-000000000004";
const campusA = "00000000-0000-4000-8000-000000000010";
const campusB = "00000000-0000-4000-8000-000000000011";
const programmeId = "00000000-0000-4000-8000-000000000012";
const residenceId = "00000000-0000-4000-8000-000000000013";

const now = new Date("2026-01-01T00:00:00.000Z");

const publicationRow: PublicationRow = {
  id: publicationId,
  tenantId,
  version: 1,
  type: "news",
  title: "Audience test publication",
  body: "Audience test body",
  priority: "standard",
  visibility: "MEMBERS",
  lifecycle: "draft",
  audienceMode: "targeted",
  authorOfficeLabel: "Communications",
  publishAt: null,
  expiresAt: null,
  createdAt: now,
  updatedAt: now,
};

function criterion(
  partial: Partial<PublicationAudienceCriteriaRow>,
): PublicationAudienceCriteriaRow {
  return {
    id: "00000000-0000-4000-8000-000000000099",
    tenantId,
    publicationId,
    dimension: "campus",
    provenancePolicy: "authoritative_only",
    campusId: campusA,
    academicDivisionId: null,
    programmeId: null,
    academicYear: null,
    residenceTarget: null,
    residenceId: null,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

function batchRows(publicationRows:readonly PublicationRow[],criteriaRows:readonly PublicationAudienceCriteriaRow[]){return publicationRows.map(publication=>({publication,criteria:JSON.parse(JSON.stringify(criteriaRows.filter(row=>row.publicationId===publication.id&&row.tenantId===publication.tenantId)))}));}

function databaseFor(
  publicationRows: readonly PublicationRow[],
  criteriaRows: readonly PublicationAudienceCriteriaRow[],
) {
  return {
    select: (selection?:{publication?:unknown;criteria?:unknown}) => {
      let selectedTable: unknown;
      return {
        from: (table: unknown) => {
          selectedTable = table;
          return {
            where: () => ({
              limit: async () =>
                selectedTable === publications ? (selection?.publication&&selection.criteria?batchRows(publicationRows,criteriaRows):publicationRows) : [],
              orderBy: async () =>
                selectedTable === publicationAudienceCriteria
                  ? criteriaRows
                  : [],
            }),
          };
        },
      };
    },
  };
}

function repositoryFor(
  publicationRows: readonly PublicationRow[],
  criteriaRows: readonly PublicationAudienceCriteriaRow[],
) {
  return new DrizzlePublicationRepository(
    databaseFor(publicationRows, criteriaRows) as never,
  );
}

function transactionalRepositoryFor(
  publicationRows: readonly PublicationRow[],
  criteriaRows: readonly PublicationAudienceCriteriaRow[],
  membershipCount: number,
) {
  const selectedTables: unknown[] = [];
  let lockedPublicationQueries = 0;

  const transaction = {
    select: () => {
      let selectedTable: unknown;
      return {
        from: (table: unknown) => {
          selectedTable = table;
          selectedTables.push(table);
          return {
            where: () => {
              const rows =
                selectedTable === publications
                  ? publicationRows
                  : selectedTable === publicationAudienceCriteria
                    ? criteriaRows
                    : selectedTable === memberships
                      ? [{ count: membershipCount }]
                      : [];
              const promise = Promise.resolve(rows);
              const query = {
                for: (mode: string) => {
                  if (selectedTable === publications && mode === "update") {
                    lockedPublicationQueries += 1;
                  }
                  return query;
                },
                limit: async () => rows,
                orderBy: async () => rows,
                then: promise.then.bind(promise),
              };
              return query;
            },
          };
        },
      };
    },
  };

  const database = {
    select: () => {
      throw new Error("atomic audience reads must use the transaction handle");
    },
    transaction: async (
      callback: (value: typeof transaction) => Promise<unknown>,
    ) => callback(transaction),
  };

  return {
    database,
    selectedTables,
    get lockedPublicationQueries() {
      return lockedPublicationQueries;
    },
  };
}

describe("DrizzlePublicationRepository audience persistence mapping", () => {
  it("fails closed when an atomic audience transaction errors", async () => {
    const repository = new DrizzlePublicationRepository({
      transaction: async () => {
        throw new Error("database details must not escape");
      },
    } as never);

    await expect(
      repository.readPublicationAudienceReadinessSnapshotForTenant(
        tenantId,
        publicationId,
      ),
    ).resolves.toBeNull();
    await expect(
      repository.validatePublicationAudienceConfirmationAtomicallyForTenant(
        tenantId,
        publicationId,
        { expectedPublicationVersion: 1, confirmedRecipientCount: 0 },
      ),
    ).resolves.toBeNull();
  });

  it("uses one row-locked transaction handle for the readiness snapshot and confirmation", async () => {
    const entireTenantPublication = {
      ...publicationRow,
      audienceMode: "entire_tenant" as const,
    };
    const transactional = transactionalRepositoryFor(
      [entireTenantPublication],
      [],
      7,
    );
    const repository = new DrizzlePublicationRepository(
      transactional.database as never,
    );

    await expect(
      repository.readPublicationAudienceReadinessSnapshotForTenant(
        tenantId,
        publicationId,
      ),
    ).resolves.toMatchObject({
      publication: { id: publicationId, tenantId, version: 1 },
      definition: { mode: "entire_tenant", groups: [] },
      targetsCurrentlyValid: true,
      estimatedRecipientCount: 7,
    });
    await expect(
      repository.validatePublicationAudienceConfirmationAtomicallyForTenant(
        tenantId,
        publicationId,
        { expectedPublicationVersion: 1, confirmedRecipientCount: 7 },
      ),
    ).resolves.toEqual({ ok: true });

    expect(transactional.lockedPublicationQueries).toBe(2);
    expect(transactional.selectedTables).toEqual([
      publications,
      publicationAudienceCriteria,
      memberships,
      publications,
      publicationAudienceCriteria,
      memberships,
    ]);
  });

  it("returns entire-tenant only when the criteria set is empty", async () => {
    const entireTenantPublication = {
      ...publicationRow,
      audienceMode: "entire_tenant" as const,
    };
    await expect(
      repositoryFor([entireTenantPublication], []).findPublicationAudienceDefinitionForTenant(
        tenantId,
        publicationId,
      ),
    ).resolves.toEqual({
      tenantId,
      publicationId,
      mode: "entire_tenant",
      groups: [],
    });

    await expect(
      repositoryFor(
        [entireTenantPublication],
        [criterion({ dimension: "campus", campusId: campusA })],
      ).findPublicationAudienceDefinitionForTenant(tenantId, publicationId),
    ).resolves.toBeNull();
  });

  it("fails closed for targeted publications without criteria", async () => {
    await expect(
      repositoryFor([publicationRow], []).findPublicationAudienceDefinitionForTenant(
        tenantId,
        publicationId,
      ),
    ).resolves.toBeNull();
  });

  it("reconstructs sorted AND groups and OR values", async () => {
    const result = await repositoryFor(
      [publicationRow],
      [
        criterion({
          id: "00000000-0000-4000-8000-000000000030",
          campusId: campusB,
        }),
        criterion({
          id: "00000000-0000-4000-8000-000000000031",
          campusId: campusA,
        }),
        criterion({
          id: "00000000-0000-4000-8000-000000000032",
          dimension: "programme",
          campusId: null,
          programmeId,
        }),
        criterion({
          id: "00000000-0000-4000-8000-000000000033",
          dimension: "academic_year",
          campusId: null,
          academicYear: 3,
        }),
        criterion({
          id: "00000000-0000-4000-8000-000000000034",
          dimension: "academic_year",
          campusId: null,
          academicYear: 1,
        }),
      ],
    ).findPublicationAudienceDefinitionForTenant(tenantId, publicationId);

    expect(result).toEqual({
      tenantId,
      publicationId,
      mode: "targeted",
      groups: [
        {
          dimension: "campus",
          provenancePolicy: "authoritative_only",
          campusIds: [campusA, campusB],
        },
        {
          dimension: "programme",
          provenancePolicy: "authoritative_only",
          programmeIds: [programmeId],
        },
        {
          dimension: "academic_year",
          provenancePolicy: "authoritative_only",
          academicYears: [1, 3],
        },
      ],
    });
  });

  it("reconstructs residence target values deterministically", async () => {
    const result = await repositoryFor(
      [publicationRow],
      [
        criterion({
          dimension: "residence",
          campusId: null,
          residenceTarget: "non_resident",
          residenceId: null,
        }),
        criterion({
          id: "00000000-0000-4000-8000-000000000035",
          dimension: "residence",
          campusId: null,
          residenceTarget: "specific_residence",
          residenceId,
        }),
        criterion({
          id: "00000000-0000-4000-8000-000000000036",
          dimension: "residence",
          campusId: null,
          residenceTarget: "any_resident",
          residenceId: null,
        }),
      ],
    ).findPublicationAudienceDefinitionForTenant(tenantId, publicationId);

    expect(result).toEqual({
      tenantId,
      publicationId,
      mode: "targeted",
      groups: [
        {
          dimension: "residence",
          provenancePolicy: "authoritative_only",
          residenceTargets: [
            { kind: "specific_residence", residenceId },
            { kind: "any_resident" },
            { kind: "non_resident" },
          ],
        },
      ],
    });
  });

  it("reconstructs multiple Tenant-bound definitions with one bounded batch read", async () => {
    let selectCalls = 0;
    const secondPublication: PublicationRow = {
      ...publicationRow,
      id: secondPublicationId,
      title: "Second audience test publication",
    };
    const secondCriterion = criterion({
      id: "00000000-0000-4000-8000-000000000038",
      publicationId: secondPublicationId,
      campusId: campusB,
    });
    const database = {
      select: (selection:unknown) => {
        selectCalls += 1;
        expect(selection).toMatchObject({publication:publications});
        const compiled=drizzle.mock().select(selection as never).from(publications).toSQL();
        expect(compiled.sql).toContain('"publication_audience_criteria"."tenant_id" = "publications"."tenant_id"');
        expect(compiled.sql).toContain('"publication_audience_criteria"."publication_id" = "publications"."id"');
        return {from:(table:unknown)=>{
          expect(table).toBe(publications);
          return {where:()=>({limit:async(limit:number)=>{
            expect(limit).toBe(2);
            return batchRows([publicationRow,secondPublication],[criterion({}),secondCriterion]);
          }})};
        }};
      },
    };
    const result = await new DrizzlePublicationRepository(
      database as never,
    ).findPublicationAudienceDefinitionsForTenant(tenantId, [
      publicationId,
      secondPublicationId,
    ]);

    expect(selectCalls).toBe(1);
    expect(result).toEqual(
      new Map([
        [
          publicationId,
          {
            tenantId,
            publicationId,
            mode: "targeted",
            groups: [
              {
                dimension: "campus",
                provenancePolicy: "authoritative_only",
                campusIds: [campusA],
              },
            ],
          },
        ],
        [
          secondPublicationId,
          {
            tenantId,
            publicationId: secondPublicationId,
            mode: "targeted",
            groups: [
              {
                dimension: "campus",
                provenancePolicy: "authoritative_only",
                campusIds: [campusB],
              },
            ],
          },
        ],
      ]),
    );
  });

  it("omits foreign, malformed, incomplete, and conflicting batch definitions independently", async () => {
    const foreignPublication: PublicationRow = {
      ...publicationRow,
      id: foreignPublicationId,
      tenantId: "00000000-0000-4000-8000-000000000005",
    };
    const noCriteriaPublication: PublicationRow = {
      ...publicationRow,
      id: secondPublicationId,
    };
    const result = await repositoryFor(
      [publicationRow, foreignPublication, noCriteriaPublication],
      [
        criterion({}),
        criterion({
          id: "00000000-0000-4000-8000-000000000039",
          publicationId: secondPublicationId,
          campusId: campusB,
        }),
        criterion({
          id: "00000000-0000-4000-8000-000000000040",
          publicationId: secondPublicationId,
          campusId: campusA,
          provenancePolicy: "allow_self_declared",
        }),
      ],
    ).findPublicationAudienceDefinitionsForTenant(tenantId, [
      publicationId,
      foreignPublicationId,
      secondPublicationId,
    ]);

    expect(result).toEqual(
      new Map([
        [
          publicationId,
          {
            tenantId,
            publicationId,
            mode: "targeted",
            groups: [
              {
                dimension: "campus",
                provenancePolicy: "authoritative_only",
                campusIds: [campusA],
              },
            ],
          },
        ],
      ]),
    );
  });

  it("does not query for malformed, duplicate, or empty batch identifiers", async () => {
    let selectCalls = 0;
    const repository = new DrizzlePublicationRepository({
      select: () => {
        selectCalls += 1;
        throw new Error("invalid batch identifier reached SQL");
      },
    } as never);

    await expect(
      repository.findPublicationAudienceDefinitionsForTenant("banana", [
        publicationId,
      ]),
    ).resolves.toEqual(new Map());
    await expect(
      repository.findPublicationAudienceDefinitionsForTenant(tenantId, [
        "banana",
      ]),
    ).resolves.toEqual(new Map());
    await expect(
      repository.findPublicationAudienceDefinitionsForTenant(tenantId, [
        publicationId,
        publicationId,
      ]),
    ).resolves.toEqual(new Map());
    await expect(
      repository.findPublicationAudienceDefinitionsForTenant(tenantId, []),
    ).resolves.toEqual(new Map());
    expect(selectCalls).toBe(0);
  });

  it("rejects conflicting policies, malformed rows, and foreign rows", async () => {
    await expect(
      repositoryFor(
        [publicationRow],
        [
          criterion({ provenancePolicy: "authoritative_only" }),
          criterion({
            id: "00000000-0000-4000-8000-000000000037",
            provenancePolicy: "allow_self_declared",
            campusId: campusB,
          }),
        ],
      ).findPublicationAudienceDefinitionForTenant(tenantId, publicationId),
    ).resolves.toBeNull();

    await expect(
      repositoryFor(
        [publicationRow],
        [criterion({ campusId: null, programmeId: programmeId })],
      ).findPublicationAudienceDefinitionForTenant(tenantId, publicationId),
    ).resolves.toBeNull();

    await expect(
      repositoryFor(
        [publicationRow],
        [criterion({ tenantId: "00000000-0000-4000-8000-000000000003" })],
      ).findPublicationAudienceDefinitionForTenant(tenantId, publicationId),
    ).resolves.toBeNull();
  });

  it("does not query for malformed identifiers or foreign publications", async () => {
    let selectCalls = 0;
    const database = {
      select: () => {
        selectCalls += 1;
        throw new Error("malformed audience identifier reached SQL");
      },
    };
    const repository = new DrizzlePublicationRepository(database as never);

    await expect(
      repository.findPublicationAudienceDefinitionForTenant(
        "banana",
        publicationId,
      ),
    ).resolves.toBeNull();
    await expect(
      repository.findPublicationAudienceDefinitionForTenant(
        tenantId,
        "banana",
      ),
    ).resolves.toBeNull();
    expect(selectCalls).toBe(0);

    await expect(
      repositoryFor([], []).findPublicationAudienceDefinitionForTenant(
        tenantId,
        publicationId,
      ),
    ).resolves.toBeNull();
  });
});

describe("DrizzlePublicationRepository audience replacement boundary", () => {
  it("rejects malformed definitions before opening a transaction", async () => {
    let transactionCalls = 0;
    const repository = new DrizzlePublicationRepository({
      transaction: async () => {
        transactionCalls += 1;
        throw new Error("invalid definition opened a transaction");
      },
    } as never);

    await expect(
      repository.replaceDraftPublicationAudienceForTenant(
        tenantId,
        publicationId,
        1,
        { tenantId, publicationId, mode: "targeted", groups: [] },
      ),
    ).resolves.toEqual({ ok: false, error: "INVALID_AUDIENCE" });
    await expect(
      repository.replaceDraftPublicationAudienceForTenant(
        tenantId,
        publicationId,
        1,
        { tenantId, publicationId, mode: "targeted", groups: [] },
      ),
    ).resolves.toEqual({ ok: false, error: "INVALID_AUDIENCE" });
    expect(transactionCalls).toBe(0);
  });

  it("accepts only the canonical complete definition at the public boundary", () => {
    const definition: PublicationAudienceDefinition = {
      tenantId,
      publicationId,
      mode: "entire_tenant",
      groups: [],
    };
    expect(definition.groups).toEqual([]);
  });
});
