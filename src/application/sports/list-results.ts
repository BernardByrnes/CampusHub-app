import "server-only";

import { isResourceReadViewer } from "@/domain/authorization/resource-read-policy";
import type { TrustedRequestContext } from "@/domain/authorization/trusted-request-context";
import { isUuid } from "@/domain/identifiers/uuid";
import { parseMembershipLifecycle } from "@/domain/membership/membership";
import { parseTenantLifecycle, tenantHasFullFunctionality } from "@/domain/tenancy/tenant";
import {
  parseResultRevisionBoundary,
  parseResultHistoryLimit,
  type ResultRevision,
} from "@/domain/sports/results";
import type {
  DrizzleResultRepository,
  ResultListItem,
  StudentResultBoundary,
} from "@/server/repositories/result-repository";

export const RESULT_READ_DENIAL_CODES = [
  "INVALID_INPUT",
  "TENANT_UNAVAILABLE",
  "MEMBERSHIP_NOT_ELIGIBLE",
  "NOT_FOUND",
  "PERSISTENCE_FAILED",
] as const;
export type ResultReadDenialCode = (typeof RESULT_READ_DENIAL_CODES)[number];

export type StudentResultItem = Readonly<{
  resultId: string;
  fixtureId: string;
  sportName: string;
  competitionName: string;
  homeTeamName: string;
  awayTeamName: string;
  homeTeamId?: string;
  awayTeamId?: string;
  campusLabel: string;
  startsAt: Date;
  venue: string;
  homeScore: number;
  awayScore: number;
  revisionNumber: number;
  corrected: boolean;
  correctedAt: Date | null;
}>;

export type StudentResultHistoryItem = Readonly<{
  revisionNumber: number;
  homeScore: number;
  awayScore: number;
  correctionReason: string | null;
  createdAt: Date;
}>;

export type ResultReadResult =
  | Readonly<{ outcome: "READY"; items: readonly StudentResultItem[] }>
  | Readonly<{ outcome: "HISTORY"; items: readonly StudentResultHistoryItem[] }>
  | Readonly<{ outcome: "DENIED"; code: ResultReadDenialCode }>;

export type StudentResultHistoryPageReadResult =
  | Readonly<{
      outcome: "HISTORY_PAGE";
      items: readonly StudentResultHistoryItem[];
      hasEarlier: boolean;
      hasLatest: boolean;
    }>
  | Readonly<{ outcome: "DENIED"; code: ResultReadDenialCode }>;

export type StudentResultPageReadResult =
  | Readonly<{
      outcome: "READY";
      items: readonly StudentResultItem[];
      nextCursor?: string;
    }>
  | Readonly<{ outcome: "INVALID_CURSOR" }>
  | Readonly<{ outcome: "DENIED"; code: ResultReadDenialCode }>;

export type ListResultsInput = Readonly<{
  trustedContext: TrustedRequestContext;
  requestedTenantId: string;
  filters?: unknown;
}>;
export type ListStudentResultPageInput = ListResultsInput & Readonly<{
  cursor?: unknown;
}>;
export type ListResultHistoryInput = Readonly<{
  trustedContext: TrustedRequestContext;
  requestedTenantId: string;
  resultId: string;
  limit?: unknown;
}>;
export type ListResultHistoryPageInput = Readonly<{
  trustedContext: TrustedRequestContext;
  requestedTenantId: string;
  resultId: string;
  before?: unknown;
  limit?: unknown;
}>;

export type ResultReadServiceDependencies = Readonly<{
  results: Pick<
    DrizzleResultRepository,
    "listPublishedResultsForTenant" | "listResultRevisionsForTenant"
  > & Partial<
    Pick<
      DrizzleResultRepository,
      | "listResultRevisionPageForTenant"
      | "listStudentResultPageForTenant"
    >
  >;
}>;

