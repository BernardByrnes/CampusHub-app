import "server-only";

import { and, desc, eq, gt, gte, isNull, isNotNull, lt, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { EnvironmentAuditIntegrityKeyProvider } from "@/domain/audit/audit-integrity-key-provider";
import { CAPABILITIES } from "@/domain/authorization/capability";
import type { CapabilityAuthorizationRequest } from "@/domain/authorization/capability-authorization";
import { isUuid } from "@/domain/identifiers/uuid";
import { parseResultDraftCommand, parseResultExpectedVersion, parseResultScore, RESULT_REVISION_NUMBER_MAX } from "@/domain/sports/results";
import { isValidTenantSlug } from "@/domain/tenancy/tenant";
import { readCurrentMfaSession } from "@/server/auth/auth";
import { DrizzleAuditEventRepository } from "@/server/repositories/audit-event-repository";
import { PostgresAuthorizedResultDraftExecutor } from "@/server/authorization/postgres-authorized-sports";
import { PostgresPrivilegedMutationAuthority } from "@/server/authorization/postgres-privileged-mutation-authority";
import { createRequestContextResolver } from "@/server/context/create-request-context-resolver";
import { db, type CampusHubDatabase } from "@/server/db/client";
import { campuses, competitions, fixtures, results, sports, teams, tenants } from "@/server/db/schema";
import { isSportsDraftEngineeringWorkspace } from "./result-draft-engineering-workspace";

const PAGE_LIMIT = 50;

type Selection = { kind: "list"; afterFixtureId?: string } |
  { kind: "create"; fixtureId: string } | { kind: "edit"; resultId: string };
type FixtureContext = Readonly<{
  fixtureId: string; sportName: string; competitionName: string; homeTeamName: string;
  awayTeamName: string; campusLabel: string; startsAt: Date;
}>;
export type PublisherResultDraftItem = FixtureContext & (
  Readonly<{ kind: "create" }> |
  Readonly<{ kind: "edit"; resultId: string; version: number; homeScore: number; awayScore: number }>
);
type TenantLabel = Readonly<{ tenantDisplayName: string; tenantTimezone: string }>;
export type PublisherResultDraftRead =
  | Readonly<{ status: "DENIED" | "NOT_FOUND" }>
  | (TenantLabel & Readonly<{ status: "LIST"; items: PublisherResultDraftItem[]; nextAfterFixtureId: string | null }>)
  | (TenantLabel & Readonly<{ status: "FOUND"; fixture: PublisherResultDraftItem }>);

function parseSelection(input: unknown): Selection | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
  const x = input as Record<string, unknown>;
  if (!Object.hasOwn(x, "kind")) return null;
  if (x.kind === "list") {
    if (Object.keys(x).length === 1) return { kind: "list" };
    if (Object.keys(x).length === 2 && Object.hasOwn(x, "afterFixtureId") && isUuid(x.afterFixtureId)) return { kind: "list", afterFixtureId: x.afterFixtureId };
  }
  if (x.kind === "create" && Object.keys(x).length === 2 && Object.hasOwn(x, "fixtureId") && isUuid(x.fixtureId))
    return { kind: "create", fixtureId: x.fixtureId };
  if (x.kind === "edit" && Object.keys(x).length === 2 && Object.hasOwn(x, "resultId") && isUuid(x.resultId))
    return { kind: "edit", resultId: x.resultId };
  return null;
}

async function resolveContext(headers: Headers, tenantSlug: string) {
  if (!isSportsDraftEngineeringWorkspace() || !isValidTenantSlug(tenantSlug)) return null;
  const reference = await readCurrentMfaSession(headers);
  if (!reference) return null;
  const resolved = await createRequestContextResolver().resolve({ identitySubjectId: reference.identitySubjectId }, { slug: tenantSlug });
  if (!resolved.resolved) return null;
  const context = resolved.context;
  if (context.identitySubjectId !== reference.identitySubjectId || context.tenantStatus !== "active" || context.membershipStatus !== "verified") return null;
  const request: CapabilityAuthorizationRequest = {
    actor: { identitySubjectId: context.identitySubjectId, tenantId: context.tenantId, membershipId: context.membershipId },
    context: { tenantStatus: context.tenantStatus, membershipStatus: context.membershipStatus, assuranceLevel: context.assuranceLevel },
    capability: CAPABILITIES.SPORT_MANAGE, scope: { tenantId: context.tenantId, module: "sports", resource: "result" },
  };
  return { reference, request, tenantId: context.tenantId };
}

