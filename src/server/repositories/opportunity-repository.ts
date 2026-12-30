import "server-only";

import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { isOpportunityBoardFilter, type OpportunityBoardFilter } from "@/domain/opportunities/opportunity-search";
import { isMembershipAudienceFacts, type MembershipAudienceFacts, type ProfileFieldProvenance } from "@/domain/membership/membership-audience";
import { isUuid } from "@/domain/identifiers/uuid";
import { parseOpportunityDraftInput, parseOpportunityApplicationUrl } from "@/domain/opportunities/opportunities";
import { isPublicationAudienceDefinition, parsePublicationAudienceProvenancePolicy, type PublicationAudienceDefinition, type PublicationAudienceGroup } from "@/domain/authorization/publication-audience";
import type { CampusHubDatabase } from "@/server/db/client";
import { opportunities, opportunityAudienceCriteria, opportunityVettingRecords, memberships, campuses, academicDivisions, programmes, residences, tenantAcademicYearConfig } from "@/server/db/schema";
import { parseOpportunityVettingFacts, type OpportunityVettingFacts } from "@/domain/opportunities/opportunity-vetting";
import {isLocalOpportunityDraftScope} from "@/server/opportunities/local-opportunity-fixture";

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
  const write = await prepareOpportunityDraftCreateInTransaction(transaction, tenantId, input);
  return write ? write() : null;
}

/** Prepare and lock all audience targets before final authority revalidation.
 * The returned write is internal, usable only in the same live transaction. */
export async function prepareOpportunityDraftCreateInTransaction(
  transaction: Transaction, tenantId: string, input: unknown,
): Promise<(() => Promise<OpportunityRow>) | null> {
  if (!isUuid(tenantId)) return null;
  const id = randomUUID();
  const draft = parseOpportunityDraftInput(input, { tenantId, opportunityId: id });
  if (!draft) return null;
  const { audienceGroups, ...fields } = draft;
  if (!(await validateTargets(transaction, tenantId, audienceGroups))) return null;
  const criteria = criteriaRows(tenantId, id, audienceGroups);
  return async () => {
    const rows = await transaction.insert(opportunities).values({
    ...fields, id, tenantId, version: 1, lifecycle: "draft", publishAt: null,
  }).returning();
  const row = rows[0];
  if (rows.length !== 1 || !row || row.id !== id || row.tenantId !== tenantId ||
      row.version !== 1 || row.lifecycle !== "draft" || row.publishAt !== null) {
    throw new Error("Unexpected Opportunity draft insert result");
  }
  if (criteria.length) {
    const inserted = await transaction.insert(opportunityAudienceCriteria).values(criteria)
      .returning({ id: opportunityAudienceCriteria.id });
    if (inserted.length !== criteria.length) throw new Error("Incomplete Opportunity audience insert");
  }
    return row;
  };
}

/** Internal draft edit only; the caller must establish and hold trusted authority.
 * Null means no mutation occurred. Any unexpected post-write failure must
 * propagate to the enclosing transaction. Historical vetting is not modified. */
export async function editOpportunityDraftInTransaction(
  transaction: Transaction, tenantId: string, opportunityId: string,
  expectedVersion: number, input: unknown,
): Promise<OpportunityRow | null> {
  const write = await prepareOpportunityDraftEditInTransaction(transaction, tenantId, opportunityId, expectedVersion, input);
  return write ? write() : null;
}