const MEMBER_READ_LIFECYCLES: readonly string[] = [
  "unverified",
  "pending_review",
  "verified",
  "stale",
  "on_leave",
  "participation_suspended",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseName(value: unknown): string | undefined | null {
  if (value === undefined) return undefined;
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized.length === 0 ? undefined : normalized.length <= 120 ? normalized : null;
}

function parseFilters(value: unknown): { fixtureId?: string; sportName?: string; competitionName?: string; teamName?: string; teamId?: string; limit?: number } | null {
  if (value === undefined) return {};
  if (!isRecord(value)) return null;
  const allowed = ["sportName", "competitionName", "teamName", "teamId", "fixtureId", "limit"];
  if (Object.keys(value).some((key) => !allowed.includes(key))) return null;
  const sportName = parseName(value.sportName);
  const competitionName = parseName(value.competitionName);
  const teamName = parseName(value.teamName);
  const teamId = value.teamId === undefined ? undefined : isUuid(value.teamId) ? value.teamId.toLowerCase() : null;
  const fixtureId = value.fixtureId === undefined ? undefined : isUuid(value.fixtureId) ? value.fixtureId : null;
  const limit = parseResultHistoryLimit(value.limit);
  if (sportName === null || competitionName === null || teamName === null || teamId === null || fixtureId === null || limit === null) return null;
  return { sportName, competitionName, teamName, ...(teamId!==undefined?{teamId}:{}), fixtureId, limit };
}

function parseStudentResultCursor(
  value: unknown,
): StudentResultBoundary | null | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.length > 47) return null;
  const separator = value.indexOf(".");
  if (separator !== 36 || value.indexOf(".", separator + 1) !== -1) {
    return null;
  }
  const resultId = value.slice(0, separator);
  const version = parseResultRevisionBoundary(value.slice(separator + 1));
  return !isUuid(resultId) || version === null
    ? null
    : { resultId, version };
}

function encodeStudentResultCursor(boundary: StudentResultBoundary): string {
  return `${boundary.resultId}.${boundary.version}`;
}

function isTrustedContext(value: unknown): value is TrustedRequestContext {
  return isRecord(value) &&
    isResourceReadViewer({ kind: "membership", context: value }) &&
    isUuid(value.tenantId) &&
    isUuid(value.membershipId) &&
    parseTenantLifecycle(value.tenantStatus) !== null &&
    parseMembershipLifecycle(value.membershipStatus) !== null;
}

function denied(
  code: ResultReadDenialCode,
): Readonly<{ outcome: "DENIED"; code: ResultReadDenialCode }> {
  return { outcome: "DENIED", code };
}

function toStudentItem(item: ResultListItem): StudentResultItem {
  return {
    resultId: item.result.id,
    fixtureId: item.result.fixtureId,
    sportName: item.sportName,
    competitionName: item.competitionName,
    homeTeamName: item.homeTeamName,
    awayTeamName: item.awayTeamName,
    ...(isUuid(item.homeTeamId)&&isUuid(item.awayTeamId)&&item.homeTeamId!==item.awayTeamId?{homeTeamId:item.homeTeamId,awayTeamId:item.awayTeamId}:{}),
    campusLabel: item.campusLabel,
    startsAt: item.startsAt,
    venue: item.venue,
    homeScore: item.revision.homeScore,
    awayScore: item.revision.awayScore,
    revisionNumber: item.revision.revisionNumber,
    corrected: item.revision.revisionNumber > 1,
    correctedAt: item.revision.revisionNumber > 1 ? item.revision.createdAt : null,
  };
}

function toHistoryItem(revision: ResultRevision): StudentResultHistoryItem {
  return {
    revisionNumber: revision.revisionNumber,
    homeScore: revision.homeScore,
    awayScore: revision.awayScore,
    correctionReason: revision.correctionReason,
    createdAt: revision.createdAt,
  };
}

export class ListResultsService {
  public constructor(private readonly dependencies: ResultReadServiceDependencies) {}

  private validateContext(input: unknown): ResultReadDenialCode | null {
    if (!isRecord(input)) return "INVALID_INPUT";
    if (!isTrustedContext(input.trustedContext) || !isUuid(input.requestedTenantId) || input.trustedContext.tenantId !== input.requestedTenantId) return "INVALID_INPUT";
    if (!tenantHasFullFunctionality(input.trustedContext.tenantStatus)) return "TENANT_UNAVAILABLE";
    if (!MEMBER_READ_LIFECYCLES.includes(input.trustedContext.membershipStatus)) return "MEMBERSHIP_NOT_ELIGIBLE";
    return null;
  }