function eligibleFixtures(tx: Pick<CampusHubDatabase, "select">, tenantId: string) {
  const home = alias(teams, "score_draft_home_team");
  const away = alias(teams, "score_draft_away_team");
  // Join ALL Results first. Filtering only drafts in the join would present
  // a published Result as an eligible Fixture with no Result.
  const eligible = and(eq(fixtures.tenantId, tenantId), eq(fixtures.state, "completed"),
    or(isNull(results.id), and(eq(results.lifecycle, "draft"), isNull(results.currentRevisionNumber),
      isNotNull(results.draftHomeScore), isNotNull(results.draftAwayScore),
      gte(results.draftHomeScore, 0), gte(results.draftAwayScore, 0),
      gt(results.version, 0), lt(results.version, RESULT_REVISION_NUMBER_MAX))));
  const query = tx.select({
    fixtureId: fixtures.id, sportName: sports.name, competitionName: competitions.name,
    homeTeamName: home.name, awayTeamName: away.name, campusLabel: campuses.label,
    startsAt: fixtures.startsAt,
    // Kept internal, only used for the PostgreSQL cursor. Never truncate its
    // microseconds through a JavaScript Date or send it to the client.
    startKey: sql<string>`${fixtures.startsAt}::text`,
    resultId: results.id, version: results.version, homeScore: results.draftHomeScore, awayScore: results.draftAwayScore,
  }).from(fixtures)
    .innerJoin(competitions, and(eq(competitions.tenantId, fixtures.tenantId), eq(competitions.id, fixtures.competitionId)))
    .innerJoin(sports, and(eq(sports.tenantId, competitions.tenantId), eq(sports.id, competitions.sportId)))
    .innerJoin(home, and(eq(home.tenantId, fixtures.tenantId), eq(home.id, fixtures.homeTeamId)))
    .innerJoin(away, and(eq(away.tenantId, fixtures.tenantId), eq(away.id, fixtures.awayTeamId)))
    .innerJoin(campuses, and(eq(campuses.tenantId, fixtures.tenantId), eq(campuses.id, fixtures.campusId)))
    .leftJoin(results, and(eq(results.tenantId, fixtures.tenantId), eq(results.fixtureId, fixtures.id)));
  return { query, eligible };
}

type FixtureProjection = Awaited<ReturnType<ReturnType<typeof eligibleFixtures>["query"]["limit"]>>[number];

function toItem(row: FixtureProjection): PublisherResultDraftItem | null {
  if (!isUuid(row.fixtureId) || !(row.startsAt instanceof Date) || !Number.isFinite(row.startsAt.getTime()) ||
      [row.sportName, row.competitionName, row.homeTeamName, row.awayTeamName, row.campusLabel].some(value => typeof value !== "string" || !value.trim())) return null;
  const core = { fixtureId: row.fixtureId, sportName: row.sportName, competitionName: row.competitionName,
    homeTeamName: row.homeTeamName, awayTeamName: row.awayTeamName, campusLabel: row.campusLabel, startsAt: row.startsAt };
  if (row.resultId === null) return row.version === null && row.homeScore === null && row.awayScore === null ? { ...core, kind: "create" } : null;
  const version = parseResultExpectedVersion(row.version), homeScore = parseResultScore(row.homeScore), awayScore = parseResultScore(row.awayScore);
  return isUuid(row.resultId) && version !== null && version < RESULT_REVISION_NUMBER_MAX && homeScore !== null && awayScore !== null
    ? { ...core, kind: "edit", resultId: row.resultId, version, homeScore, awayScore } : null;
}

