import { randomUUID } from "node:crypto";

import { loadEnvConfig } from "@next/env";
import { and, eq, sql } from "drizzle-orm";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { beforeAll, afterAll, describe, expect, it } from "vitest";

import { DrizzleAuditEventRepository } from "@/server/repositories/audit-event-repository";
import { DrizzleCompetitionRepository } from "@/server/repositories/competition-repository";
import { DrizzleFixtureRepository } from "@/server/repositories/fixture-repository";
import { DrizzleTeamRepository } from "@/server/repositories/team-repository";
import { StaticAuditIntegrityKeyProvider } from "@/domain/audit/audit-integrity-key-provider";
import type { FixtureAuditEventType } from "@/domain/audit/audit-event";
import {
  auditEvents,
  campuses,
  competitions,
  fixtures,
  memberships,
  sports,
  teams,
  tenants,
} from "@/server/db/schema";

if (process.env.CAMPUSHUB_DB_INTEGRATION !== "1") {
  throw new Error(
    "Real database integration is opt-in. Set CAMPUSHUB_DB_INTEGRATION=1.",
  );
}

loadEnvConfig(process.cwd());

const configuredDatabaseUrl = process.env.DATABASE_URL;
if (typeof configuredDatabaseUrl !== "string" || configuredDatabaseUrl.trim().length === 0) {
  throw new Error("DATABASE_URL was not loaded for integration tests.");
}

const runPrefix = "campushub-fixtures-" + Date.now().toString(36) + "-" + randomUUID().slice(0, 8);
const auditKey = new Uint8Array(Buffer.from("campushub-fixture-integration-audit-key"));
let sequence = 0;
let database: ReturnType<typeof drizzle> | undefined;
let pool: Pool | undefined;

function getDatabase(): ReturnType<typeof drizzle> {
  if (database === undefined) throw new Error("Fixture integration database was not initialized.");
  return database;
}

function nextSlug(label: string): string {
  sequence += 1;
  return `${runPrefix}-${label}-${sequence}`;
}

function postgresCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  const candidate = error as { code?: unknown; cause?: unknown };
  return typeof candidate.code === "string" ? candidate.code : postgresCode(candidate.cause);
}