/** Prepare exact draft/version and audience locks; no mutation until callback. */
export async function prepareOpportunityDraftEditInTransaction(
  transaction: Transaction, tenantId: string, opportunityId: string,
  expectedVersion: number, input: unknown,
): Promise<(() => Promise<OpportunityRow>) | null> {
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
  const localOrdinary=isLocalOpportunityDraftScope(tenantId,opportunityId);
  const existingCriteria=transaction.select({ id: opportunityAudienceCriteria.id }).from(opportunityAudienceCriteria)
    .where(and(eq(opportunityAudienceCriteria.tenantId, tenantId), eq(opportunityAudienceCriteria.opportunityId, opportunityId)))
    .orderBy(asc(opportunityAudienceCriteria.id));
  // Dedicated ordinary-only fixture has no audience writer entitlement.
  // The parent resource is locked, and the disposable role cannot mutate this table.
  if(localOrdinary){
    if(draft.visibility!=="MEMBERS"||draft.audienceMode!=="entire_tenant"||audienceGroups.length!==0||(await existingCriteria).length!==0)return null;
  }else await existingCriteria.for("update");
  const criteria = criteriaRows(tenantId, opportunityId, audienceGroups);
  return async () => {
    const rows = await transaction.update(opportunities).set({
    ...fields, version: sql`${opportunities.version} + 1`, updatedAt: sql`clock_timestamp()`,
  }).where(scope).returning();
  const row = rows[0];
  if (rows.length !== 1 || !row || row.id !== opportunityId || row.tenantId !== tenantId ||
      row.version !== expectedVersion + 1 || row.lifecycle !== "draft" || row.publishAt !== null) {
    throw new Error("Unexpected Opportunity draft update result");
  }
  if(!localOrdinary)await transaction.delete(opportunityAudienceCriteria).where(and(
    eq(opportunityAudienceCriteria.tenantId, tenantId),
    eq(opportunityAudienceCriteria.opportunityId, opportunityId),
  ));
  if (criteria.length) {
    const inserted = await transaction.insert(opportunityAudienceCriteria).values(criteria)
      .returning({ id: opportunityAudienceCriteria.id });
    if (inserted.length !== criteria.length) throw new Error("Incomplete Opportunity audience replacement");
  }
    return row;
  };
}

type VettingScope = Readonly<{
  tenantId: string; opportunityId: string; actorMembershipId: string; expectedVersion: number;
}>;
type VettingRow = typeof opportunityVettingRecords.$inferSelect;
type PreparedVettingAppend = (transaction: Transaction, finalActorMembershipId: string) => Promise<VettingRow>;

/** Internal historical persistence, NOT authority, checklist completion, override or publication.
 * The caller must establish current authority, supply trusted observations (including Platform
 * policy facts) and append the required actor audit in the same transaction. */
export async function appendOpportunityVettingInTransaction(
  transaction: Transaction, scope: VettingScope, observations: unknown,
): Promise<VettingRow | null> {
  const write = await prepareOpportunityVettingAppendInTransaction(transaction, scope, observations);
  return write ? write(transaction, scope.actorMembershipId) : null;
}

/** Prepare in the existing authority boundary's resource-lock phase, never after its final
 * clock/MFA check. No row is written here. The one-use writer is for its original, still-live
 * transaction and final authoritative actor only. A null result means no write was prepared.
 * A throw from the write must abort the entire business/audit transaction. */
