import "server-only";

import { alias } from "drizzle-orm/pg-core";
import { and, desc, eq, isNull, lt, or, sql } from "drizzle-orm";

import {
  isResult,
  isResultRevision,
  parseResultExpectedVersion,
  parseResultDraftCommand,
  parseResultRevisionBoundary,
  parseResultHistoryLimit,
  parseResultReason,
  parseResultScore,
  parseResultLifecycle,
  RESULT_REVISION_NUMBER_MAX,
  type CorrectResultInput,
  type CreateResultInput,
  type Result,
  type ResultRevision,
  type UpdateResultDraftInput,
} from "@/domain/sports/results";
import { isUuid } from "@/domain/identifiers/uuid";
import { parseLocalResultLifecycleCommand } from "@/domain/sports/local-result-lifecycle";
import { db, type CampusHubDatabase } from "@/server/db/client";
import {
  campuses,
  competitions,
  fixtures,
  resultRevisions,
  results,
  sports,
  teams,
  type ResultRevisionRow,
  type ResultRow,
} from "@/server/db/schema";
import type {
  SportRepositoryTransactionDatabase,
  SportsMutationError,
} from "./sport-repository";

export type ResultMutationResult =
  | Readonly<{ ok: true; result: Result; revision?: ResultRevision }>
  | Readonly<{ ok: false; error: SportsMutationError }>;

export type ResultHistoryReadResult =
  | Readonly<{ ok: true; items: readonly ResultRevision[] }>
  | Readonly<{ ok: false; error: "NOT_FOUND" }>;

export type ResultHistoryPageReadResult =
  | Readonly<{
      ok: true;
      items: readonly ResultRevision[];
      hasEarlier: boolean;
    }>
  | Readonly<{ ok: false; error: "NOT_FOUND" | "PERSISTENCE_FAILED" }>;

export type ResultRepositoryTransactionDatabase =
  SportRepositoryTransactionDatabase;

export type ResultListOptions = Readonly<{
  fixtureId?: string;
  sportName?: string;
  competitionName?: string;
  teamName?: string;
  teamId?: string;
  limit?: number;
}>;

export type ResultListItem = Readonly<{
  result: Result;
  revision: ResultRevision;
  sportName: string;
  competitionName: string;
  homeTeamName: string;
  awayTeamName: string;
  homeTeamId?: string;
  awayTeamId?: string;
  campusLabel: string;
  startsAt: Date;
  venue: string;
}>;

export type StudentResultBoundary = Readonly<{
  resultId: string;
  version: number;
}>;

export type StudentResultPageResult =
  | Readonly<{
      ok: true;
      items: readonly ResultListItem[];
      nextBoundary?: StudentResultBoundary;
    }>
  | Readonly<{ ok: false; error: "INVALID_CURSOR" | "PERSISTENCE_FAILED" }>;

export type ManagedResultListItem = Readonly<
  Omit<ResultListItem, "revision"> & {
    revision: ResultRevision | null;
  }
>;

