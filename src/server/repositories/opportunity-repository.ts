import "server-only";

import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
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