export async function prepareOpportunityVettingAppendInTransaction(
  transaction: Transaction, scope: VettingScope, observations: unknown,
): Promise<PreparedVettingAppend | null> {
  const { tenantId, opportunityId, actorMembershipId, expectedVersion } = scope;
  const facts = parseOpportunityVettingFacts(observations);
  if (!isUuid(tenantId) || !isUuid(opportunityId) || !isUuid(actorMembershipId) ||
      !facts || facts.tenantId !== tenantId || facts.opportunityId !== opportunityId ||
      facts.checkedVersion !== expectedVersion) return null;

  const actorScope = and(eq(memberships.tenantId, tenantId), eq(memberships.id, actorMembershipId),
    eq(memberships.lifecycle, "verified"));
  const draftScope = and(eq(opportunities.tenantId, tenantId), eq(opportunities.id, opportunityId),
    eq(opportunities.version, expectedVersion), eq(opportunities.lifecycle, "draft"),
    eq(opportunities.applicationUrl, facts.checkedUrl));
  const actors = await transaction.select({ id: memberships.id }).from(memberships)
    .where(actorScope).for("share");
  if (actors.length !== 1 || actors[0]?.id !== actorMembershipId) return null;
  const locked = await transaction.select({ id: opportunities.id }).from(opportunities)
    .where(draftScope).for("update");
  if (locked.length !== 1 || locked[0]?.id !== opportunityId) return null;

  // A driver transaction object (and even the outer PostgreSQL transaction ID) can
  // outlive a rolled-back savepoint. This private transaction-local marker is reverted
  // with the locks. Only one outstanding prepared checklist is valid per transaction;
  // a new preparation supersedes the old one. It is not a credential or authority.
  const marker = randomUUID();
  const marked = await transaction.execute(sql`select set_config('campushub.vetting_preparation', ${marker}, true) as marker`);
  if (marked.rows[0]?.marker !== marker) return null;

  let consumed = false;
  return async (current, finalActorMembershipId) => {
    if (consumed) throw new Error("Opportunity checklist preparation already used");
    consumed = true;
    if (current !== transaction || finalActorMembershipId !== actorMembershipId) {
      throw new Error("Opportunity checklist preparation context changed");
    }
    // No new authority/resource locks after the final authority check. Insert from exactly
    // the locked actor and draft; guard the real transaction lifetime even on a reused
    // connection and reject same-transaction changes to a previously validated row.
    const id = randomUUID();
    const source = current.select({
      id: sql`${id}::uuid`.as("id"), tenantId: opportunities.tenantId, opportunityId: opportunities.id,
      checkedVersion: opportunities.version, checkedUrl: opportunities.applicationUrl,
      actorMembershipId: memberships.id, checkedAt: sql`clock_timestamp()`.as("checked_at"),
      providerIdentity: sql`${facts.providerIdentity}::text`.as("provider_identity"), paymentRequirement: sql`${facts.paymentRequirement}::text`.as("payment_requirement"),
      contactDetails: sql`${facts.contactDetails}::text`.as("contact_details"), awardingBody: sql`${facts.awardingBody}::text`.as("awarding_body"),
      domainMismatch: sql`${facts.domainMismatch}::boolean`.as("domain_mismatch"), redirect: sql`${facts.redirect}::boolean`.as("redirect"),
      prohibitedDomain: sql`${facts.prohibitedDomain}::boolean`.as("prohibited_domain"), prohibitedCategory: sql`${facts.prohibitedCategory}::boolean`.as("prohibited_category"),
      prohibitedBehaviour: sql`${facts.prohibitedBehaviour}::boolean`.as("prohibited_behaviour"),
    }).from(opportunities).innerJoin(memberships, actorScope)
      .where(and(draftScope, sql`current_setting('campushub.vetting_preparation', true) = ${marker}`));
    const rows = await current.insert(opportunityVettingRecords).select(source).returning();
    const row = rows[0];
    if (rows.length !== 1 || !row || row.id !== id || row.actorMembershipId !== actorMembershipId ||
        !(row.checkedAt instanceof Date) || !Number.isFinite(row.checkedAt.getTime()) ||
        Object.entries(facts).some(([key, value]) => row[key as keyof typeof facts] !== value)) {
      throw new Error("Unexpected Opportunity vetting insert result");
    }
    return row;
  };
}

export type RecordedOpportunityVetting = Readonly<{
  id: string;
  actorMembershipId: string;
  checkedAt: Date;
  exactCheckedAt: string;
  facts: OpportunityVettingFacts;
}>;

/** Internal historical read, not a current policy verdict. Caller holds trusted
 * authority before acquiring the resource lock. The same exclusive resource lock
 * serializes with draft edits and checklist appends. Do not skip a malformed,
 * future-dated or mismatched newest observation in favor of an older one. */