async function expectPostgresCode(operation: () => Promise<unknown>, expected: string): Promise<void> {
  let caught: unknown;
  try { await operation(); } catch (error) { caught = error; }
  expect(caught).toBeDefined();
  expect(postgresCode(caught)).toBe(expected);
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

async function createTenant(): Promise<string> {
  const rows = await getDatabase().insert(tenants).values({
    slug: nextSlug("tenant"),
    displayName: "Fixture integration Tenant",
    status: "active",
    timezone: "Africa/Kampala",
  }).returning({ id: tenants.id });
  if (rows[0] === undefined) throw new Error("Fixture Tenant insert returned no row.");
  return rows[0].id;
}

async function createCampus(tenantId: string): Promise<string> {
  const rows = await getDatabase().insert(campuses).values({
    tenantId, label: "Fixture integration Campus", status: "active",
  }).returning({ id: campuses.id });
  if (rows[0] === undefined) throw new Error("Fixture Campus insert returned no row.");
  return rows[0].id;
}

async function createMembership(tenantId: string): Promise<string> {
  const rows = await getDatabase().insert(memberships).values({
    tenantId, identitySubjectId: nextSlug("identity"), assuranceLevel: "L2", lifecycle: "verified",
  }).returning({ id: memberships.id });
  if (rows[0] === undefined) throw new Error("Fixture Membership insert returned no row.");
  return rows[0].id;
}

async function createSport(tenantId: string): Promise<string> {
  const rows = await getDatabase().insert(sports).values({ tenantId, name: nextSlug("sport") }).returning({ id: sports.id });
  if (rows[0] === undefined) throw new Error("Fixture Sport insert returned no row.");
  return rows[0].id;
}

async function createCompetition(tenantId: string, sportId: string, campusId: string): Promise<string> {
  const rows = await getDatabase().insert(competitions).values({
    tenantId, sportId, name: nextSlug("competition"), seasonLabel: "2026", campusId, tableMode: "none",
  }).returning({ id: competitions.id });
  if (rows[0] === undefined) throw new Error("Fixture Competition insert returned no row.");
  return rows[0].id;
}

async function createTeam(tenantId: string, sportId: string, label: string): Promise<string> {
  const rows = await getDatabase().insert(teams).values({
    tenantId, sportId, name: nextSlug(label), affiliationLabel: null,
  }).returning({ id: teams.id });
  if (rows[0] === undefined) throw new Error("Fixture Team insert returned no row.");
  return rows[0].id;
}

async function createFixtureGraph() {
  const tenantId = await createTenant();
  const campusId = await createCampus(tenantId);
  const membershipId = await createMembership(tenantId);
  const sportId = await createSport(tenantId);
  const competitionId = await createCompetition(tenantId, sportId, campusId);
  const homeTeamId = await createTeam(tenantId, sportId, "home");
  const awayTeamId = await createTeam(tenantId, sportId, "away");
  return { tenantId, campusId, membershipId, sportId, competitionId, homeTeamId, awayTeamId };
}

function auditRepository() {
  return new DrizzleAuditEventRepository({
    database: getDatabase() as never,
    keyProvider: new StaticAuditIntegrityKeyProvider(1, new Map([[1, auditKey]])),
    eventIdFactory: randomUUID,
  });
}

async function appendAudit(
  graph: Awaited<ReturnType<typeof createFixtureGraph>>,
  fixture: { id: string; version: number; state: "scheduled" | "postponed" | "cancelled" | "completed" | "abandoned"; startsAt: Date; venue: string; reason: string | null; },
  action: "created" | "changed" | "postponed" | "cancelled" | "completed" | "abandoned",
) {
  await getDatabase().transaction((transaction) => auditRepository().appendFixtureMutationInTransaction(transaction, {
    tenantId: graph.tenantId,
    actorMembershipId: graph.membershipId,
    resourceType: "fixture",
    resourceId: fixture.id,
    resourceVersion: fixture.version,
    occurredAt: fixture.startsAt,
    eventType: `fixture.${action}` as FixtureAuditEventType,
    eventFacts: {
      action,
      state: fixture.state,
      version: fixture.version,
      competitionId: graph.competitionId,
      homeTeamId: graph.homeTeamId,
      awayTeamId: graph.awayTeamId,
      campusId: graph.campusId,
      startsAt: fixture.startsAt.toISOString(),
      venue: fixture.venue,
      reason: fixture.reason,
    },
  }));
}

beforeAll(async () => {
  pool = new Pool({ connectionString: configuredDatabaseUrl });
  database = drizzle({ client: pool });
  await pool.query("select 1");
});

afterAll(async () => { await pool?.end(); });

describe("real PostgreSQL Tenant-owned Fixture structure", () => {
  it("persists, lists, filters, and isolates Fixture rows", async () => {
    const graph = await createFixtureGraph();
    const otherTenantId = await createTenant();
    const otherCampusId = await createCampus(otherTenantId);
    const otherSportId = await createSport(otherTenantId);
    const otherCompetitionId = await createCompetition(otherTenantId, otherSportId, otherCampusId);
    const otherHome = await createTeam(otherTenantId, otherSportId, "other-home");
    const otherAway = await createTeam(otherTenantId, otherSportId, "other-away");
    const repository = new DrizzleFixtureRepository(getDatabase() as never);
    const created = await getDatabase().transaction((transaction) => repository.createFixtureInTransaction(transaction, graph.tenantId, {
      competitionId: graph.competitionId,
      homeTeamId: graph.homeTeamId,
      awayTeamId: graph.awayTeamId,
      campusId: graph.campusId,
      startsAt: new Date("2026-10-01T12:00:00.000Z"),
      venue: "Main pitch",
    }));
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await appendAudit(graph, created.fixture, "created");
    const auditRows = await getDatabase()
      .select({
        eventType: auditEvents.eventType,
        resourceType: auditEvents.resourceType,
        resourceId: auditEvents.resourceId,
        sequence: auditEvents.sequence,
        previousHash: auditEvents.previousHash,
        currentHash: auditEvents.currentHash,
      })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.tenantId, graph.tenantId),
          eq(auditEvents.resourceId, created.fixture.id),
        ),
      )
      .limit(1);
    expect(auditRows).toHaveLength(1);
    expect(auditRows[0]).toMatchObject({
      eventType: "fixture.created",
      resourceType: "fixture",
      resourceId: created.fixture.id,
      sequence: expect.any(Number),
      previousHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      currentHash: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    const foreign = await getDatabase().transaction((transaction) => repository.createFixtureInTransaction(transaction, otherTenantId, {
      competitionId: otherCompetitionId, homeTeamId: otherHome, awayTeamId: otherAway, campusId: otherCampusId,
      startsAt: new Date("2026-10-02T12:00:00.000Z"), venue: "Away pitch",
    }));
    expect(foreign.ok).toBe(true);
    expect(await repository.findFixtureByIdForTenant(otherTenantId, created.fixture.id)).toBeNull();
    const list = await repository.listFixturesForTenant(graph.tenantId, { sportName: "", limit: 10 });
    expect(list).toEqual([]);
    const filtered = await repository.listFixturesForTenant(graph.tenantId, { sportId: graph.sportId, teamId: graph.homeTeamId, limit: 10 });
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.fixture.id).toBe(created.fixture.id);
  });

  it("enforces relational invariants and rejects inactive dependencies", async () => {
    const graph = await createFixtureGraph();
    const foreignTenant = await createTenant();
    const foreignCampus = await createCampus(foreignTenant);
    const foreignSport = await createSport(foreignTenant);
    const foreignCompetition = await createCompetition(foreignTenant, foreignSport, foreignCampus);
    const foreignHome = await createTeam(foreignTenant, foreignSport, "foreign-home");
    const foreignAway = await createTeam(foreignTenant, foreignSport, "foreign-away");
    const repository = new DrizzleFixtureRepository(getDatabase() as never);
    await expect(getDatabase().transaction((transaction) => repository.createFixtureInTransaction(transaction, graph.tenantId, {
      competitionId: foreignCompetition, homeTeamId: graph.homeTeamId, awayTeamId: graph.awayTeamId, campusId: graph.campusId,
      startsAt: new Date("2026-10-03T12:00:00.000Z"), venue: "Main pitch",
    }))).resolves.toEqual({ ok: false, error: "NOT_READY" });
    await expect(getDatabase().transaction((transaction) => repository.createFixtureInTransaction(transaction, graph.tenantId, {
      competitionId: graph.competitionId, homeTeamId: foreignHome, awayTeamId: foreignAway, campusId: graph.campusId,
      startsAt: new Date("2026-10-03T12:00:00.000Z"), venue: "Main pitch",
    }))).resolves.toEqual({ ok: false, error: "NOT_READY" });
    await expectPostgresCode(() => getDatabase().insert(fixtures).values({
      tenantId: graph.tenantId, competitionId: foreignCompetition, homeTeamId: graph.homeTeamId, awayTeamId: graph.awayTeamId,
      campusId: graph.campusId, startsAt: new Date("2026-10-03T12:00:00.000Z"), venue: "Main pitch",
    }), "23503");
    await expectPostgresCode(() => getDatabase().insert(fixtures).values({
      tenantId: graph.tenantId, competitionId: graph.competitionId, homeTeamId: graph.homeTeamId, awayTeamId: graph.homeTeamId,
      campusId: graph.campusId, startsAt: new Date("2026-10-03T12:00:00.000Z"), venue: "Main pitch",
    }), "23514");
    await getDatabase().update(sports).set({ status: "inactive" }).where(sql`${sports.id} = ${graph.sportId}`);
    await expect(getDatabase().transaction((transaction) => repository.createFixtureInTransaction(transaction, graph.tenantId, {
      competitionId: graph.competitionId, homeTeamId: graph.homeTeamId, awayTeamId: graph.awayTeamId, campusId: graph.campusId,
      startsAt: new Date("2026-10-03T12:00:00.000Z"), venue: "Main pitch",
    }))).resolves.toEqual({ ok: false, error: "NOT_READY" });
  });

  it("protects referenced parent structure while preserving safe edits and deactivation", async () => {
    const graph = await createFixtureGraph();
    const replacementSportId = await createSport(graph.tenantId);
    const replacementCampusId = await createCampus(graph.tenantId);
    const fixtureRepository = new DrizzleFixtureRepository(getDatabase() as never);
    const competitionRepository = new DrizzleCompetitionRepository(getDatabase() as never);
    const teamRepository = new DrizzleTeamRepository(getDatabase() as never);
    const created = await getDatabase().transaction((transaction) => fixtureRepository.createFixtureInTransaction(transaction, graph.tenantId, {
      competitionId: graph.competitionId,
      homeTeamId: graph.homeTeamId,
      awayTeamId: graph.awayTeamId,
      campusId: graph.campusId,
      startsAt: new Date("2026-12-01T12:00:00.000Z"),
      venue: "Main pitch",
    }));
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    await expect(getDatabase().transaction((transaction) => competitionRepository.updateCompetitionInTransaction(transaction, graph.tenantId, graph.competitionId, {
      sportId: replacementSportId,
      name: "Changed Sport",
      seasonLabel: "2026",
      campusId: graph.campusId,
      tableMode: "none",
      expectedVersion: 1,
    }))).resolves.toEqual({ ok: false, error: "INVALID_STATE" });
    await expect(getDatabase().transaction((transaction) => competitionRepository.updateCompetitionInTransaction(transaction, graph.tenantId, graph.competitionId, {
      sportId: graph.sportId,
      name: "Changed Campus",
      seasonLabel: "2026",
      campusId: replacementCampusId,
      tableMode: "none",
      expectedVersion: 1,
    }))).resolves.toEqual({ ok: false, error: "INVALID_STATE" });
    await expect(getDatabase().transaction((transaction) => teamRepository.updateTeamInTransaction(transaction, graph.tenantId, graph.homeTeamId, {
      sportId: replacementSportId,
      name: "Changed Sport Team",
      affiliationLabel: null,
      expectedVersion: 1,
    }))).resolves.toEqual({ ok: false, error: "INVALID_STATE" });

    const renamedCompetition = await getDatabase().transaction((transaction) => competitionRepository.updateCompetitionInTransaction(transaction, graph.tenantId, graph.competitionId, {
      sportId: graph.sportId,
      name: "Renamed Competition",
      seasonLabel: "2026",
      campusId: graph.campusId,
      tableMode: "none",
      expectedVersion: 1,
    }));
    expect(renamedCompetition).toMatchObject({ ok: true, competition: { version: 2, name: "Renamed Competition" } });
    const renamedTeam = await getDatabase().transaction((transaction) => teamRepository.updateTeamInTransaction(transaction, graph.tenantId, graph.homeTeamId, {
      sportId: graph.sportId,
      name: "Renamed Team",
      affiliationLabel: "Updated affiliation",
      expectedVersion: 1,
    }));
    expect(renamedTeam).toMatchObject({ ok: true, team: { version: 2, name: "Renamed Team", affiliationLabel: "Updated affiliation" } });
    await expect(getDatabase().transaction((transaction) => competitionRepository.deactivateCompetitionInTransaction(transaction, graph.tenantId, graph.competitionId, 2))).resolves.toMatchObject({ ok: true, competition: { status: "inactive", version: 3 } });
    await expect(getDatabase().transaction((transaction) => teamRepository.deactivateTeamInTransaction(transaction, graph.tenantId, graph.homeTeamId, 2))).resolves.toMatchObject({ ok: true, team: { status: "inactive", version: 3 } });

    const unreferencedCompetitionId = await createCompetition(graph.tenantId, graph.sportId, graph.campusId);
    await expect(getDatabase().transaction((transaction) => competitionRepository.updateCompetitionInTransaction(transaction, graph.tenantId, unreferencedCompetitionId, {
      sportId: replacementSportId,
      name: "Reassigned Competition",
      seasonLabel: "2026",
      campusId: replacementCampusId,
      tableMode: "none",
      expectedVersion: 1,
    }))).resolves.toMatchObject({ ok: true, competition: { sportId: replacementSportId, campusId: replacementCampusId, version: 2 } });
    const unreferencedTeamId = await createTeam(graph.tenantId, graph.sportId, "unreferenced");
    await expect(getDatabase().transaction((transaction) => teamRepository.updateTeamInTransaction(transaction, graph.tenantId, unreferencedTeamId, {
      sportId: replacementSportId,
      name: "Reassigned Team",
      affiliationLabel: null,
      expectedVersion: 1,
    }))).resolves.toMatchObject({ ok: true, team: { sportId: replacementSportId, version: 2 } });
  });

  it("serializes Fixture creation with a Competition structural edit in both orders", async () => {
    const createFirstGraph = await createFixtureGraph();
    const createFirstReplacementSportId = await createSport(createFirstGraph.tenantId);
    const fixtureRepository = new DrizzleFixtureRepository(getDatabase() as never);
    const competitionRepository = new DrizzleCompetitionRepository(getDatabase() as never);
    const createLockHeld = deferred<void>();
    const releaseCreate = deferred<void>();
    const createFirst = getDatabase().transaction(async (transaction) => {
      await transaction.select({ id: competitions.id }).from(competitions).where(and(eq(competitions.tenantId, createFirstGraph.tenantId), eq(competitions.id, createFirstGraph.competitionId))).for("update").limit(1);
      createLockHeld.resolve();
      await releaseCreate.promise;
      return fixtureRepository.createFixtureInTransaction(transaction, createFirstGraph.tenantId, {
        competitionId: createFirstGraph.competitionId,
        homeTeamId: createFirstGraph.homeTeamId,
        awayTeamId: createFirstGraph.awayTeamId,
        campusId: createFirstGraph.campusId,
        startsAt: new Date("2027-01-01T12:00:00.000Z"),
        venue: "Main pitch",
      });
    });
    await createLockHeld.promise;
    const editAfterCreate = getDatabase().transaction((transaction) => competitionRepository.updateCompetitionInTransaction(transaction, createFirstGraph.tenantId, createFirstGraph.competitionId, {
      sportId: createFirstReplacementSportId,
      name: "Edit after Fixture",
      seasonLabel: "2026",
      campusId: createFirstGraph.campusId,
      tableMode: "none",
      expectedVersion: 1,
    }));
    releaseCreate.resolve();
    const [createdFirst, editedAfter] = await Promise.all([createFirst, editAfterCreate]);
    expect(createdFirst).toMatchObject({ ok: true, fixture: { version: 1 } });
    expect(editedAfter).toEqual({ ok: false, error: "INVALID_STATE" });

    const editFirstGraph = await createFixtureGraph();
    const editFirstReplacementSportId = await createSport(editFirstGraph.tenantId);
    const editLockHeld = deferred<void>();
    const releaseEdit = deferred<void>();
    const editFirst = getDatabase().transaction(async (transaction) => {
      await transaction.select({ id: competitions.id }).from(competitions).where(and(eq(competitions.tenantId, editFirstGraph.tenantId), eq(competitions.id, editFirstGraph.competitionId))).for("update").limit(1);
      editLockHeld.resolve();
      await releaseEdit.promise;
      return competitionRepository.updateCompetitionInTransaction(transaction, editFirstGraph.tenantId, editFirstGraph.competitionId, {
        sportId: editFirstReplacementSportId,
        name: "Edit before Fixture",
        seasonLabel: "2026",
        campusId: editFirstGraph.campusId,
        tableMode: "none",
        expectedVersion: 1,
      });
    });
    await editLockHeld.promise;
    const createAfterEdit = getDatabase().transaction((transaction) => fixtureRepository.createFixtureInTransaction(transaction, editFirstGraph.tenantId, {
      competitionId: editFirstGraph.competitionId,
      homeTeamId: editFirstGraph.homeTeamId,
      awayTeamId: editFirstGraph.awayTeamId,
      campusId: editFirstGraph.campusId,
      startsAt: new Date("2027-01-02T12:00:00.000Z"),
      venue: "Main pitch",
    }));
    releaseEdit.resolve();
    const [editedFirst, createdAfter] = await Promise.all([editFirst, createAfterEdit]);
    expect(editedFirst).toMatchObject({ ok: true, competition: { sportId: editFirstReplacementSportId, version: 2 } });
    expect(createdAfter).toEqual({ ok: false, error: "NOT_READY" });
    const committedFixtures = await getDatabase().select({ id: fixtures.id }).from(fixtures).where(and(eq(fixtures.tenantId, editFirstGraph.tenantId), eq(fixtures.competitionId, editFirstGraph.competitionId)));
    expect(committedFixtures).toHaveLength(0);
  });

  it("versions lifecycle transitions and allows exactly one stale-writer winner", async () => {
    const graph = await createFixtureGraph();
    const repository = new DrizzleFixtureRepository(getDatabase() as never);
    const created = await getDatabase().transaction((transaction) => repository.createFixtureInTransaction(transaction, graph.tenantId, {
      competitionId: graph.competitionId, homeTeamId: graph.homeTeamId, awayTeamId: graph.awayTeamId, campusId: graph.campusId,
      startsAt: new Date("2026-11-01T12:00:00.000Z"), venue: "Main pitch",
    }));
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const updates = await Promise.all([
      getDatabase().transaction((transaction) => repository.updateFixtureInTransaction(transaction, graph.tenantId, created.fixture.id, {
        expectedVersion: 1, startsAt: new Date("2026-11-01T13:00:00.000Z"), venue: "North pitch",
      })),
      getDatabase().transaction((transaction) => repository.updateFixtureInTransaction(transaction, graph.tenantId, created.fixture.id, {
        expectedVersion: 1, startsAt: new Date("2026-11-01T14:00:00.000Z"), venue: "South pitch",
      })),
    ]);
    expect(updates.filter((result) => result.ok)).toHaveLength(1);
    expect(updates.filter((result) => !result.ok && result.error === "VERSION_CONFLICT")).toHaveLength(1);
    const current = await repository.findFixtureByIdForTenant(graph.tenantId, created.fixture.id);
    expect(current).toMatchObject({ state: "scheduled", version: 2 });
    if (current === null) return;
    const postponed = await getDatabase().transaction((transaction) => repository.postponeFixtureInTransaction(transaction, graph.tenantId, current.id, {
      expectedVersion: 2, startsAt: new Date("2026-11-08T12:00:00.000Z"), reason: "Weather",
    }));
    expect(postponed).toMatchObject({ ok: true, fixture: { state: "postponed", version: 3, startsAt: new Date("2026-11-08T12:00:00.000Z"), reason: "Weather" } });
    if (!postponed.ok) return;
    await appendAudit(graph, postponed.fixture, "postponed");
    const postponementAudit = await getDatabase().select({ eventFacts: auditEvents.eventFacts }).from(auditEvents).where(and(eq(auditEvents.tenantId, graph.tenantId), eq(auditEvents.resourceId, current.id), eq(auditEvents.eventType, "fixture.postponed"))).limit(1);
    expect(postponementAudit[0]?.eventFacts).toMatchObject({ startsAt: "2026-11-08T12:00:00.000Z", state: "postponed", version: 3 });
    await expect(getDatabase().transaction((transaction) => repository.postponeFixtureInTransaction(transaction, graph.tenantId, current.id, {
      expectedVersion: 2, startsAt: new Date("2026-11-15T12:00:00.000Z"), reason: "Stale weather",
    }))).resolves.toEqual({ ok: false, error: "VERSION_CONFLICT" });
    const cancelled = postponed.ok ? await getDatabase().transaction((transaction) => repository.cancelFixtureInTransaction(transaction, graph.tenantId, current.id, { expectedVersion: 3, reason: "Venue unavailable" })) : null;
    expect(cancelled).toMatchObject({ ok: true, fixture: { state: "cancelled", version: 4 } });
    const reopened = await getDatabase().transaction((transaction) => repository.completeFixtureInTransaction(transaction, graph.tenantId, current.id, { expectedVersion: 4 }));
    expect(reopened).toEqual({ ok: false, error: "INVALID_STATE" });
  });

  it("pages scheduled Fixtures in native PostgreSQL timestamp and ID order", async () => {
    const graph = await createFixtureGraph();
    const repository = new DrizzleFixtureRepository(getDatabase() as never);
    const fixtureIdPrefix = randomUUID().slice(0, -2);
    const seededFixtures = Array.from({ length: 51 }, (_, index) => ({
      id: `${fixtureIdPrefix}${(index >= 49 ? index - 48 : index + 3).toString(16).padStart(2, "0")}`,
      startsAt:
        index >= 49
          ? "2026-11-24T12:00:00.000900Z"
          : "2026-11-24T12:00:00.000100Z",
    }));
    const expectedIds = [...seededFixtures]
      .sort((left, right) => {
        if (left.startsAt !== right.startsAt) {
          return left.startsAt < right.startsAt ? -1 : 1;
        }
        if (left.id === right.id) return 0;
        return left.id < right.id ? -1 : 1;
      })
      .map(({ id }) => id);
    expect(expectedIds).toHaveLength(51);

    const fixtureRows = [...seededFixtures].reverse().map(({ id, startsAt }) =>
      sql`(
        ${id}::uuid,
        ${graph.tenantId}::uuid,
        ${graph.competitionId}::uuid,
        ${graph.homeTeamId}::uuid,
        ${graph.awayTeamId}::uuid,
        ${graph.campusId}::uuid,
        ${startsAt}::timestamptz,
        ${"Fixture pagination pitch"},
        'scheduled'::"public"."fixture_state"
      )`,
    );
    await getDatabase().execute(sql`
      INSERT INTO "public"."fixtures" (
        "id", "tenant_id", "competition_id", "home_team_id", "away_team_id",
        "campus_id", "starts_at", "venue", "state"
      ) VALUES ${sql.join(fixtureRows, sql`,`)}
    `);

    const options = {
      state: "scheduled" as const,
      sportId: graph.sportId,
      competitionId: graph.competitionId,
    };
    const firstPage = await repository.listStudentFixturePageForTenant(
      graph.tenantId,
      options,
    );
    expect(firstPage.ok).toBe(true);
    if (!firstPage.ok) return;
    expect(firstPage.items.map(({ fixture }) => fixture.id)).toEqual(
      expectedIds.slice(0, 50),
    );
    const boundary = firstPage.nextBoundary;
    expect(boundary).toEqual({ fixtureId: expectedIds[49], version: 1 });
    if (boundary === undefined) return;

    const secondPage = await repository.listStudentFixturePageForTenant(
      graph.tenantId,
      options,
      boundary,
    );
    expect(secondPage.ok).toBe(true);
    if (!secondPage.ok) return;
    expect(secondPage.items.map(({ fixture }) => fixture.id)).toEqual(
      expectedIds.slice(50),
    );
    expect(secondPage.nextBoundary).toBeUndefined();
    expect([
      ...firstPage.items.map(({ fixture }) => fixture.id),
      ...secondPage.items.map(({ fixture }) => fixture.id),
    ]).toEqual(expectedIds);

    await getDatabase()
      .update(fixtures)
      .set({ version: 2 })
      .where(
        and(
          eq(fixtures.tenantId, graph.tenantId),
          eq(fixtures.id, boundary.fixtureId),
        ),
      );
    await expect(
      repository.listStudentFixturePageForTenant(
        graph.tenantId,
        options,
        boundary,
      ),
    ).resolves.toEqual({ ok: false, error: "INVALID_CURSOR" });
  });
});
