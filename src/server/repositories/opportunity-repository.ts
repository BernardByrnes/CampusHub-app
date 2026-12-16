import "server-only";

import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { isUuid } from "@/domain/identifiers/uuid";
import { parseOpportunityDraftInput } from "@/domain/opportunities/opportunities";
import type { PublicationAudienceGroup } from "@/domain/authorization/publication-audience";
import type { CampusHubDatabase } from "@/server/db/client";
import { opportunities, opportunityAudienceCriteria, campuses, academicDivisions, programmes, residences, tenantAcademicYearConfig } from "@/server/db/schema";

type Transaction = Parameters<Parameters<CampusHubDatabase["transaction"]>[0]>[0];
type CriteriaInsert = typeof opportunityAudienceCriteria.$inferInsert;
type OpportunityRow = typeof opportunities.$inferSelect;

async function validateTargets(transaction: Transaction, tenantId: string, groups: readonly PublicationAudienceGroup[]): Promise<boolean> {
  for (const group of [...groups].sort((a, b) => a.dimension.localeCompare(b.dimension))) {
    if (group.dimension === "academic_year") {
      const [config] = await transaction.select().from(tenantAcademicYearConfig)
        .where(eq(tenantAcademicYearConfig.tenantId, tenantId)).for("update");
      if (!config || group.academicYears.some(year => year < config.minimumYear || year > config.maximumYear)) return false;
      continue;
    }
    const [table, values] = group.dimension === "campus" ? [campuses, group.campusIds] as const
      : group.dimension === "academic_division" ? [academicDivisions, group.academicDivisionIds] as const
      : group.dimension === "programme" ? [programmes, group.programmeIds] as const
      : [residences, group.residenceTargets.flatMap(target => target.kind === "specific_residence" ? [target.residenceId] : [])] as const;
    const ids = [...values].sort();
    if (!ids.length) continue;
    const rows = await transaction.select({ id: table.id }).from(table)
      .where(and(eq(table.tenantId, tenantId), eq(table.status, "active"), inArray(table.id, ids)))
      .orderBy(asc(table.id)).for("update");
    if (rows.length !== ids.length || rows.some((row, index) => row.id !== ids[index])) return false;
  }
  return true;
}

function criteriaRows(tenantId: string, opportunityId: string, groups: readonly PublicationAudienceGroup[]): CriteriaInsert[] {
  return groups.flatMap((group): CriteriaInsert[] => {
    const base = { tenantId, opportunityId, dimension: group.dimension, provenancePolicy: group.provenancePolicy };
    switch (group.dimension) {
      case "campus": return group.campusIds.map(campusId => ({ ...base, campusId }));
      case "academic_division": return group.academicDivisionIds.map(academicDivisionId => ({ ...base, academicDivisionId }));
      case "programme": return group.programmeIds.map(programmeId => ({ ...base, programmeId }));
      case "academic_year": return group.academicYears.map(academicYear => ({ ...base, academicYear }));
      case "residence": return group.residenceTargets.map(target => ({ ...base, residenceTarget: target.kind, residenceId: target.kind === "specific_residence" ? target.residenceId : null }));
    }
  });
}

/** Internal persistence only. Caller must establish trusted mutation authority.
 * Invalid input/targets return null before writing. Any failure after writing
 * throws, so the caller's transaction rolls back rather than committing a denial. */
export async function createOpportunityDraftInTransaction(
  transaction: Transaction, tenantId: string, input: unknown,
): Promise<OpportunityRow | null> {
  if (!isUuid(tenantId)) return null;
  const id = randomUUID();
  const draft = parseOpportunityDraftInput(input, { tenantId, opportunityId: id });
  if (!draft) return null;
  const { audienceGroups, ...fields } = draft;
  if (!(await validateTargets(transaction, tenantId, audienceGroups))) return null;
  const rows = await transaction.insert(opportunities).values({
    ...fields, id, tenantId, version: 1, lifecycle: "draft", publishAt: null,
  }).returning();
  const row = rows[0];
  if (rows.length !== 1 || !row || row.id !== id || row.tenantId !== tenantId ||
      row.version !== 1 || row.lifecycle !== "draft" || row.publishAt !== null) {
    throw new Error("Unexpected Opportunity draft insert result");
  }
  const criteria = criteriaRows(tenantId, id, audienceGroups);
  if (criteria.length) {
    const inserted = await transaction.insert(opportunityAudienceCriteria).values(criteria)
      .returning({ id: opportunityAudienceCriteria.id });
    if (inserted.length !== criteria.length) throw new Error("Incomplete Opportunity audience insert");
  }
  return row;
}

/** Internal draft edit only; the caller must establish and hold trusted authority.
 * Null means no mutation occurred. Any unexpected post-write failure must
 * propagate to the enclosing transaction. Historical vetting is not modified. */
export async function editOpportunityDraftInTransaction(
  transaction: Transaction, tenantId: string, opportunityId: string,
  expectedVersion: number, input: unknown,
): Promise<OpportunityRow | null> {
  if (!isUuid(tenantId) || !isUuid(opportunityId) ||
      !Number.isSafeInteger(expectedVersion) || expectedVersion < 1 || expectedVersion >= 2147483647) return null;
  const draft = parseOpportunityDraftInput(input, { tenantId, opportunityId });
  if (!draft) return null;
  const scope = and(eq(opportunities.tenantId, tenantId), eq(opportunities.id, opportunityId),
    eq(opportunities.lifecycle, "draft"), eq(opportunities.version, expectedVersion));
  const locked = await transaction.select({ id: opportunities.id }).from(opportunities)
    .where(scope).for("update");
  if (locked.length !== 1 || locked[0]?.id !== opportunityId) return null;
  const { audienceGroups, ...fields } = draft;
  if (!(await validateTargets(transaction, tenantId, audienceGroups))) return null;
  const rows = await transaction.update(opportunities).set({
    ...fields, version: sql`${opportunities.version} + 1`, updatedAt: sql`clock_timestamp()`,
  }).where(scope).returning();
  const row = rows[0];
  if (rows.length !== 1 || !row || row.id !== opportunityId || row.tenantId !== tenantId ||
      row.version !== expectedVersion + 1 || row.lifecycle !== "draft" || row.publishAt !== null) {
    throw new Error("Unexpected Opportunity draft update result");
  }
  await transaction.delete(opportunityAudienceCriteria).where(and(
    eq(opportunityAudienceCriteria.tenantId, tenantId),
    eq(opportunityAudienceCriteria.opportunityId, opportunityId),
  ));
  const criteria = criteriaRows(tenantId, opportunityId, audienceGroups);
  if (criteria.length) {
    const inserted = await transaction.insert(opportunityAudienceCriteria).values(criteria)
      .returning({ id: opportunityAudienceCriteria.id });
    if (inserted.length !== criteria.length) throw new Error("Incomplete Opportunity audience replacement");
  }
  return row;
}