export async function readCurrentOpportunityVettingInTransaction(
  transaction: Transaction,
  scope: Readonly<{ tenantId: string; opportunityId: string; expectedVersion: number }>,
): Promise<RecordedOpportunityVetting | null> {
  const { tenantId, opportunityId, expectedVersion } = scope;
  if (!isUuid(tenantId) || !isUuid(opportunityId) ||
      !Number.isInteger(expectedVersion) || expectedVersion < 1 || expectedVersion > 2147483647) return null;
  const locked = await transaction.select({
    id: opportunities.id, tenantId: opportunities.tenantId, version: opportunities.version,
    applicationUrl: opportunities.applicationUrl,
  }).from(opportunities).where(and(
    eq(opportunities.tenantId, tenantId), eq(opportunities.id, opportunityId),
    eq(opportunities.version, expectedVersion), eq(opportunities.lifecycle, "draft"),
  )).for("update");
  const draft = locked[0];
  if (locked.length !== 1 || !draft || draft.id !== opportunityId ||
      draft.tenantId !== tenantId || draft.version !== expectedVersion ||
      parseOpportunityApplicationUrl(draft.applicationUrl) !== draft.applicationUrl) return null;

  const rows = await transaction.select({
    record: opportunityVettingRecords,
    exactCheckedAt: sql<string>`to_char(${opportunityVettingRecords.checkedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    timeValid: sql<boolean>`isfinite(${opportunityVettingRecords.checkedAt}) AND ${opportunityVettingRecords.checkedAt} <= statement_timestamp()`,
  }).from(opportunityVettingRecords).where(and(
    eq(opportunityVettingRecords.tenantId, tenantId),
    eq(opportunityVettingRecords.opportunityId, opportunityId),
    eq(opportunityVettingRecords.checkedVersion, expectedVersion),
  )).orderBy(desc(opportunityVettingRecords.checkedAt), asc(opportunityVettingRecords.id)).limit(2);
  const latest = rows[0];
  if (!latest || latest.timeValid !== true ||
      typeof latest.exactCheckedAt !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(latest.exactCheckedAt) ||
      rows[1]?.exactCheckedAt === latest.exactCheckedAt) return null;
  const { id, actorMembershipId, checkedAt, ...observations } = latest.record;
  const facts = parseOpportunityVettingFacts(observations);
  if (!isUuid(id) || !isUuid(actorMembershipId) ||
      !(checkedAt instanceof Date) || !Number.isFinite(checkedAt.getTime()) ||
      checkedAt.toISOString() !== latest.exactCheckedAt.slice(0, 23) + "Z" ||
      !facts || facts.tenantId !== tenantId || facts.opportunityId !== opportunityId ||
      facts.checkedVersion !== expectedVersion || facts.checkedUrl !== draft.applicationUrl) return null;
  return { id, actorMembershipId, checkedAt, exactCheckedAt: latest.exactCheckedAt, facts };
}

type CriteriaRow = typeof opportunityAudienceCriteria.$inferSelect;
type ReadDatabase = Pick<CampusHubDatabase, "select">;
export type OpportunityReadRecord = Readonly<{
  opportunity: OpportunityRow;
  audience: PublicationAudienceDefinition;
  readAt: Date;
}>;

function reconstructAudience(opportunity: OpportunityRow, rows: readonly CriteriaRow[]): PublicationAudienceDefinition | null {
  const grouped = new Map<CriteriaRow["dimension"], { policy: CriteriaRow["provenancePolicy"]; values: unknown[] }>();
  for (const row of rows) {
    if (row.tenantId !== opportunity.tenantId || row.opportunityId !== opportunity.id ||
        !parsePublicationAudienceProvenancePolicy(row.provenancePolicy)) return null;
    const payload = {
      campus: row.campusId, academic_division: row.academicDivisionId,
      programme: row.programmeId, academic_year: row.academicYear, residence: row.residenceTarget,
    };
    if (!Object.prototype.hasOwnProperty.call(payload, row.dimension) ||
        Object.entries(payload).some(([dimension, value]) => dimension !== row.dimension && value !== null)) return null;
    const existing = grouped.get(row.dimension);
    if (existing && existing.policy !== row.provenancePolicy) return null;
    const group = existing ?? { policy: row.provenancePolicy, values: [] };
    if (row.dimension === "residence") {
      if (row.residenceTarget === "specific_residence") {
        if (!isUuid(row.residenceId)) return null;
        group.values.push({ kind: row.residenceTarget, residenceId: row.residenceId });
      } else {
        if (row.residenceId !== null || (row.residenceTarget !== "any_resident" && row.residenceTarget !== "non_resident")) return null;
        group.values.push({ kind: row.residenceTarget });
      }
    } else {
      if (row.residenceId !== null) return null;
      group.values.push(payload[row.dimension]);
    }
    grouped.set(row.dimension, group);
  }
  const groups = [...grouped].map(([dimension, { policy, values }]) => {
    const base = { dimension, provenancePolicy: policy };
    switch (dimension) {
      case "campus": return { ...base, campusIds: values };
      case "academic_division": return { ...base, academicDivisionIds: values };
      case "programme": return { ...base, programmeIds: values };
      case "academic_year": return { ...base, academicYears: values };
      case "residence": return { ...base, residenceTargets: values };
    }
  });
  const candidate = { publicationId: opportunity.id, tenantId: opportunity.tenantId, mode: opportunity.audienceMode, groups };
  return isPublicationAudienceDefinition(candidate) ? candidate : null;
}

type JoinedRow = { opportunity: OpportunityRow; criterion: CriteriaRow | null; readAt: Date };

function reconstructRecords(rows: readonly JoinedRow[], tenantId: string): OpportunityReadRecord[] {
  const grouped = new Map<string, { opportunity: OpportunityRow; criteria: CriteriaRow[]; readAt: Date }>();
  for (const row of rows) {
    if (row.opportunity.tenantId !== tenantId) continue;
    const record = grouped.get(row.opportunity.id) ?? { opportunity: row.opportunity, criteria: [], readAt: row.readAt };
    if (row.criterion !== null) record.criteria.push(row.criterion);
    grouped.set(row.opportunity.id, record);
  }
  const result: OpportunityReadRecord[] = [];
  for (const { opportunity, criteria, readAt } of grouped.values()) {
    const audience = reconstructAudience(opportunity, criteria);
    if (!audience || !(readAt instanceof Date) || !Number.isFinite(readAt.getTime()) ||
        !opportunity.publishAt || opportunity.publishAt > readAt ||
        (opportunity.lifecycle !== "published" && opportunity.lifecycle !== "expired")) continue;
    const { type, title, description, providerName, eligibility, deadline, applicationMethod, applicationUrl, visibility, audienceMode } = opportunity;
    const draft = parseOpportunityDraftInput({ type, title, description, providerName, eligibility, deadline, applicationMethod, applicationUrl, visibility, audienceMode, audienceGroups: audience.groups }, { tenantId, opportunityId: opportunity.id });
    if (!draft || draft.applicationUrl !== applicationUrl) continue;
    result.push({ opportunity, audience, readAt });
  }
  return result;
}

function readSelection() {
  return {
    opportunity: opportunities,
    criterion: opportunityAudienceCriteria,
    readAt: sql<Date>`statement_timestamp()`.mapWith(opportunities.deadline),
  };
}
function audienceJoin() {
  return and(eq(opportunityAudienceCriteria.tenantId, opportunities.tenantId),
    eq(opportunityAudienceCriteria.opportunityId, opportunities.id));
}

/** Raw candidate only: authorization must still evaluate trusted viewer and audience.
 * Single statement prevents mixing a resource version with another version's criteria. */
export async function findOpportunityReadCandidate(
  database: ReadDatabase, tenantId: string, opportunityId: string,
): Promise<OpportunityReadRecord | null> {
  if (!isUuid(tenantId) || !isUuid(opportunityId)) return null;
  const rows = await database.select(readSelection()).from(opportunities)
    .leftJoin(opportunityAudienceCriteria, audienceJoin())
    .where(and(eq(opportunities.tenantId, tenantId), eq(opportunities.id, opportunityId),
      inArray(opportunities.lifecycle, ["published", "expired"]),
      sql`${opportunities.publishAt} <= statement_timestamp()`))
    .orderBy(asc(opportunityAudienceCriteria.dimension), asc(opportunityAudienceCriteria.id));
  const records = reconstructRecords(rows, tenantId);
  return records.length === 1 && records[0].opportunity.id === opportunityId ? records[0] : null;
}

/** Internal server cursor only. Never serialize this raw candidate boundary
 * to a student: it may identify an audience-ineligible or malformed item. */
export type OpportunityCandidateCursor = Readonly<{ tenantId: string; id: string; deadline: string }>;
export type OpportunityCandidatePage = Readonly<{
  records: readonly OpportunityReadRecord[];
  next: OpportunityCandidateCursor | null;
}>;

function validCursor(cursor: OpportunityCandidateCursor, tenantId: string): boolean {
  if (!cursor || cursor.tenantId !== tenantId || !isUuid(cursor.id) ||
      typeof cursor.deadline !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(cursor.deadline)) return false;
  const date = new Date(cursor.deadline);
  return Number.isFinite(date.getTime()) && date.toISOString() === cursor.deadline.slice(0, 23) + "Z";
}

export type OpportunityDiscoverCandidateFilter=Readonly<{visibilities:readonly OpportunityRow["visibility"][];audienceFacts:MembershipAudienceFacts|null;board?:OpportunityBoardFilter;reverse?:true}>;
function opportunityMatchingProvenance(value:ProfileFieldProvenance){
  return value==="self_declared"?eq(opportunityAudienceCriteria.provenancePolicy,"allow_self_declared"):
    value==="institution_verified"||value==="roster_derived"?sql`TRUE`:sql`FALSE`;
}
/** Necessary candidate reduction only; canonical per-item policy remains authoritative. */
function discoverOpportunityAudienceFilter(tenantId:string,member:MembershipAudienceFacts|null){
  const entire=eq(opportunities.audienceMode,"entire_tenant");
  if(!isMembershipAudienceFacts(member)||member.tenantId!==tenantId)return entire;
  const a=opportunityAudienceCriteria,matches:SQL[]=[];
  const add=(match:SQL|undefined)=>{if(match)matches.push(match);};
  if(member.campus.value!==null)add(and(eq(a.dimension,"campus"),eq(a.campusId,member.campus.value),opportunityMatchingProvenance(member.campus.provenance)));
  if(member.academicDivision?.value!=null)add(and(eq(a.dimension,"academic_division"),eq(a.academicDivisionId,member.academicDivision.value),opportunityMatchingProvenance(member.academicDivision.provenance)));
  if(member.programme?.value!=null)add(and(eq(a.dimension,"programme"),eq(a.programmeId,member.programme.value),opportunityMatchingProvenance(member.programme.provenance)));
  if(member.academicYear?.value!=null)add(and(eq(a.dimension,"academic_year"),eq(a.academicYear,member.academicYear.value),opportunityMatchingProvenance(member.academicYear.provenance)));
  const residence=member.residence;
  if(residence.state==="non_resident")add(and(eq(a.dimension,"residence"),eq(a.residenceTarget,"non_resident"),opportunityMatchingProvenance(residence.provenance)));
  if(residence.state==="resident")add(and(eq(a.dimension,"residence"),or(eq(a.residenceTarget,"any_resident"),
    ...(residence.residenceId?[and(eq(a.residenceTarget,"specific_residence"),eq(a.residenceId,residence.residenceId))]:[])),opportunityMatchingProvenance(residence.provenance)));
  if(matches.length===0)return entire;
  const scope=sql`${a.tenantId}=${opportunities.tenantId} AND ${a.opportunityId}=${opportunities.id}`;
  return or(entire,and(eq(opportunities.audienceMode,"targeted"),sql`EXISTS(SELECT 1 FROM ${a} WHERE ${scope})`,
    sql`NOT EXISTS(SELECT ${a.dimension} FROM ${a} WHERE ${scope} GROUP BY ${a.dimension}
      HAVING NOT coalesce(bool_or(${or(...matches)}),FALSE))`));
}

/** Resolve a boundary only after the service checked the same visible candidate.
 * Recheck exact version and live deadline; do not serialize the raw time tuple. */
export async function resolveActiveOpportunityBoundary(database:ReadDatabase,tenantId:string,id:string,version:number):Promise<OpportunityCandidateCursor|null>{
  if(!isUuid(tenantId)||!isUuid(id)||!Number.isSafeInteger(version)||version<1)return null;
  const rows=await database.select({id:opportunities.id,deadline:sql<string>`to_char(${opportunities.deadline} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`})
    .from(opportunities).where(and(eq(opportunities.tenantId,tenantId),eq(opportunities.id,id),eq(opportunities.version,version),
      eq(opportunities.lifecycle,"published"),sql`${opportunities.publishAt} <= statement_timestamp()`,sql`${opportunities.deadline} > statement_timestamp()`)).limit(1);
  const row=rows[0],candidate=row?{tenantId,id:row.id,deadline:row.deadline}:null;
  return rows.length===1&&candidate&&candidate.id===id&&validCursor(candidate,tenantId)?candidate:null;
}

/** Single-statement raw page. The cursor advances over scanned resources,
 * including rejected records; it is not a cursor over authorized projections. */
export async function readActiveOpportunityCandidatePage(
  database: ReadDatabase, tenantId: string, limit: number, after?: OpportunityCandidateCursor, filter?:OpportunityDiscoverCandidateFilter,
): Promise<OpportunityCandidatePage> {
  if (!isUuid(tenantId) || !Number.isInteger(limit) || limit < 1 || limit > 50 ||
      (after !== undefined && !validCursor(after, tenantId)) || (filter!==undefined&&(!filter.visibilities.length||filter.visibilities.some(v=>!(["PUBLIC","MEMBERS","VERIFIED_MEMBERS"] as const).includes(v))))) return { records: [], next: null };
  const board = filter?.board;
  if (board !== undefined && !isOpportunityBoardFilter(board)) return { records: [], next: null };
  const terms = board?.terms.map(term => sql`(strpos(lower(normalize(${opportunities.title}, NFC)), ${term}) > 0
    OR strpos(lower(normalize(${opportunities.providerName}, NFC)), ${term}) > 0)`) ?? [];
  const candidates = database.select({ id: opportunities.id }).from(opportunities)
    .where(and(eq(opportunities.tenantId, tenantId), eq(opportunities.lifecycle, "published"),
      sql`${opportunities.publishAt} <= statement_timestamp()`,
      sql`${opportunities.deadline} > statement_timestamp()`,
      filter===undefined?undefined:inArray(opportunities.visibility,filter.visibilities),
      filter===undefined?undefined:discoverOpportunityAudienceFilter(tenantId,filter.audienceFacts),
      board?.type ? eq(opportunities.type, board.type) : undefined,
      ...terms,
      after === undefined ? undefined : filter?.reverse
        ? sql`(${opportunities.deadline}, ${opportunities.id}) < (${after.deadline}::timestamptz, ${after.id}::uuid)`
        : sql`(${opportunities.deadline}, ${opportunities.id}) > (${after.deadline}::timestamptz, ${after.id}::uuid)`))
    .orderBy(filter?.reverse?desc(opportunities.deadline):asc(opportunities.deadline),filter?.reverse?desc(opportunities.id):asc(opportunities.id)).limit(limit + 1);
  const rows = await database.select({
    ...readSelection(),
    exactDeadline: sql<string>`to_char(${opportunities.deadline} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
  }).from(opportunities)
    .leftJoin(opportunityAudienceCriteria, audienceJoin())
    .where(and(eq(opportunities.tenantId, tenantId), inArray(opportunities.id, candidates)))
    .orderBy(filter?.reverse?desc(opportunities.deadline):asc(opportunities.deadline),filter?.reverse?desc(opportunities.id):asc(opportunities.id),asc(opportunityAudienceCriteria.dimension),asc(opportunityAudienceCriteria.id));
  const boundaries = [...new Map(rows.map(row => [row.opportunity.id, row])).values()];
  const scanned = boundaries.slice(0, limit);
  const ids = new Set(scanned.map(row => row.opportunity.id));
  const last = scanned.at(-1);
  const next = boundaries.length > limit && last
    ? { tenantId, id: last.opportunity.id, deadline: last.exactDeadline } : null;
  const records = reconstructRecords(rows.filter(row => ids.has(row.opportunity.id)), tenantId)
    .filter(record => record.opportunity.lifecycle === "published" && record.opportunity.deadline > record.readAt);
  return { records, next };
}

/** Compatibility helper for one bounded batch, not a complete listing. */
export async function listActiveOpportunityReadCandidates(
  database: ReadDatabase, tenantId: string, limit: number,
): Promise<OpportunityReadRecord[]> {
  const page = await readActiveOpportunityCandidatePage(database, tenantId, limit);
  return [...page.records];
}