  public async listResults(input: ListResultsInput): Promise<ResultReadResult> {
    const error = this.validateContext(input);
    if (error !== null) return denied(error);
    const filters = parseFilters(input.filters);
    if (filters === null) return denied("INVALID_INPUT");
    try {
      const items = await this.dependencies.results.listPublishedResultsForTenant(input.requestedTenantId, filters);
      if(filters.teamId!==undefined&&items.some(item=>item.result.tenantId!==input.requestedTenantId||!isUuid(item.homeTeamId)||!isUuid(item.awayTeamId)||item.homeTeamId===item.awayTeamId||(item.homeTeamId!==filters.teamId&&item.awayTeamId!==filters.teamId)))return denied("PERSISTENCE_FAILED");
      return { outcome: "READY", items: items.map(toStudentItem) };
    } catch { return denied("PERSISTENCE_FAILED"); }
  }

  public async listStudentResultPage(
    input: ListStudentResultPageInput,
  ): Promise<StudentResultPageReadResult> {
    const error = this.validateContext(input);
    if (error !== null) return denied(error);
    const filters = parseFilters(input.filters);
    if (filters === null) return denied("INVALID_INPUT");

    const boundary = parseStudentResultCursor(input.cursor);
    if (boundary === null) return { outcome: "INVALID_CURSOR" };

    const readPage = this.dependencies.results.listStudentResultPageForTenant;
    if (readPage === undefined) return denied("PERSISTENCE_FAILED");

    try {
      const page = await readPage.call(
        this.dependencies.results,
        input.requestedTenantId,
        { ...filters, limit: 50 },
        boundary,
      );
      if (!page.ok) {
        return page.error === "INVALID_CURSOR"
          ? { outcome: "INVALID_CURSOR" }
          : denied("PERSISTENCE_FAILED");
      }
      if(filters.teamId!==undefined&&page.items.some(item=>item.result.tenantId!==input.requestedTenantId||!isUuid(item.homeTeamId)||!isUuid(item.awayTeamId)||item.homeTeamId===item.awayTeamId||(item.homeTeamId!==filters.teamId&&item.awayTeamId!==filters.teamId)))return denied("PERSISTENCE_FAILED");
      return {
        outcome: "READY",
        items: page.items.map(toStudentItem),
        nextCursor:
          page.nextBoundary === undefined
            ? undefined
            : encodeStudentResultCursor(page.nextBoundary),
      };
    } catch {
      return denied("PERSISTENCE_FAILED");
    }
  }

  public async listCorrectionHistory(input: ListResultHistoryInput): Promise<ResultReadResult> {
    const error = this.validateContext(input);
    if (error !== null) return denied(error);
    if (!isUuid(input.resultId)) return denied("INVALID_INPUT");
    const limit = parseResultHistoryLimit(input.limit);
    if (limit === null) return denied("INVALID_INPUT");
    try {
      const history = await this.dependencies.results.listResultRevisionsForTenant(input.requestedTenantId, input.resultId, limit);
      return history.ok
        ? { outcome: "HISTORY", items: history.items.map(toHistoryItem) }
        : denied(history.error);
    } catch { return denied("PERSISTENCE_FAILED"); }
  }

  public async listCorrectionHistoryPage(
    input: ListResultHistoryPageInput,
  ): Promise<StudentResultHistoryPageReadResult> {
    const error = this.validateContext(input);
    if (error !== null) return denied(error);
    if (!isUuid(input.resultId)) return denied("INVALID_INPUT");

    const before =
      input.before === undefined
        ? undefined
        : parseResultRevisionBoundary(input.before);
    const limit = parseResultHistoryLimit(input.limit);
    if (
      (input.before !== undefined && before === null) ||
      limit === null
    ) {
      return denied("INVALID_INPUT");
    }

    const readPage =
      this.dependencies.results.listResultRevisionPageForTenant;
    if (readPage === undefined) return denied("PERSISTENCE_FAILED");

    try {
      const history = await readPage.call(
        this.dependencies.results,
        input.requestedTenantId,
        input.resultId,
        before,
        limit,
      );
      return history.ok
        ? {
            outcome: "HISTORY_PAGE",
            items: history.items.map(toHistoryItem),
            hasEarlier: history.hasEarlier,
            hasLatest: before !== undefined,
          }
        : denied(history.error);
    } catch {
      return denied("PERSISTENCE_FAILED");
    }
  }
}