function toResult(row: ResultRow): Result | null {
  const lifecycle = parseResultLifecycle(row.lifecycle);
  const candidate = {
    id: row.id,
    tenantId: row.tenantId,
    fixtureId: row.fixtureId,
    lifecycle,
    draftHomeScore: row.draftHomeScore,
    draftAwayScore: row.draftAwayScore,
    currentRevisionNumber: row.currentRevisionNumber,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
  return lifecycle === null || !isResult(candidate) ? null : candidate;
}

function toRevision(row: ResultRevisionRow): ResultRevision | null {
  const candidate = {
    id: row.id,
    tenantId: row.tenantId,
    resultId: row.resultId,
    revisionNumber: row.revisionNumber,
    homeScore: row.homeScore,
    awayScore: row.awayScore,
    actorMembershipId: row.actorMembershipId,
    correctionReason: row.correctionReason,
    createdAt: row.createdAt,
  };
  return isResultRevision(candidate) ? candidate : null;
}

function normalizedLimit(value: unknown): number {
  return parseResultHistoryLimit(value) ?? 50;
}

function scorePair(
  homeScore: unknown,
  awayScore: unknown,
): { homeScore: number; awayScore: number } | null {
  const home = parseResultScore(homeScore);
  const away = parseResultScore(awayScore);
  return home === null || away === null
    ? null
    : { homeScore: home, awayScore: away };
}

type ResultListQueryRow = Readonly<{
  result: ResultRow;
  revision: ResultRevisionRow | null;
  sportName: string;
  competitionName: string;
  homeTeamName: string;
  awayTeamName: string;
  homeTeamId?: string;
  awayTeamId?: string;
  campusLabel: string;
  startsAt: Date;
  venue: string;
}>;

type ResultListQueryExecutor = Pick<CampusHubDatabase, "select">;

function resultListQuery(
  executor: ResultListQueryExecutor,
  tenantId: string,
  options: ResultListOptions,
  includeDrafts: boolean,
) {
  const homeTeams = alias(teams, "result_home_team");
  const awayTeams = alias(teams, "result_away_team");
  const clauses = [eq(results.tenantId, tenantId)];
  if (!includeDrafts) clauses.push(eq(results.lifecycle, "published"));
  if (options.fixtureId !== undefined) {
    clauses.push(eq(results.fixtureId, options.fixtureId));
  }
  if (options.sportName !== undefined) {
    clauses.push(eq(sports.name, options.sportName));
  }
  if (options.competitionName !== undefined) {
    clauses.push(eq(competitions.name, options.competitionName));
  }
  if (options.teamName !== undefined) {
    clauses.push(
      or(eq(homeTeams.name, options.teamName), eq(awayTeams.name, options.teamName))!,
    );
  }

  if (options.teamId !== undefined) {
    clauses.push(or(eq(fixtures.homeTeamId, options.teamId), eq(fixtures.awayTeamId, options.teamId))!);
  }

  const query = executor
    .select({
      result: results,
      revision: resultRevisions,
      sportName: sports.name,
      competitionName: competitions.name,
      homeTeamName: homeTeams.name,
      awayTeamName: awayTeams.name,
      homeTeamId: fixtures.homeTeamId,
      awayTeamId: fixtures.awayTeamId,
      campusLabel: campuses.label,
      startsAt: fixtures.startsAt,
      venue: fixtures.venue,
    })
    .from(results)
    .innerJoin(
      fixtures,
      and(eq(fixtures.tenantId, results.tenantId), eq(fixtures.id, results.fixtureId)),
    )
    .innerJoin(
      competitions,
      and(eq(competitions.tenantId, fixtures.tenantId), eq(competitions.id, fixtures.competitionId)),
    )
    .innerJoin(
      sports,
      and(eq(sports.tenantId, competitions.tenantId), eq(sports.id, competitions.sportId)),
    )
    .innerJoin(
      homeTeams,
      and(eq(homeTeams.tenantId, fixtures.tenantId), eq(homeTeams.id, fixtures.homeTeamId)),
    )
    .innerJoin(
      awayTeams,
      and(eq(awayTeams.tenantId, fixtures.tenantId), eq(awayTeams.id, fixtures.awayTeamId)),
    )
    .innerJoin(
      campuses,
      and(eq(campuses.tenantId, fixtures.tenantId), eq(campuses.id, fixtures.campusId)),
    )
    .leftJoin(
      resultRevisions,
      and(
        eq(resultRevisions.tenantId, results.tenantId),
        eq(resultRevisions.resultId, results.id),
        eq(resultRevisions.revisionNumber, results.currentRevisionNumber!),
      ),
    );

  return { query, clauses };
}

function toManagedResultListItem(
  row: ResultListQueryRow,
): ManagedResultListItem | null {
  const result = toResult(row.result);
  const revision = row.revision === null ? null : toRevision(row.revision);
  if (
    result === null ||
    (result.lifecycle === "published" &&
      (revision === null ||
        revision.tenantId !== result.tenantId ||
        revision.resultId !== result.id ||
        revision.revisionNumber !== result.currentRevisionNumber)) ||
    (result.lifecycle === "draft" && revision !== null)
  ) {
    return null;
  }

  return {
    result,
    revision,
    sportName: row.sportName,
    competitionName: row.competitionName,
    homeTeamName: row.homeTeamName,
    awayTeamName: row.awayTeamName,
    ...(isUuid(row.homeTeamId)&&isUuid(row.awayTeamId)&&row.homeTeamId!==row.awayTeamId?{homeTeamId:row.homeTeamId,awayTeamId:row.awayTeamId}:{}),
    campusLabel: row.campusLabel,
    startsAt: row.startsAt,
    venue: row.venue,
  };
}

async function lockFixtureForResult(
  transaction: ResultRepositoryTransactionDatabase,
  tenantId: string,
  resultId: string,
): Promise<{ state: string } | null> {
  const resultReferenceRows = await transaction
    .select({ fixtureId: results.fixtureId })
    .from(results)
    .where(and(eq(results.tenantId, tenantId), eq(results.id, resultId)))
    .limit(1);
  const fixtureId = resultReferenceRows[0]?.fixtureId;
  if (fixtureId === undefined) {
    return null;
  }

  const fixtureRows = await transaction
    .select({ state: fixtures.state })
    .from(fixtures)
    .where(and(eq(fixtures.tenantId, tenantId), eq(fixtures.id, fixtureId)))
    .for("update")
    .limit(1);
  return fixtureRows[0] ?? null;
}

type PreparedResultDraft = Readonly<{
  ok: true;
  write: (sameTransaction: ResultRepositoryTransactionDatabase, databaseTime: Date) => Promise<Result>;
}>;
type ResultDraftPreparation = PreparedResultDraft | Readonly<{
  ok: false;
  code: "NOT_FOUND" | "NOT_READY" | "VERSION_CONFLICT" | "INVALID_STATE" | "PERSISTENCE_FAILED";
}>;

/** Internal transaction-only prepare: no write or authorization permit.
 * Exact Fixture→Result locks are held by the caller's one transaction, which
 * must run shared fresh authority/MFA after these waits before using the plan. */
export async function prepareResultDraftInTransaction(
  transaction: ResultRepositoryTransactionDatabase, tenantId: string, command: unknown,
): Promise<ResultDraftPreparation> {
  const target = parseResultDraftCommand(command);
  if (!isUuid(tenantId) || !target) return { ok: false, code: "NOT_READY" };
  try {
    let fixtureId: string;
    if (target.kind === "create") {
      fixtureId = target.fixtureId;
    } else {
      const references = await transaction.select({ fixtureId: results.fixtureId }).from(results)
        .where(and(eq(results.tenantId, tenantId), eq(results.id, target.resultId))).limit(1);
      const reference = references[0];
      if (references.length !== 1 || !reference || !isUuid(reference.fixtureId)) return { ok: false, code: "NOT_FOUND" };
      fixtureId = reference.fixtureId;
    }
    const fixtureRows = await transaction.select({ id: fixtures.id, tenantId: fixtures.tenantId, state: fixtures.state }).from(fixtures)
      .where(and(eq(fixtures.tenantId, tenantId), eq(fixtures.id, fixtureId))).for("update").limit(1);
    const fixture = fixtureRows[0];
    if (fixtureRows.length !== 1 || !fixture || fixture.id !== fixtureId || fixture.tenantId !== tenantId) return { ok: false, code: "NOT_FOUND" };
    if (fixture.state !== "completed") return { ok: false, code: "NOT_READY" };

    const lockedRows = await transaction.select().from(results)
      .where(and(eq(results.tenantId, tenantId), target.kind === "create" ? eq(results.fixtureId, fixtureId) : eq(results.id, target.resultId)))
      .for("update").limit(1);
    let prior: Result | null = null;
    if (target.kind === "create") {
      // The locked Fixture plus the existing one-per-Fixture uniqueness guard
      // makes concurrent first creation serializable.
      if (lockedRows.length !== 0) return { ok: false, code: "INVALID_STATE" };
    } else {
      const row = lockedRows[0];
      prior = row ? toResult(row) : null;
      // The draft Fixture FK is not inherently immutable. Rebind the final
      // locked result to the very Fixture that this transaction locked.
      if (lockedRows.length !== 1 || !prior || prior.id !== target.resultId ||
          prior.tenantId !== tenantId || prior.fixtureId !== fixtureId) return { ok: false, code: "NOT_FOUND" };
      if (prior.version !== target.expectedVersion) return { ok: false, code: "VERSION_CONFLICT" };
      if (prior.lifecycle !== "draft" || prior.currentRevisionNumber !== null) return { ok: false, code: "INVALID_STATE" };
    }
    const expectedVersion = target.kind === "create" ? 1 : target.expectedVersion + 1;
    const previousCreated = prior?.createdAt.getTime();
    let used = false;
    return { ok: true, write: async (sameTransaction, databaseTime) => {
      if (used) throw new Error("Result draft plan already used.");
      used = true;
      if (sameTransaction !== transaction || !(databaseTime instanceof Date) || !Number.isFinite(databaseTime.getTime()))
        throw new Error("Result draft plan requires its lock-owning transaction and final DB clock.");
      const stamp = new Date(databaseTime.getTime());
      const rows = target.kind === "create"
        ? await transaction.insert(results).values({ tenantId, fixtureId, lifecycle: "draft",
            draftHomeScore: target.homeScore, draftAwayScore: target.awayScore, currentRevisionNumber: null, version: expectedVersion,
            createdAt: stamp, updatedAt: stamp }).returning()
        : await transaction.update(results).set({ draftHomeScore: target.homeScore, draftAwayScore: target.awayScore, version: expectedVersion, updatedAt: stamp })
            .where(and(eq(results.tenantId, tenantId), eq(results.id, target.resultId), eq(results.fixtureId, fixtureId),
              eq(results.lifecycle, "draft"), eq(results.version, target.expectedVersion), isNull(results.currentRevisionNumber))).returning();
      const result = rows[0] ? toResult(rows[0]) : null;
      if (rows.length !== 1 || !result ||
          result.tenantId !== tenantId || result.fixtureId !== fixtureId || result.lifecycle !== "draft" ||
          result.currentRevisionNumber !== null || result.version !== expectedVersion ||
          result.draftHomeScore !== target.homeScore || result.draftAwayScore !== target.awayScore ||
          (target.kind === "edit" && result.id !== target.resultId) ||
          result.updatedAt.getTime() !== stamp.getTime() ||
          result.createdAt.getTime() !== (target.kind === "create" ? stamp.getTime() : previousCreated)) {
        // Throw after any uncertain or partial write; outer transaction rolls back.
        throw new Error("Result draft write did not return the exact prepared state.");
      }
      return result;
    } };
  } catch {
    return { ok: false, code: "PERSISTENCE_FAILED" };
  }
}

type ResultLifecyclePreparation =
  | Readonly<{ok:true;result:Result;previousRevision:ResultRevision|null}>
  | Readonly<{ok:false;code:"NOT_FOUND"|"VERSION_CONFLICT"|"INVALID_STATE"|"NOT_READY"|"PERSISTENCE_FAILED";unchanged?:true}>;

/** Ordinary product preparation inside the caller's existing local guarded
 * transaction. Holds completed Fixture then exact Result before final clock. */
export async function prepareLocalResultLifecycleInTransaction(
  transaction:ResultRepositoryTransactionDatabase,tenantId:string,fixtureId:string,command:unknown,
):Promise<ResultLifecyclePreparation>{
  const target=parseLocalResultLifecycleCommand(command);
  if(!isUuid(tenantId)||!isUuid(fixtureId)||!target)return {ok:false,code:"NOT_READY"};
  try{
    const references=await transaction.select({fixtureId:results.fixtureId}).from(results)
      .where(and(eq(results.tenantId,tenantId),eq(results.id,target.resultId))).limit(1);
    if(references[0]?.fixtureId!==fixtureId)return {ok:false,code:"NOT_FOUND"};
    const fixtureRows=await transaction.select({id:fixtures.id,tenantId:fixtures.tenantId,state:fixtures.state}).from(fixtures)
      .where(and(eq(fixtures.tenantId,tenantId),eq(fixtures.id,fixtureId))).for("update").limit(1);
    const fixture=fixtureRows[0];
    if(!fixture||fixture.id!==fixtureId||fixture.tenantId!==tenantId)return {ok:false,code:"NOT_FOUND"};
    if(fixture.state!=="completed")return {ok:false,code:"NOT_READY"};
    const rows=await transaction.select().from(results).where(and(eq(results.tenantId,tenantId),eq(results.id,target.resultId))).for("update").limit(1);
    const current=rows[0]?toResult(rows[0]):null;
    if(!current||current.fixtureId!==fixtureId||current.tenantId!==tenantId)return {ok:false,code:"NOT_FOUND"};
    if(current.version!==target.expectedVersion)return {ok:false,code:"VERSION_CONFLICT"};
    if(target.kind==="publish"){
      if(current.lifecycle!=="draft"||current.currentRevisionNumber!==null||scorePair(current.draftHomeScore,current.draftAwayScore)===null)return {ok:false,code:"INVALID_STATE"};
      return {ok:true,result:current,previousRevision:null};
    }
    if(current.lifecycle!=="published"||current.currentRevisionNumber===null||current.currentRevisionNumber>=RESULT_REVISION_NUMBER_MAX)return {ok:false,code:"INVALID_STATE"};
    const revisions=await transaction.select().from(resultRevisions).where(and(eq(resultRevisions.tenantId,tenantId),eq(resultRevisions.resultId,current.id),eq(resultRevisions.revisionNumber,current.currentRevisionNumber))).limit(1);
    const prior=revisions[0]?toRevision(revisions[0]):null;
    if(!prior||prior.resultId!==current.id||prior.revisionNumber!==current.currentRevisionNumber)return {ok:false,code:"NOT_READY"};
    if(prior.homeScore===target.homeScore&&prior.awayScore===target.awayScore)return {ok:false,code:"INVALID_STATE",unchanged:true};
    return {ok:true,result:current,previousRevision:prior};
  }catch{return {ok:false,code:"PERSISTENCE_FAILED"}}
}

export class DrizzleResultRepository {
  public constructor(private readonly database: CampusHubDatabase = db) {}

  public async createResultInTransaction(
    transaction: ResultRepositoryTransactionDatabase,
    tenantId: string,
    input: CreateResultInput,
  ): Promise<ResultMutationResult> {
    const scores = scorePair(input.homeScore, input.awayScore);
    if (!isUuid(tenantId) || !isUuid(input.fixtureId) || scores === null) {
      return { ok: false, error: "PERSISTENCE_FAILED" };
    }

    try {
      const fixtureRows = await transaction
        .select()
        .from(fixtures)
        .where(and(eq(fixtures.tenantId, tenantId), eq(fixtures.id, input.fixtureId)))
        .for("update")
        .limit(1);
      const fixture = fixtureRows[0];
      if (fixture === undefined) {
        return { ok: false, error: "NOT_FOUND" };
      }
      if (fixture.state !== "completed") {
        return { ok: false, error: "NOT_READY" };
      }

      const existingRows = await transaction
        .select()
        .from(results)
        .where(and(eq(results.tenantId, tenantId), eq(results.fixtureId, input.fixtureId)))
        .for("update")
        .limit(1);
      if (existingRows[0] !== undefined) {
        return { ok: false, error: "INVALID_STATE" };
      }

      const rows = await transaction
        .insert(results)
        .values({
          tenantId,
          fixtureId: input.fixtureId,
          lifecycle: "draft",
          draftHomeScore: scores.homeScore,
          draftAwayScore: scores.awayScore,
          currentRevisionNumber: null,
          version: 1,
        })
        .returning();
      const result = rows[0] ? toResult(rows[0]) : null;
      return result === null
        ? { ok: false, error: "PERSISTENCE_FAILED" }
        : { ok: true, result };
    } catch {
      return { ok: false, error: "PERSISTENCE_FAILED" };
    }
  }

  public async findResultByIdForTenant(
    tenantId: string,
    resultId: string,
  ): Promise<Result | null> {
    if (!isUuid(tenantId) || !isUuid(resultId)) {
      return null;
    }
    const rows = await this.database
      .select()
      .from(results)
      .where(and(eq(results.tenantId, tenantId), eq(results.id, resultId)))
      .limit(1);
    return rows[0] ? toResult(rows[0]) : null;
  }

  public async listPublishedResultsForTenant(
    tenantId: string,
    options: ResultListOptions = {},
  ): Promise<readonly ResultListItem[]> {
    const items = await this.listResultItemsForTenant(tenantId, options, false);
    return items.flatMap((item) => {
      if (item.revision === null) return [];
      const publishedItem: ResultListItem = {
        ...item,
        revision: item.revision,
      };
      return [publishedItem];
    });
  }

  public async listManagedResultsForTenant(
    tenantId: string,
    options: ResultListOptions = {},
  ): Promise<readonly ManagedResultListItem[]> {
    return this.listResultItemsForTenant(tenantId, options, true);
  }

  private async listResultItemsForTenant(
    tenantId: string,
    options: ResultListOptions,
    includeDrafts: boolean,
  ): Promise<readonly ManagedResultListItem[]> {
    if (
      !isUuid(tenantId) ||
      (options.fixtureId !== undefined && !isUuid(options.fixtureId)) ||
      (options.teamId !== undefined && !isUuid(options.teamId))
    ) {
      return [];
    }

    const { query, clauses } = resultListQuery(
      this.database,
      tenantId,
      options,
      includeDrafts,
    );
    const rows = await query
      .where(and(...clauses))
      .orderBy(desc(results.updatedAt), desc(results.id))
      .limit(normalizedLimit(options.limit));

    return rows.flatMap((row) => {
      const item = toManagedResultListItem(row);
      return item === null ? [] : [item];
    });
  }

  /**
   * Each page reads the current published list. A correction can move a result
   * ahead of the current boundary, where it can be seen again by choosing
   * Latest results. Correcting the boundary result invalidates its cursor and
   * requires returning to Latest results.
   */
  public async listStudentResultPageForTenant(
    tenantId: string,
    options: ResultListOptions,
    boundary?: StudentResultBoundary,
  ): Promise<StudentResultPageResult> {
    if (
      !isUuid(tenantId) ||
      (options.fixtureId !== undefined && !isUuid(options.fixtureId)) ||
      (options.teamId !== undefined && !isUuid(options.teamId)) ||
      (boundary !== undefined &&
        (!isUuid(boundary.resultId) ||
          parseResultRevisionBoundary(boundary.version) === null))
    ) {
      return { ok: false, error: "PERSISTENCE_FAILED" };
    }

    try {
      return await this.database.transaction(
        async (transaction) => {
          if (boundary !== undefined) {
            const boundaryQuery = resultListQuery(
              transaction,
              tenantId,
              options,
              false,
            );
            const boundaryRows = await boundaryQuery.query
              .where(
                and(
                  ...boundaryQuery.clauses,
                  eq(results.id, boundary.resultId),
                  eq(results.version, boundary.version),
                ),
              )
              .limit(1);
            const boundaryItem = boundaryRows[0]
              ? toManagedResultListItem(boundaryRows[0])
              : null;
            if (
              boundaryItem === null ||
              boundaryItem.result.lifecycle !== "published" ||
              boundaryItem.revision === null
            ) {
              return { ok: false, error: "INVALID_CURSOR" };
            }
          }

          const { query, clauses } = resultListQuery(
            transaction,
            tenantId,
            options,
            false,
          );
          const pageClauses = [...clauses];
          if (boundary !== undefined) {
            pageClauses.push(sql`(${results.updatedAt}, ${results.id}) < (
              select ${results.updatedAt}, ${results.id}
              from ${results}
              where ${results.tenantId} = ${tenantId}
                and ${results.id} = ${boundary.resultId}
                and ${results.version} = ${boundary.version}
            )`);
          }
          const rows = await query
            .where(and(...pageClauses))
            .orderBy(desc(results.updatedAt), desc(results.id))
            .limit(51);
          const items = rows.map(toManagedResultListItem);
          if (
            items.some(
              (item) =>
                item === null ||
                item.revision === null ||
                item.result.lifecycle !== "published",
            )
          ) {
            return { ok: false, error: "PERSISTENCE_FAILED" };
          }
          const publishedItems = items as ResultListItem[];
          return {
            ok: true,
            items: publishedItems.slice(0, 50),
            nextBoundary:
              publishedItems.length === 51
                ? {
                    resultId: publishedItems[49]!.result.id,
                    version: publishedItems[49]!.result.version,
                  }
                : undefined,
          };
        },
        { isolationLevel: "repeatable read", accessMode: "read only" },
      );
    } catch {
      return { ok: false, error: "PERSISTENCE_FAILED" };
    }
  }

  public async listResultRevisionsForTenant(
    tenantId: string,
    resultId: string,
    limit = 50,
  ): Promise<ResultHistoryReadResult> {
    if (!isUuid(tenantId) || !isUuid(resultId)) {
      return { ok: false, error: "NOT_FOUND" };
    }
    const resultRows = await this.database
      .select({ lifecycle: results.lifecycle })
      .from(results)
      .where(and(eq(results.tenantId, tenantId), eq(results.id, resultId)))
      .limit(1);
    if (resultRows[0]?.lifecycle !== "published") {
      return { ok: false, error: "NOT_FOUND" };
    }
    const rows = await this.database
      .select()
      .from(resultRevisions)
      .where(
        and(eq(resultRevisions.tenantId, tenantId), eq(resultRevisions.resultId, resultId)),
      )
      .orderBy(desc(resultRevisions.revisionNumber))
      .limit(normalizedLimit(limit));
    const items = rows.flatMap((row) => {
      const revision = toRevision(row);
      return revision === null ? [] : [revision];
    }).reverse();
    return { ok: true, items };
  }

  public async listResultRevisionPageForTenant(
    tenantId: string,
    resultId: string,
    before?: unknown,
    limit: unknown = 50,
  ): Promise<ResultHistoryPageReadResult> {
    const parsedBefore =
      before === undefined ? undefined : parseResultRevisionBoundary(before);
    const parsedLimit = parseResultHistoryLimit(limit);
    if (
      !isUuid(tenantId) ||
      !isUuid(resultId) ||
      parsedBefore === null ||
      parsedLimit === null
    ) {
      return { ok: false, error: "PERSISTENCE_FAILED" };
    }

    const resultRows = await this.database
      .select({ lifecycle: results.lifecycle })
      .from(results)
      .where(and(eq(results.tenantId, tenantId), eq(results.id, resultId)))
      .limit(1);
    if (resultRows[0]?.lifecycle !== "published") {
      return { ok: false, error: "NOT_FOUND" };
    }

    const rows = await this.database
      .select()
      .from(resultRevisions)
      .where(
        and(
          eq(resultRevisions.tenantId, tenantId),
          eq(resultRevisions.resultId, resultId),
          parsedBefore === undefined
            ? undefined
            : lt(resultRevisions.revisionNumber, parsedBefore),
        ),
      )
      .orderBy(desc(resultRevisions.revisionNumber))
      .limit(parsedLimit + 1);

    const revisions = rows.map(toRevision);
    if (
      revisions.some((revision) => revision === null) ||
      revisions.some(
        (revision, index) =>
          revision !== null &&
          (index > 0 &&
            revisions[index - 1] !== null &&
            revision.revisionNumber >= revisions[index - 1]!.revisionNumber ||
            parsedBefore !== undefined && revision.revisionNumber >= parsedBefore),
      )
    ) {
      return { ok: false, error: "PERSISTENCE_FAILED" };
    }

    const validRevisions = revisions as ResultRevision[];
    const hasEarlier = validRevisions.length > parsedLimit;
    return {
      ok: true,
      items: validRevisions.slice(0, parsedLimit).reverse(),
      hasEarlier,
    };
  }

  public async updateDraftResultInTransaction(
    transaction: ResultRepositoryTransactionDatabase,
    tenantId: string,
    resultId: string,
    input: UpdateResultDraftInput,
  ): Promise<ResultMutationResult> {
    const scores = scorePair(input.homeScore, input.awayScore);
    if (
      !isUuid(tenantId) ||
      !isUuid(resultId) ||
      scores === null ||
      parseResultExpectedVersion(input.expectedVersion) === null
    ) {
      return { ok: false, error: "PERSISTENCE_FAILED" };
    }

    try {
      const fixture = await lockFixtureForResult(transaction, tenantId, resultId);
      if (fixture === null) {
        return { ok: false, error: "NOT_FOUND" };
      }
      if (fixture.state !== "completed") {
        return { ok: false, error: "NOT_READY" };
      }

      const rows = await transaction
        .select()
        .from(results)
        .where(and(eq(results.tenantId, tenantId), eq(results.id, resultId)))
        .for("update")
        .limit(1);
      const existing = rows[0] ? toResult(rows[0]) : null;
      if (existing === null) {
        return { ok: false, error: "NOT_FOUND" };
      }
      if (existing.version !== input.expectedVersion) {
        return { ok: false, error: "VERSION_CONFLICT" };
      }
      if (existing.lifecycle !== "draft") {
        return { ok: false, error: "INVALID_STATE" };
      }

      const updatedRows = await transaction
        .update(results)
        .set({
          draftHomeScore: scores.homeScore,
          draftAwayScore: scores.awayScore,
          version: sql`${results.version} + 1`,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(results.tenantId, tenantId),
            eq(results.id, resultId),
            eq(results.version, input.expectedVersion),
          ),
        )
        .returning();
      const result = updatedRows[0] ? toResult(updatedRows[0]) : null;
      return result === null
        ? { ok: false, error: "PERSISTENCE_FAILED" }
        : { ok: true, result };
    } catch {
      return { ok: false, error: "PERSISTENCE_FAILED" };
    }
  }

  public async publishResultInTransaction(
    transaction: ResultRepositoryTransactionDatabase,
    tenantId: string,
    resultId: string,
    input: { expectedVersion: number },
    actorMembershipId: string,
    occurredAt: Date,
  ): Promise<ResultMutationResult> {
    if (
      !isUuid(tenantId) ||
      !isUuid(resultId) ||
      !isUuid(actorMembershipId) ||
      parseResultExpectedVersion(input.expectedVersion) === null ||
      !(occurredAt instanceof Date) ||
      Number.isNaN(occurredAt.getTime())
    ) {
      return { ok: false, error: "PERSISTENCE_FAILED" };
    }

    try {
      const unlockedRows = await transaction
        .select({ fixtureId: results.fixtureId })
        .from(results)
        .where(and(eq(results.tenantId, tenantId), eq(results.id, resultId)))
        .limit(1);
      const unlocked = unlockedRows[0];
      if (unlocked === undefined) {
        return { ok: false, error: "NOT_FOUND" };
      }

      const fixtureRows = await transaction
        .select()
        .from(fixtures)
        .where(and(eq(fixtures.tenantId, tenantId), eq(fixtures.id, unlocked.fixtureId)))
        .for("update")
        .limit(1);
      const fixture = fixtureRows[0];
      if (fixture === undefined) {
        return { ok: false, error: "NOT_READY" };
      }

      const resultRows = await transaction
        .select()
        .from(results)
        .where(and(eq(results.tenantId, tenantId), eq(results.id, resultId)))
        .for("update")
        .limit(1);
      const existing = resultRows[0] ? toResult(resultRows[0]) : null;
      if (existing === null) {
        return { ok: false, error: "NOT_FOUND" };
      }
      if (existing.version !== input.expectedVersion) {
        return { ok: false, error: "VERSION_CONFLICT" };
      }
      if (existing.lifecycle !== "draft") {
        return { ok: false, error: "INVALID_STATE" };
      }
      if (fixture.state !== "completed") {
        return { ok: false, error: "NOT_READY" };
      }
      const scores = scorePair(existing.draftHomeScore, existing.draftAwayScore);
      if (scores === null) {
        return { ok: false, error: "NOT_READY" };
      }

      const revisionRows = await transaction
        .insert(resultRevisions)
        .values({
          tenantId,
          resultId,
          revisionNumber: 1,
          homeScore: scores.homeScore,
          awayScore: scores.awayScore,
          actorMembershipId,
          correctionReason: null,
          createdAt: occurredAt,
        })
        .returning();
      const revision = revisionRows[0] ? toRevision(revisionRows[0]) : null;
      if (revision === null) {
        return { ok: false, error: "PERSISTENCE_FAILED" };
      }

      const updatedRows = await transaction
        .update(results)
        .set({
          lifecycle: "published",
          draftHomeScore: null,
          draftAwayScore: null,
          currentRevisionNumber: 1,
          version: sql`${results.version} + 1`,
          updatedAt: occurredAt,
        })
        .where(
          and(
            eq(results.tenantId, tenantId),
            eq(results.id, resultId),
            eq(results.version, input.expectedVersion),
          ),
        )
        .returning();
      const result = updatedRows[0] ? toResult(updatedRows[0]) : null;
      return result === null
        ? { ok: false, error: "PERSISTENCE_FAILED" }
        : { ok: true, result, revision };
    } catch {
      return { ok: false, error: "PERSISTENCE_FAILED" };
    }
  }

  public async correctResultInTransaction(
    transaction: ResultRepositoryTransactionDatabase,
    tenantId: string,
    resultId: string,
    input: CorrectResultInput,
    actorMembershipId: string,
    occurredAt: Date,
  ): Promise<ResultMutationResult> {
    const scores = scorePair(input.homeScore, input.awayScore);
    const reason = parseResultReason(input.reason);
    if (
      !isUuid(tenantId) ||
      !isUuid(resultId) ||
      !isUuid(actorMembershipId) ||
      scores === null ||
      reason === null ||
      parseResultExpectedVersion(input.expectedVersion) === null ||
      !(occurredAt instanceof Date) ||
      Number.isNaN(occurredAt.getTime())
    ) {
      return { ok: false, error: "PERSISTENCE_FAILED" };
    }

    try {
      const fixture = await lockFixtureForResult(transaction, tenantId, resultId);
      if (fixture === null) {
        return { ok: false, error: "NOT_FOUND" };
      }
      if (fixture.state !== "completed") {
        return { ok: false, error: "NOT_READY" };
      }

      const resultRows = await transaction
        .select()
        .from(results)
        .where(and(eq(results.tenantId, tenantId), eq(results.id, resultId)))
        .for("update")
        .limit(1);
      const existing = resultRows[0] ? toResult(resultRows[0]) : null;
      if (existing === null) {
        return { ok: false, error: "NOT_FOUND" };
      }
      if (existing.version !== input.expectedVersion) {
        return { ok: false, error: "VERSION_CONFLICT" };
      }
      if (
        existing.lifecycle !== "published" ||
        existing.currentRevisionNumber === null
      ) {
        return { ok: false, error: "INVALID_STATE" };
      }

      const nextRevisionNumber = existing.currentRevisionNumber + 1;
      const revisionRows = await transaction
        .insert(resultRevisions)
        .values({
          tenantId,
          resultId,
          revisionNumber: nextRevisionNumber,
          homeScore: scores.homeScore,
          awayScore: scores.awayScore,
          actorMembershipId,
          correctionReason: reason,
          createdAt: occurredAt,
        })
        .returning();
      const revision = revisionRows[0] ? toRevision(revisionRows[0]) : null;
      if (revision === null) {
        return { ok: false, error: "PERSISTENCE_FAILED" };
      }

      const updatedRows = await transaction
        .update(results)
        .set({
          currentRevisionNumber: nextRevisionNumber,
          version: sql`${results.version} + 1`,
          updatedAt: occurredAt,
        })
        .where(
          and(
            eq(results.tenantId, tenantId),
            eq(results.id, resultId),
            eq(results.version, input.expectedVersion),
          ),
        )
        .returning();
      const result = updatedRows[0] ? toResult(updatedRows[0]) : null;
      return result === null
        ? { ok: false, error: "PERSISTENCE_FAILED" }
        : { ok: true, result, revision };
    } catch {
      return { ok: false, error: "PERSISTENCE_FAILED" };
    }
  }
}