/** Private scoped read: never exposes published revisions or actor/authority identities. */
export async function readPublisherResultDrafts(headers: Headers, tenantSlug: string, selectionInput: unknown): Promise<PublisherResultDraftRead> {
  try {
    const selection = parseSelection(selectionInput);
    if (!selection) return { status: "DENIED" };
    const context = await resolveContext(headers, tenantSlug);
    if (!context) return { status: "DENIED" };
    return await db.transaction(async tx => {
      const outcome = await new PostgresPrivilegedMutationAuthority().run<PublisherResultDraftRead>(tx, {
        request: context.request, capability: CAPABILITIES.SPORT_MANAGE, moduleScope: "sports", resource: "result",
        mfaSessionReference: context.reference, prepareResource: async () => true,
        guardedMutation: async () => {
          const [tenant] = await tx.select({ id: tenants.id, displayName: tenants.displayName, timezone: tenants.timezone })
            .from(tenants).where(eq(tenants.id, context.tenantId)).limit(1);
          if (!tenant || tenant.id !== context.tenantId || !tenant.displayName.trim()) return { status: "DENIED" };
          // Validate timezone before it can reach any formatter.
          new Intl.DateTimeFormat("en-GB", { timeZone: tenant.timezone });
          const info = { tenantDisplayName: tenant.displayName, tenantTimezone: tenant.timezone };
          const { query, eligible } = eligibleFixtures(tx, context.tenantId);
          if (selection.kind !== "list") {
            const target = selection.kind === "create" ? and(eq(fixtures.id, selection.fixtureId), isNull(results.id)) : eq(results.id, selection.resultId);
            const rows = await query.where(and(eligible, target)).limit(1);
            const fixture = rows.length === 1 && rows[0] ? toItem(rows[0]) : null;
            if (!fixture || fixture.kind !== selection.kind) return { status: "NOT_FOUND" };
            return { status: "FOUND", ...info, fixture };
          }
          let older;
          if (selection.afterFixtureId !== undefined) {
            const cursor = eligibleFixtures(tx, context.tenantId);
            const rows = await cursor.query.where(and(cursor.eligible, eq(fixtures.id, selection.afterFixtureId))).limit(1);
            if (rows.length !== 1 || !rows[0] || !toItem(rows[0]) || typeof rows[0].startKey !== "string") return { status: "NOT_FOUND" };
            older = sql`(${fixtures.startsAt}, ${fixtures.id}) < (${rows[0].startKey}::timestamptz, ${rows[0].fixtureId}::uuid)`;
          }
          const rows = await query.where(and(eligible, older)).orderBy(desc(fixtures.startsAt), desc(fixtures.id)).limit(PAGE_LIMIT + 1);
          const items = rows.slice(0, PAGE_LIMIT).map(toItem);
          if (items.some(item => item === null)) return { status: "DENIED" };
          return { status: "LIST", ...info, items: items as PublisherResultDraftItem[],
            nextAfterFixtureId: rows.length > PAGE_LIMIT ? items[PAGE_LIMIT - 1]!.fixtureId : null };
        },
      });
      return outcome.ok ? outcome.value : { status: "DENIED" };
    });
  } catch { return { status: "DENIED" }; }
}

/** The existing prepared executor owns resource locks, final DB clock, actual
 * default audit verifier and atomic A6. This wrapper cannot grant or publish. */
export async function savePublisherResultDraft(headers: Headers, tenantSlug: string, commandInput: unknown) {
  try {
    const context = await resolveContext(headers, tenantSlug);
    if (!context) return { outcome: "DENIED" as const, code: "PERMISSION_DENIED" as const };
    const command = parseResultDraftCommand(commandInput);
    if (!command) return { outcome: "DENIED" as const, code: "NOT_READY" as const };
    const result = await new PostgresAuthorizedResultDraftExecutor(db, new DrizzleAuditEventRepository({ database: db, keyProvider: new EnvironmentAuditIntegrityKeyProvider() })).saveDraft(
      context.request, context.tenantId, command, context.reference);
    return result.outcome === "SAVED" ? { outcome: "SAVED" as const, id: result.result.id, version: result.result.version } : result;
  } catch { return { outcome: "DENIED" as const, code: "PERSISTENCE_FAILED" as const }; }
}
