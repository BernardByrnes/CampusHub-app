import { randomUUID } from "node:crypto";

import { eq, inArray, sql } from "drizzle-orm";
import { Pool, type PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import type { CapabilityAuthorizationRequest } from "@/domain/authorization/capability-authorization";
import type { MfaSessionReference } from "@/domain/authorization/mfa-session-reference";
import type {
  CreatePublicationDraftInput,
  CanonicalPublicationDraftInput,
} from "@/domain/content/publication-draft";
import type { UpdatePublicationDraftInput } from "@/domain/content/publication-draft-edit";

if (process.env.CAMPUSHUB_DB_INTEGRATION !== "1") {
  throw new Error(
    "Isolated Publication integration is opt-in. Set CAMPUSHUB_DB_INTEGRATION=1.",
  );
}

function requireIsolatedDatabaseUrl(value: string | undefined): string {
  if (!value) {
    throw new Error("DATABASE_URL is required for isolated integration.");
  }
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("DATABASE_URL must be a PostgreSQL URL.");
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error("Isolated integration requires PostgreSQL.");
  }
  if (parsed.hostname !== "127.0.0.1" || parsed.port !== "55435") {
    throw new Error(
      "Isolated integration requires loopback PostgreSQL at 127.0.0.1:55435.",
    );
  }
  const databaseName = decodeURIComponent(
    parsed.pathname.replace(/^\/+/, ""),
  );
  if (databaseName !== "campushub_auth_test") {
    throw new Error(
      "Isolated integration requires only the campushub_auth_test database.",
    );
  }
  return value;
}

const isolatedDatabaseUrl = requireIsolatedDatabaseUrl(
  process.env.DATABASE_URL,
);
if (process.env.NODE_ENV === "production") {
  throw new Error("Isolated engineering Publication integration is disabled in production.");
}
const mutableEnvironment = process.env as Record<string, string | undefined>;
if (
  mutableEnvironment.DATABASE_MIGRATION_URL !== undefined &&
  mutableEnvironment.DATABASE_MIGRATION_URL !== isolatedDatabaseUrl
) {
  throw new Error(
    "DATABASE_MIGRATION_URL must not target another database for isolated integration.",
  );
}
mutableEnvironment.CAMPUSHUB_AUTH_ENGINEERING_MODE = "true";
if (
  !mutableEnvironment.CAMPUSHUB_AUTH_URL ||
  mutableEnvironment.CAMPUSHUB_AUTH_URL.trim().length === 0
) {
  mutableEnvironment.CAMPUSHUB_AUTH_URL = "http://localhost:3000";
}
if (
  !mutableEnvironment.CAMPUSHUB_AUTH_SECRET ||
  mutableEnvironment.CAMPUSHUB_AUTH_SECRET.trim().length < 32
) {
  mutableEnvironment.CAMPUSHUB_AUTH_SECRET =
    randomUUID() + randomUUID();
}

const runPrefix = `ordinary-${Date.now().toString(36)}-${randomUUID()
  .slice(0, 8)
  .toLowerCase()}`;
let sequence = 0;

let database: typeof import("@/server/db/client").db | undefined;
let pool: Pool | undefined;
let tables: typeof import("@/server/db/schema");
let capabilityAuthorizer:
  | InstanceType<
      typeof import("@/server/authorization/postgres-capability-authorizer").PostgresCapabilityAuthorizer
    >
  | undefined;
let CreatePublicationService:
  | typeof import("@/application/content/create-publication").CreatePublicationService
  | undefined;
let EditPublicationDraftService:
  | typeof import("@/application/content/edit-publication-draft").EditPublicationDraftService
  | undefined;
let AuthorizedPublicationCreateExecutor:
  | typeof import("@/server/authorization/postgres-authorized-publication-create").PostgresAuthorizedPublicationCreateExecutor
  | undefined;
let AuthorizedPublicationDraftEditExecutor:
  | typeof import("@/server/authorization/postgres-authorized-publication-draft-edit").PostgresAuthorizedPublicationDraftEditExecutor
  | undefined;

const syntheticTenantIds = new Set<string>();
const syntheticAuthUserIds = new Set<string>();

function getDatabase(): NonNullable<typeof database> {
  if (database === undefined) {
    throw new Error("Database was not initialized.");
  }
  return database;
}

function getPool(): Pool {
  if (pool === undefined) {
    throw new Error("Database pool was not initialized.");
  }
  return pool;
}

function nextLabel(label: string): string {
  sequence += 1;
  return `${runPrefix}-${label}-${sequence}`;
}

async function databaseNow(): Promise<Date> {
  const result = await getDatabase().execute(
    sql`select clock_timestamp() as database_time`,
  );
  const raw = (result.rows[0] as { database_time?: unknown } | undefined)
    ?.database_time;
  const parsed =
    raw instanceof Date
      ? raw
      : typeof raw === "string" || typeof raw === "number"
        ? new Date(raw)
        : null;
  if (parsed === null || Number.isNaN(parsed.getTime())) {
    throw new Error("PostgreSQL clock_timestamp() was unavailable.");
  }
  return parsed;
}

async function waitUntilDatabaseTimeAtOrAfter(target: Date): Promise<void> {
  const deadline = Date.now() + 8_000;
  while ((await databaseNow()).getTime() < target.getTime()) {
    if (Date.now() > deadline) {
      throw new Error("Timed out waiting for PostgreSQL clock expiry.");
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 25));
  }
}

type FixtureOptions = Readonly<{
  module?: "enabled" | "disabled" | "missing";
  createGrantExpiresInMs?: number;
  editGrantExpiresInMs?: number;
  termEndsInMs?: number;
  sessionExpiresInMs?: number;
  factorVerified?: boolean;
  accountTwoFactorEnabled?: boolean;
}>;

type SyntheticFixture = Readonly<{
  tenantId: string;
  membershipId: string;
  identitySubjectId: string;
  tenantStatus: "active";
  membershipLifecycle: "verified";
  membershipAssurance: "L2";
  termId: string;
  createGrantId: string;
  editGrantId: string;
  sessionId: string;
  oldPasswordSessionId: string;
  mfaSessionReference: MfaSessionReference;
  oldPasswordSessionReference: MfaSessionReference;
}>;

async function createFixture(
  options: FixtureOptions = {},
): Promise<SyntheticFixture> {
  const db = getDatabase();
  const now = await databaseNow();
  const tenantRows = await db
    .insert(tables.tenants)
    .values({
      slug: nextLabel("tenant"),
      displayName: `Synthetic ordinary Publication Tenant ${runPrefix}`,
      status: "active",
      timezone: "Africa/Kampala",
    })
    .returning();
  const tenant = tenantRows[0];
  if (tenant === undefined) {
    throw new Error("Tenant fixture insert returned no row.");
  }
  syntheticTenantIds.add(tenant.id);

  if (options.module !== "missing") {
    await db.insert(tables.tenantModuleStates).values({
      tenantId: tenant.id,
      module: "publication",
      enabled: options.module !== "disabled",
      version: 1,
    });
  }

  const identitySubjectId = nextLabel("identity");
  const membershipRows = await db
    .insert(tables.memberships)
    .values({
      tenantId: tenant.id,
      identitySubjectId,
      assuranceLevel: "L2",
      lifecycle: "verified",
    })
    .returning();
  const membership = membershipRows[0];
  if (membership === undefined) {
    throw new Error("Membership fixture insert returned no row.");
  }

  const termRows = await db
    .insert(tables.guildTerms)
    .values({
      tenantId: tenant.id,
      label: nextLabel("term"),
      startsAt: new Date(now.getTime() - 60 * 60 * 1000),
      endsAt: new Date(
        now.getTime() + (options.termEndsInMs ?? 48 * 60 * 60 * 1000),
      ),
      status: "active",
    })
    .returning();
  const term = termRows[0];
  if (term === undefined) {
    throw new Error("Guild Term fixture insert returned no row.");
  }

  const grantCreatedAt = new Date(now.getTime() - 30 * 60 * 1000);
  const createGrantRows = await db
    .insert(tables.roleGrants)
    .values({
      tenantId: tenant.id,
      guildTermId: term.id,
      membershipId: membership.id,
      role: "publisher",
      capability: "publication.create",
      moduleScope: "publication",
      createdAt: grantCreatedAt,
      expiresAt: new Date(
        now.getTime() + (options.createGrantExpiresInMs ?? 60 * 60 * 1000),
      ),
    })
    .returning();
  const createGrant = createGrantRows[0];
  if (createGrant === undefined) {
    throw new Error("Create Role Grant fixture insert returned no row.");
  }

  const editGrantRows = await db
    .insert(tables.roleGrants)
    .values({
      tenantId: tenant.id,
      guildTermId: term.id,
      membershipId: membership.id,
      role: "publisher",
      capability: "publication.edit",
      moduleScope: "publication",
      createdAt: grantCreatedAt,
      expiresAt: new Date(
        now.getTime() + (options.editGrantExpiresInMs ?? 60 * 60 * 1000),
      ),
    })
    .returning();
  const editGrant = editGrantRows[0];
  if (editGrant === undefined) {
    throw new Error("Edit Role Grant fixture insert returned no row.");
  }

  syntheticAuthUserIds.add(identitySubjectId);
  await db.insert(tables.authUsers).values({
    id: identitySubjectId,
    name: "Synthetic ordinary Publisher MFA user",
    email: `${identitySubjectId}@example.invalid`,
    emailVerified: false,
    twoFactorEnabled: options.accountTwoFactorEnabled ?? true,
  });
  await db.insert(tables.authTwoFactors).values({
    id: randomUUID(),
    userId: identitySubjectId,
    secret: "synthetic-test-only-not-a-secret",
    backupCodes: "[]",
    verified: options.factorVerified ?? true,
  });

  const markedSessionCreatedAt = new Date(now.getTime() - 60 * 1000);
  const markedSessionRows = await db
    .insert(tables.authSessions)
    .values({
      id: randomUUID(),
      token: `synthetic-marked-token-${randomUUID()}`,
      userId: identitySubjectId,
      createdAt: markedSessionCreatedAt,
      updatedAt: markedSessionCreatedAt,
      mfaVerifiedAt: markedSessionCreatedAt,
      expiresAt: new Date(
        now.getTime() + (options.sessionExpiresInMs ?? 60 * 60 * 1000),
      ),
    })
    .returning({ id: tables.authSessions.id });
  const markedSessionId = markedSessionRows[0]?.id;
  if (markedSessionId === undefined) {
    throw new Error("Synthetic marked MFA session insert returned no row.");
  }

  const oldSessionCreatedAt = new Date(now.getTime() - 120 * 1000);
  const oldSessionRows = await db
    .insert(tables.authSessions)
    .values({
      id: randomUUID(),
      token: `synthetic-password-token-${randomUUID()}`,
      userId: identitySubjectId,
      createdAt: oldSessionCreatedAt,
      updatedAt: oldSessionCreatedAt,
      mfaVerifiedAt: null,
      expiresAt: new Date(now.getTime() + 60 * 60 * 1000),
    })
    .returning({ id: tables.authSessions.id });
  const oldSessionId = oldSessionRows[0]?.id;
  if (oldSessionId === undefined) {
    throw new Error("Synthetic password session insert returned no row.");
  }

  return {
    tenantId: tenant.id,
    membershipId: membership.id,
    identitySubjectId,
    tenantStatus: "active",
    membershipLifecycle: "verified",
    membershipAssurance: "L2",
    termId: term.id,
    createGrantId: createGrant.id,
    editGrantId: editGrant.id,
    sessionId: markedSessionId,
    oldPasswordSessionId: oldSessionId,
    mfaSessionReference: {
      identitySubjectId,
      sessionId: markedSessionId,
    },
    oldPasswordSessionReference: {
      identitySubjectId,
      sessionId: oldSessionId,
    },
  };
}

function trustedContextFor(fixture: SyntheticFixture) {
  return {
    identitySubjectId: fixture.identitySubjectId,
    tenantId: fixture.tenantId,
    tenantStatus: fixture.tenantStatus,
    membershipId: fixture.membershipId,
    assuranceLevel: fixture.membershipAssurance,
    membershipStatus: fixture.membershipLifecycle,
  };
}

function requestFor(
  fixture: SyntheticFixture,
  capability: "publication.create" | "publication.edit",
): CapabilityAuthorizationRequest {
  return {
    actor: {
      identitySubjectId: fixture.identitySubjectId,
      tenantId: fixture.tenantId,
      membershipId: fixture.membershipId,
    },
    context: {
      tenantStatus: fixture.tenantStatus,
      membershipStatus: fixture.membershipLifecycle,
      assuranceLevel: fixture.membershipAssurance,
    },
    capability,
    scope: {
      tenantId: fixture.tenantId,
      module: "publication",
      resource: "publication",
    },
  };
}

function ordinaryCreateInput(label: string): CreatePublicationDraftInput {
  return {
    type: "notice",
    title: `Ordinary draft ${label}`,
    body: `Ordinary draft body ${label}`,
    priority: "standard",
    visibility: "MEMBERS",
    audienceMode: "entire_tenant",
    authorOfficeLabel: "Guild Communications Office",
    expiresAt: null,
  };
}

function ordinaryEditInput(
  expectedVersion: number,
  label: string,
): UpdatePublicationDraftInput {
  return {
    expectedVersion,
    type: "news",
    title: `Edited ordinary draft ${label}`,
    body: `Edited ordinary draft body ${label}`,
    priority: "standard",
    visibility: "MEMBERS",
    authorOfficeLabel: "Guild Communications Office",
    expiresAt: null,
  };
}

function createService(
  authorizerOverride?: { authorize: (request: CapabilityAuthorizationRequest) => Promise<Readonly<{ allowed: boolean }>> },
) {
  if (!CreatePublicationService || !AuthorizedPublicationCreateExecutor) {
    throw new Error("Publication create services were not initialized.");
  }
  const authorizer = authorizerOverride ?? getCapabilityAuthorizer();
  return new CreatePublicationService({
    capabilityAuthorizer: authorizer,
    authorizedPublicationCreate: new AuthorizedPublicationCreateExecutor({
      database: getDatabase(),
      authorizer: getCapabilityAuthorizer(),
    }),
  });
}

function editService(
  authorizerOverride?: { authorize: (request: CapabilityAuthorizationRequest) => Promise<Readonly<{ allowed: boolean }>> },
) {
  if (!EditPublicationDraftService || !AuthorizedPublicationDraftEditExecutor) {
    throw new Error("Publication edit services were not initialized.");
  }
  const authorizer = authorizerOverride ?? getCapabilityAuthorizer();
  return new EditPublicationDraftService({
    capabilityAuthorizer: authorizer,
    authorizedPublicationDraftEdit: new AuthorizedPublicationDraftEditExecutor({
      database: getDatabase(),
      authorizer: getCapabilityAuthorizer(),
    }),
  });
}

function getCapabilityAuthorizer() {
  if (!capabilityAuthorizer) {
    throw new Error("Capability authorizer was not initialized.");
  }
  return capabilityAuthorizer;
}

function createExecutor(beforeInsert?: () => Promise<void>) {
  if (!AuthorizedPublicationCreateExecutor) {
    throw new Error("Publication create executor was not initialized.");
  }
  return new AuthorizedPublicationCreateExecutor({
    database: getDatabase(),
    authorizer: getCapabilityAuthorizer(),
    beforeInsert,
  });
}

function editExecutor(beforeUpdate?: () => Promise<void>) {
  if (!AuthorizedPublicationDraftEditExecutor) {
    throw new Error("Publication edit executor was not initialized.");
  }
  return new AuthorizedPublicationDraftEditExecutor({
    database: getDatabase(),
    authorizer: getCapabilityAuthorizer(),
    beforeUpdate,
  });
}

async function insertDraftPublication(
  fixture: SyntheticFixture,
  title = `Existing ordinary draft ${runPrefix}`,
) {
  const rows = await getDatabase()
    .insert(tables.publications)
    .values({
      tenantId: fixture.tenantId,
      type: "notice",
      title,
      body: "Existing ordinary draft body",
      priority: "standard",
      visibility: "MEMBERS",
      lifecycle: "draft",
      audienceMode: "entire_tenant",
      authorOfficeLabel: "Guild Communications Office",
      publishAt: null,
      expiresAt: null,
    })
    .returning();
  const publication = rows[0];
  if (publication === undefined) {
    throw new Error("Draft Publication fixture insert returned no row.");
  }
  return publication;
}

async function publicationRow(publicationId: string) {
  const rows = await getDatabase()
    .select()
    .from(tables.publications)
    .where(eq(tables.publications.id, publicationId))
    .limit(1);
  return rows[0] ?? null;
}

async function publicationCount(tenantId: string): Promise<number> {
  const rows = await getDatabase()
    .select({ id: tables.publications.id })
    .from(tables.publications)
    .where(eq(tables.publications.tenantId, tenantId));
  return rows.length;
}

async function beginClient(): Promise<PoolClient> {
  const client = await getPool().connect();
  await client.query("begin");
  return client;
}

async function backendPid(client: PoolClient): Promise<number> {
  const result = await client.query<{ pid: number }>(
    "select pg_backend_pid() as pid",
  );
  const pid = Number(result.rows[0]?.pid);
  if (!Number.isInteger(pid) || pid <= 0) {
    throw new Error("PostgreSQL backend did not return a valid PID.");
  }
  return pid;
}

async function waitForBlockedStatement(
  blockingPid: number,
  queryFragment: string,
): Promise<void> {
  const deadline = Date.now() + 8_000;
  while (true) {
    const result = await getDatabase().execute(sql`
      select 1
      from pg_stat_activity
      where pid <> pg_backend_pid()
        and state = 'active'
        and wait_event_type = 'Lock'
        and ${blockingPid} = any(pg_blocking_pids(pid))
        and query ilike ${`%${queryFragment}%`}
      limit 1
    `);
    if (result.rows.length > 0) {
      return;
    }
    if (Date.now() > deadline) {
      throw new Error(
        `Timed out waiting for a statement blocked by backend ${blockingPid}.`,
      );
    }
    await new Promise<void>((resolve) => setTimeout(resolve, 25));
  }
}

beforeAll(async () => {
  const databaseModule = await import("@/server/db/client");
  const schemaModule = await import("@/server/db/schema");
  const tenantRepositoryModule = await import(
    "@/server/repositories/tenant-repository"
  );
  const membershipRepositoryModule = await import(
    "@/server/repositories/membership-repository"
  );
  const guildTermRepositoryModule = await import(
    "@/server/repositories/guild-term-repository"
  );
  const roleGrantRepositoryModule = await import(
    "@/server/repositories/role-grant-repository"
  );
  const authorizerModule = await import(
    "@/server/authorization/postgres-capability-authorizer"
  );
  const createExecutorModule = await import(
    "@/server/authorization/postgres-authorized-publication-create"
  );
  const editExecutorModule = await import(
    "@/server/authorization/postgres-authorized-publication-draft-edit"
  );
  const createPublicationModule = await import(
    "@/application/content/create-publication"
  );
  const editPublicationModule = await import(
    "@/application/content/edit-publication-draft"
  );

  database = databaseModule.db;
  pool = databaseModule.pool;
  tables = schemaModule;
  capabilityAuthorizer = new authorizerModule.PostgresCapabilityAuthorizer({
    tenants: new tenantRepositoryModule.DrizzleTenantRepository(database),
    memberships: new membershipRepositoryModule.DrizzleMembershipRepository(
      database,
    ),
    guildTerms: new guildTermRepositoryModule.DrizzleGuildTermRepository(
      database,
    ),
    roleGrants: new roleGrantRepositoryModule.DrizzleRoleGrantRepository(
      database,
    ),
  });
  AuthorizedPublicationCreateExecutor =
    createExecutorModule.PostgresAuthorizedPublicationCreateExecutor;
  AuthorizedPublicationDraftEditExecutor =
    editExecutorModule.PostgresAuthorizedPublicationDraftEditExecutor;
  CreatePublicationService = createPublicationModule.CreatePublicationService;
  EditPublicationDraftService = editPublicationModule.EditPublicationDraftService;

  const targetResult = await database.execute(sql`
    select current_database() as database_name
  `);
  const targetName = (
    targetResult.rows[0] as { database_name?: unknown } | undefined
  )?.database_name;
  if (targetName !== "campushub_auth_test") {
    throw new Error(
      "Isolated integration connected to an unexpected database.",
    );
  }
  await database.execute(sql`select 1`);
}, 30000);

afterAll(async () => {
  if (database !== undefined) {
    try {
      if (syntheticTenantIds.size > 0) {
        const tenantIds = [...syntheticTenantIds];
        await database.delete(tables.opportunityAudienceCriteria).where(inArray(tables.opportunityAudienceCriteria.tenantId, tenantIds));
        await database.delete(tables.opportunities).where(inArray(tables.opportunities.tenantId, tenantIds));
        await database.delete(tables.campuses).where(inArray(tables.campuses.tenantId, tenantIds));
        await database
          .delete(tables.publicationAudienceCriteria)
          .where(
            inArray(tables.publicationAudienceCriteria.tenantId, tenantIds),
          );
        await database
          .delete(tables.roleGrants)
          .where(inArray(tables.roleGrants.tenantId, tenantIds));
        await database
          .delete(tables.guildTerms)
          .where(inArray(tables.guildTerms.tenantId, tenantIds));
        await database
          .delete(tables.publications)
          .where(inArray(tables.publications.tenantId, tenantIds));
        await database
          .delete(tables.memberships)
          .where(inArray(tables.memberships.tenantId, tenantIds));
        await database
          .delete(tables.tenantModuleStates)
          .where(inArray(tables.tenantModuleStates.tenantId, tenantIds));
        await database
          .delete(tables.tenants)
          .where(inArray(tables.tenants.id, tenantIds));
      }
      if (syntheticAuthUserIds.size > 0) {
        await database
          .delete(tables.authUsers)
          .where(inArray(tables.authUsers.id, [...syntheticAuthUserIds]));
      }
    } finally {
      await pool?.end();
    }
  }
}, 30000);

describe("ordinary Publisher create/edit gateway on isolated PostgreSQL", () => {
  it("creates and persists an ordinary standard MEMBERS entire-tenant draft", async () => {
    const fixture = await createFixture();
    const input = ordinaryCreateInput("persist");

    await expect(
      createService().createPublication({
        trustedContext: trustedContextFor(fixture),
        mfaSessionReference: fixture.mfaSessionReference,
        requestedTenantId: fixture.tenantId,
        publication: input,
      }),
    ).resolves.toMatchObject({
      outcome: "CREATED",
      publication: {
        tenantId: fixture.tenantId,
        version: 1,
        type: "notice",
        title: input.title,
        body: input.body,
        priority: "standard",
        visibility: "MEMBERS",
        lifecycle: "draft",
        audienceMode: "entire_tenant",
        authorOfficeLabel: "Guild Communications Office",
        publishAt: null,
        expiresAt: null,
      },
    });
    const rows = await getDatabase()
      .select()
      .from(tables.publications)
      .where(eq(tables.publications.tenantId, fixture.tenantId));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      tenantId: fixture.tenantId,
      version: 1,
      title: input.title,
      body: input.body,
      priority: "standard",
      visibility: "MEMBERS",
      lifecycle: "draft",
      audienceMode: "entire_tenant",
      publishAt: null,
      expiresAt: null,
    });
  });

  it("rolls back a create if repository result validation fails after the insert", async () => {
    const fixture = await createFixture();
    const { DrizzlePublicationRepository } = await import("@/server/repositories/publication-repository");
    const original = DrizzlePublicationRepository.prototype.createPublicationDraftInTransaction;
    const failure = vi.spyOn(DrizzlePublicationRepository.prototype, "createPublicationDraftInTransaction")
      .mockImplementation(async function (this: InstanceType<typeof DrizzlePublicationRepository>, ...args) {
        const inserted = await original.apply(this, args);
        if (inserted === null) throw new Error("Expected test INSERT to succeed");
        return null;
      });
    try {
      const result = await createService().createPublication({
        trustedContext: trustedContextFor(fixture),
        mfaSessionReference: fixture.mfaSessionReference,
        requestedTenantId: fixture.tenantId,
        publication: ordinaryCreateInput("rollback-create"),
      });
      expect(result).toEqual({ outcome: "DENIED", code: "PERSISTENCE_FAILED" });
      expect(failure).toHaveBeenCalledOnce();
      await expect(publicationCount(fixture.tenantId)).resolves.toBe(0);
    } finally {
      failure.mockRestore();
    }
  });

  it("rolls back an edit if repository result validation fails after the update", async () => {
    const fixture = await createFixture();
    const current = await insertDraftPublication(fixture);
    const { DrizzlePublicationRepository } = await import("@/server/repositories/publication-repository");
    const original = DrizzlePublicationRepository.prototype.updatePublicationDraftInTransaction;
    const failure = vi.spyOn(DrizzlePublicationRepository.prototype, "updatePublicationDraftInTransaction")
      .mockImplementation(async function (this: InstanceType<typeof DrizzlePublicationRepository>, ...args) {
        const updated = await original.apply(this, args);
        if (!updated.ok) throw new Error("Expected test UPDATE to succeed");
        return { ok: false, error: "PERSISTENCE_FAILED" };
      });
    try {
      const result = await editService().editPublicationDraft({
        trustedContext: trustedContextFor(fixture),
        mfaSessionReference: fixture.mfaSessionReference,
        requestedTenantId: fixture.tenantId,
        publicationId: current.id,
        edit: ordinaryEditInput(current.version, "rollback-edit"),
      });
      expect(result).toEqual({ outcome: "DENIED", code: "PERSISTENCE_FAILED" });
      expect(failure).toHaveBeenCalledOnce();
      await expect(publicationRow(current.id)).resolves.toMatchObject({
        version: current.version, title: current.title, body: current.body,
      });
    } finally {
      failure.mockRestore();
    }
  });

  it("edits an ordinary draft and increments its version", async () => {
    const fixture = await createFixture();
    const created = await createService().createPublication({
      trustedContext: trustedContextFor(fixture),
      mfaSessionReference: fixture.mfaSessionReference,
      requestedTenantId: fixture.tenantId,
      publication: ordinaryCreateInput("edit-source"),
    });
    expect(created.outcome).toBe("CREATED");
    if (created.outcome !== "CREATED") {
      throw new Error("Create fixture failed.");
    }

    const edit = ordinaryEditInput(1, "version-two");
    await expect(
      editService().editPublicationDraft({
        trustedContext: trustedContextFor(fixture),
        mfaSessionReference: fixture.mfaSessionReference,
        requestedTenantId: fixture.tenantId,
        publicationId: created.publication.id,
        edit,
      }),
    ).resolves.toMatchObject({
      outcome: "UPDATED",
      publication: {
        id: created.publication.id,
        tenantId: fixture.tenantId,
        version: 2,
        type: "news",
        title: edit.title,
        body: edit.body,
        priority: "standard",
        visibility: "MEMBERS",
        lifecycle: "draft",
        audienceMode: "entire_tenant",
        publishAt: null,
        expiresAt: null,
      },
    });
    await expect(publicationRow(created.publication.id)).resolves.toMatchObject({
      version: 2,
      title: edit.title,
      body: edit.body,
      lifecycle: "draft",
      audienceMode: "entire_tenant",
    });
    await expect(publicationCount(fixture.tenantId)).resolves.toBe(1);
  });

  it("rejects a stale edit version without overwriting the draft", async () => {
    const fixture = await createFixture();
    const created = await createService().createPublication({
      trustedContext: trustedContextFor(fixture),
      mfaSessionReference: fixture.mfaSessionReference,
      requestedTenantId: fixture.tenantId,
      publication: ordinaryCreateInput("stale-source"),
    });
    if (created.outcome !== "CREATED") {
      throw new Error("Create fixture failed.");
    }
    const first = ordinaryEditInput(1, "first");
    await expect(
      editService().editPublicationDraft({
        trustedContext: trustedContextFor(fixture),
        mfaSessionReference: fixture.mfaSessionReference,
        requestedTenantId: fixture.tenantId,
        publicationId: created.publication.id,
        edit: first,
      }),
    ).resolves.toMatchObject({ outcome: "UPDATED", publication: { version: 2 } });

    await expect(
      editService().editPublicationDraft({
        trustedContext: trustedContextFor(fixture),
        mfaSessionReference: fixture.mfaSessionReference,
        requestedTenantId: fixture.tenantId,
        publicationId: created.publication.id,
        edit: ordinaryEditInput(1, "stale"),
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "VERSION_CONFLICT" });
    await expect(publicationRow(created.publication.id)).resolves.toMatchObject({
      version: 2,
      title: first.title,
      body: first.body,
    });
  });

  it("denies creation and edit when the same-tenant publication module row is missing or disabled", async () => {
    for (const moduleState of ["missing", "disabled"] as const) {
      const fixture = await createFixture({ module: moduleState });
      await expect(
        createService().createPublication({
          trustedContext: trustedContextFor(fixture),
          mfaSessionReference: fixture.mfaSessionReference,
          requestedTenantId: fixture.tenantId,
          publication: ordinaryCreateInput(`module-${moduleState}-create`),
        }),
      ).resolves.toEqual({ outcome: "DENIED", code: "PERMISSION_DENIED" });
      await expect(publicationCount(fixture.tenantId)).resolves.toBe(0);

      const draft = await insertDraftPublication(
        fixture,
        `Module ${moduleState} draft`,
      );
      await expect(
        editService().editPublicationDraft({
          trustedContext: trustedContextFor(fixture),
          mfaSessionReference: fixture.mfaSessionReference,
          requestedTenantId: fixture.tenantId,
          publicationId: draft.id,
          edit: ordinaryEditInput(1, `module-${moduleState}-edit`),
        }),
      ).resolves.toEqual({ outcome: "DENIED", code: "PERMISSION_DENIED" });
      await expect(publicationRow(draft.id)).resolves.toMatchObject({
        version: 1,
        title: draft.title,
      });
    }

    const other = await createFixture();
    const targetWithoutModule = await createFixture({ module: "missing" });
    await expect(
      createService().createPublication({
        trustedContext: trustedContextFor(targetWithoutModule),
        mfaSessionReference: targetWithoutModule.mfaSessionReference,
        requestedTenantId: targetWithoutModule.tenantId,
        publication: ordinaryCreateInput("foreign-module-row"),
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "PERMISSION_DENIED" });
    await expect(publicationCount(targetWithoutModule.tenantId)).resolves.toBe(0);
    await expect(publicationCount(other.tenantId)).resolves.toBe(0);
  });

  it("cannot omit module or MFA checks when calling the shared authority directly for a draft", async () => {
    const { PostgresPrivilegedMutationAuthority } = await import("@/server/authorization/postgres-privileged-mutation-authority");
    const authority = new PostgresPrivilegedMutationAuthority();
    const enabled = await createFixture();
    const disabled = await createFixture({ module: "disabled" });
    for (const capability of ["publication.create", "publication.edit"] as const) {
      for (const [fixture, reference] of [
        [enabled, undefined],
        [disabled, disabled.mfaSessionReference],
      ] as const) {
        const guardedMutation = vi.fn(async () => true);
        const result = await getDatabase().transaction(tx => authority.run(tx, {
          request: requestFor(fixture, capability),
          capability,
          moduleScope: "publication",
          resource: "publication",
          mfaSessionReference: reference,
          prepareResource: async () => true,
          guardedMutation,
        }));
        expect(result).toEqual({ ok: false, code: "PERMISSION_DENIED" });
        expect(guardedMutation).not.toHaveBeenCalled();
      }
    }
  });

  it("creates and edits only authorized same-Tenant Opportunity drafts", async () => {
    const { PostgresAuthorizedOpportunityDraftExecutor } = await import("@/server/authorization/postgres-authorized-opportunity-draft");
    const fixture = await createFixture();
    const other = await createFixture();
    const db = getDatabase();
    const executor = new PostgresAuthorizedOpportunityDraftExecutor(db);
    const now = await databaseNow();
    const request = { ...requestFor(fixture, "publication.create"), capability: "opportunity.manage",
      scope: { tenantId: fixture.tenantId, module: "opportunity", resource: "opportunity" } } as const;
    const draft = { type: "internship", title: "Synthetic draft", description: "Description", providerName: "Provider",
      eligibility: "Students", deadline: new Date(now.getTime()+86400000), applicationMethod: "Online",
      applicationUrl: "https://example.org/apply", visibility: "MEMBERS", audienceMode: "entire_tenant", audienceGroups: [] };
    const create = { kind: "create", draft } as const;
    const denied = { outcome: "DENIED", code: "PERMISSION_DENIED" };
    const notReady = { outcome: "DENIED", code: "NOT_READY" };
    const save = (command: Parameters<typeof executor.saveDraft>[2]) =>
      executor.saveDraft(request, fixture.tenantId, command, fixture.mfaSessionReference);
    expect(await save(create)).toEqual(denied);
    await db.insert(tables.tenantModuleStates).values({ tenantId: fixture.tenantId, module: "opportunity", enabled: true });
    const [grant] = await db.insert(tables.roleGrants).values({
      tenantId: fixture.tenantId, membershipId: fixture.membershipId, guildTermId: fixture.termId,
      role: "publisher", capability: "opportunity.publish", moduleScope: "opportunity",
      createdAt: new Date(now.getTime()-60000), expiresAt: new Date(now.getTime()+600000),
    }).returning();
    expect(await save(create)).toEqual(denied);
    await db.update(tables.roleGrants).set({ capability: "opportunity.manage" }).where(eq(tables.roleGrants.id, grant!.id));
    expect(await executor.saveDraft(request, other.tenantId, create, fixture.mfaSessionReference)).toEqual(denied);
    expect(await executor.saveDraft(request, fixture.tenantId, create, fixture.oldPasswordSessionReference)).toEqual(denied);
    expect(await save({ kind: "create", draft: { ...draft, lifecycle: "published" } })).toEqual(notReady);
    const [campus, foreignCampus] = await db.insert(tables.campuses).values([
      { tenantId: fixture.tenantId, label: "Synthetic campus", status: "active" },
      { tenantId: other.tenantId, label: "Foreign campus", status: "active" },
    ]).returning();
    const targeted = (id: string) => ({ ...draft, audienceMode: "targeted",
      audienceGroups: [{ dimension: "campus", provenancePolicy: "authoritative_only", campusIds: [id] }] });
    expect(await save({ kind: "create", draft: targeted(foreignCampus!.id) })).toEqual(notReady);
    expect(await db.select().from(tables.opportunities).where(eq(tables.opportunities.tenantId,fixture.tenantId))).toHaveLength(0);
    const created = await save({ kind: "create", draft: targeted(campus!.id) });
    expect(created).toMatchObject({ outcome: "SAVED", opportunity: { tenantId: fixture.tenantId, lifecycle: "draft", version: 1, publishAt: null } });
    if (created.outcome !== "SAVED") throw new Error("Draft was not saved");
    const opportunityId = created.opportunity.id;
    expect(await db.select().from(tables.opportunityAudienceCriteria).where(eq(tables.opportunityAudienceCriteria.opportunityId,opportunityId))).toMatchObject([{ campusId: campus!.id }]);
    const edit = { kind: "edit", opportunityId, expectedVersion: 1, draft: { ...draft, title: "Edited draft" } } as const;
    expect(await save({ ...edit, draft: targeted(foreignCampus!.id) })).toEqual(notReady);
    expect(await save({ ...edit, expectedVersion: 2 })).toEqual(notReady);
    expect(await save({ ...edit, opportunityId: randomUUID() })).toEqual(notReady);
    expect(await save(edit)).toMatchObject({ outcome: "SAVED", opportunity: { id: opportunityId, version: 2, title: "Edited draft", lifecycle: "draft" } });
    expect(await db.select().from(tables.opportunityAudienceCriteria).where(eq(tables.opportunityAudienceCriteria.opportunityId,opportunityId))).toHaveLength(0);
    expect(await save(edit)).toEqual(notReady);
    await db.update(tables.roleGrants).set({ revokedAt: await databaseNow() }).where(eq(tables.roleGrants.id,grant!.id));
    expect(await save({ ...edit, expectedVersion: 2 })).toEqual(denied);
    expect(await db.select().from(tables.opportunities).where(eq(tables.opportunities.id,opportunityId))).toMatchObject([{ version: 2, title: "Edited draft" }]);
  });

  it("requires distinct Opportunity grants, module scope and exact MFA at the mutation boundary", async () => {
    const { PostgresPrivilegedMutationAuthority } = await import("@/server/authorization/postgres-privileged-mutation-authority");
    const authority = new PostgresPrivilegedMutationAuthority();
    const fixture = await createFixture();
    const other = await createFixture();
    const db = getDatabase();
    const now = await databaseNow();
    const manage = "opportunity.manage" as const;
    const publish = "opportunity.publish" as const;
    const run = async (capability: typeof manage | typeof publish, reference: MfaSessionReference | null = fixture.mfaSessionReference, moduleScope: "opportunity" | "publication" = "opportunity", resource = "opportunity") => {
      const prepareResource = vi.fn(async () => true as const);
      const guardedMutation = vi.fn(async () => "synthetic-boundary");
      const result = await db.transaction(tx => authority.run(tx, {
        request: { ...requestFor(fixture, "publication.create"), capability, scope: { tenantId: fixture.tenantId, module: moduleScope, resource } },
        capability, moduleScope, resource, mfaSessionReference: reference ?? undefined,
        prepareResource, guardedMutation,
      }));
      if (!result.ok) expect(guardedMutation).not.toHaveBeenCalled();
      else expect(guardedMutation).toHaveBeenCalledTimes(1);
      return result;
    };
    const denied = { ok: false, code: "PERMISSION_DENIED" };
    await db.insert(tables.tenantModuleStates).values({ tenantId: other.tenantId, module: "opportunity", enabled: true });
    const [grant] = await db.insert(tables.roleGrants).values({
      tenantId: fixture.tenantId, membershipId: fixture.membershipId, guildTermId: fixture.termId,
      role: "publisher", capability: manage, moduleScope: "opportunity",
      createdAt: new Date(now.getTime() - 60000), expiresAt: new Date(now.getTime() + 600000),
    }).returning();
    expect(await run(manage)).toEqual(denied);
    const [moduleRow] = await db.insert(tables.tenantModuleStates).values({ tenantId: fixture.tenantId, module: "opportunity", enabled: false }).returning();
    expect(await run(manage)).toEqual(denied);
    await db.update(tables.tenantModuleStates).set({ enabled: true }).where(eq(tables.tenantModuleStates.id, moduleRow.id));
    expect(await run(manage, null)).toEqual(denied);
    expect(await run(manage, fixture.oldPasswordSessionReference)).toEqual(denied);
    expect(await run(manage, { ...fixture.mfaSessionReference, sessionId: other.sessionId })).toEqual(denied);
    expect(await run(manage, fixture.mfaSessionReference, "publication")).toEqual(denied);
    expect(await run(manage, fixture.mfaSessionReference, "opportunity", "publication")).toEqual(denied);
    expect(await run(manage)).toMatchObject({ ok: true, actorMembershipId: fixture.membershipId, value: "synthetic-boundary" });
    expect(await run(publish)).toEqual(denied);
    await db.update(tables.roleGrants).set({ capability: publish }).where(eq(tables.roleGrants.id, grant.id));
    expect(await run(manage)).toEqual(denied);
    expect(await run(publish, null)).toEqual(denied);
    expect(await run(publish)).toMatchObject({ ok: true, actorMembershipId: fixture.membershipId });
    await db.update(tables.roleGrants).set({ revokedAt: await databaseNow() }).where(eq(tables.roleGrants.id, grant.id));
    expect(await run(publish)).toEqual(denied);
  });

  it("fails closed for missing, malformed, old password-only, wrong, or expired MFA/session references", async () => {
    const fixture = await createFixture();
    const invalidReferences: readonly unknown[] = [
      undefined,
      null,
      {},
      { identitySubjectId: fixture.identitySubjectId, sessionId: "" },
      {
        identitySubjectId: fixture.identitySubjectId,
        sessionId: fixture.sessionId,
        extra: "forged",
      },
      { identitySubjectId: "other-identity", sessionId: fixture.sessionId },
      fixture.oldPasswordSessionReference,
      { identitySubjectId: fixture.identitySubjectId, sessionId: randomUUID() },
    ];
    for (const reference of invalidReferences) {
      await expect(
        createService().createPublication({
          trustedContext: trustedContextFor(fixture),
          mfaSessionReference: reference as never,
          requestedTenantId: fixture.tenantId,
          publication: ordinaryCreateInput("bad-mfa"),
        }),
      ).resolves.toEqual({ outcome: "DENIED", code: "PERMISSION_DENIED" });
    }
    await expect(publicationCount(fixture.tenantId)).resolves.toBe(0);

    const otherFixture = await createFixture();
    await expect(
      createService().createPublication({
        trustedContext: trustedContextFor(fixture),
        mfaSessionReference: {
          identitySubjectId: fixture.identitySubjectId,
          sessionId: otherFixture.sessionId,
        },
        requestedTenantId: fixture.tenantId,
        publication: ordinaryCreateInput("foreign-session"),
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "PERMISSION_DENIED" });
    await expect(publicationCount(fixture.tenantId)).resolves.toBe(0);

    const draft = await insertDraftPublication(fixture);
    await expect(
      editService().editPublicationDraft({
        trustedContext: trustedContextFor(fixture),
        mfaSessionReference: fixture.oldPasswordSessionReference,
        requestedTenantId: fixture.tenantId,
        publicationId: draft.id,
        edit: ordinaryEditInput(1, "old-session-edit"),
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "PERMISSION_DENIED" });
    await expect(publicationRow(draft.id)).resolves.toMatchObject({
      version: 1,
      title: draft.title,
    });

    const expiredFixture = await createFixture({ sessionExpiresInMs: -1000 });
    await expect(
      createService().createPublication({
        trustedContext: trustedContextFor(expiredFixture),
        mfaSessionReference: expiredFixture.mfaSessionReference,
        requestedTenantId: expiredFixture.tenantId,
        publication: ordinaryCreateInput("expired-session"),
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "PERMISSION_DENIED" });
    await expect(publicationCount(expiredFixture.tenantId)).resolves.toBe(0);

    for (const disabled of [
      { factorVerified: false },
      { accountTwoFactorEnabled: false },
    ] as const) {
      const disabledFixture = await createFixture(disabled);
      await expect(
        createService().createPublication({
          trustedContext: trustedContextFor(disabledFixture),
          mfaSessionReference: disabledFixture.mfaSessionReference,
          requestedTenantId: disabledFixture.tenantId,
          publication: ordinaryCreateInput("disabled-mfa"),
        }),
      ).resolves.toEqual({ outcome: "DENIED", code: "PERMISSION_DENIED" });
      await expect(publicationCount(disabledFixture.tenantId)).resolves.toBe(0);
    }

    await expect(
      createExecutor().createAuthorizedPublication(
        requestFor(fixture, "publication.create"),
        fixture.tenantId,
        ordinaryCreateInput("gateway-missing-ref") as CanonicalPublicationDraftInput,
        undefined as never,
      ),
    ).resolves.toEqual({ outcome: "DENIED", code: "PERMISSION_DENIED" });
    await expect(publicationCount(fixture.tenantId)).resolves.toBe(1);
  });

  it("denies wrong-tenant creates and foreign publication edits without writes", async () => {
    const fixtureA = await createFixture();
    const fixtureB = await createFixture();
    const createdA = await createService().createPublication({
      trustedContext: trustedContextFor(fixtureA),
      mfaSessionReference: fixtureA.mfaSessionReference,
      requestedTenantId: fixtureA.tenantId,
      publication: ordinaryCreateInput("tenant-a"),
    });
    if (createdA.outcome !== "CREATED") {
      throw new Error("Tenant A create failed.");
    }
    const createdB = await createService().createPublication({
      trustedContext: trustedContextFor(fixtureB),
      mfaSessionReference: fixtureB.mfaSessionReference,
      requestedTenantId: fixtureB.tenantId,
      publication: ordinaryCreateInput("tenant-b"),
    });
    if (createdB.outcome !== "CREATED") {
      throw new Error("Tenant B create failed.");
    }

    await expect(
      createService().createPublication({
        trustedContext: trustedContextFor(fixtureA),
        mfaSessionReference: fixtureA.mfaSessionReference,
        requestedTenantId: fixtureB.tenantId,
        publication: ordinaryCreateInput("cross-tenant-create"),
      }),
    ).resolves.toEqual({
      outcome: "DENIED",
      code: "TENANT_SCOPE_NOT_FOUND",
    });
    await expect(
      editService().editPublicationDraft({
        trustedContext: trustedContextFor(fixtureA),
        mfaSessionReference: fixtureA.mfaSessionReference,
        requestedTenantId: fixtureA.tenantId,
        publicationId: createdB.publication.id,
        edit: ordinaryEditInput(1, "cross-tenant-edit"),
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "NOT_FOUND" });
    await expect(
      editService().editPublicationDraft({
        trustedContext: trustedContextFor(fixtureA),
        mfaSessionReference: fixtureA.mfaSessionReference,
        requestedTenantId: fixtureB.tenantId,
        publicationId: createdB.publication.id,
        edit: ordinaryEditInput(1, "cross-tenant-scope"),
      }),
    ).resolves.toEqual({
      outcome: "DENIED",
      code: "TENANT_SCOPE_NOT_FOUND",
    });
    await expect(publicationRow(createdB.publication.id)).resolves.toMatchObject({
      version: 1,
      title: createdB.publication.title,
    });
    await expect(publicationCount(fixtureA.tenantId)).resolves.toBe(1);
    await expect(publicationCount(fixtureB.tenantId)).resolves.toBe(1);
  });

  it("denies revoked grants even after an affirmative preflight without writes", async () => {
    const fixture = await createFixture();
    await getDatabase()
      .update(tables.roleGrants)
      .set({ revokedAt: new Date() })
      .where(eq(tables.roleGrants.id, fixture.createGrantId));

    const allowAll = {
      authorize: async () => ({ allowed: true }),
    };
    await expect(
      createService(allowAll).createPublication({
        trustedContext: trustedContextFor(fixture),
        mfaSessionReference: fixture.mfaSessionReference,
        requestedTenantId: fixture.tenantId,
        publication: ordinaryCreateInput("revoked-create"),
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "PERMISSION_DENIED" });
    await expect(publicationCount(fixture.tenantId)).resolves.toBe(0);

    const editFixture = await createFixture();
    const draft = await insertDraftPublication(editFixture);
    await getDatabase()
      .update(tables.roleGrants)
      .set({ revokedAt: new Date() })
      .where(eq(tables.roleGrants.id, editFixture.editGrantId));
    await expect(
      editService(allowAll).editPublicationDraft({
        trustedContext: trustedContextFor(editFixture),
        mfaSessionReference: editFixture.mfaSessionReference,
        requestedTenantId: editFixture.tenantId,
        publicationId: draft.id,
        edit: ordinaryEditInput(1, "revoked-edit"),
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "PERMISSION_DENIED" });
    await expect(publicationRow(draft.id)).resolves.toMatchObject({
      version: 1,
      title: draft.title,
    });
  });

  it("denies when a grant expires while waiting on a Tenant authority lock", async () => {
    const fixture = await createFixture({ createGrantExpiresInMs: 1500 });
    const holder = await beginClient();
    let committed = false;
    let mutation: Promise<unknown> = Promise.resolve();
    try {
      const holderPid = await backendPid(holder);
      await holder.query(
        "select id from tenants where id = $1 for update",
        [fixture.tenantId],
      );
      const expiry = new Date((await databaseNow()).getTime() + 1500);
      await getDatabase()
        .update(tables.roleGrants)
        .set({ expiresAt: expiry })
        .where(eq(tables.roleGrants.id, fixture.createGrantId));

      mutation = createExecutor().createAuthorizedPublication(
        requestFor(fixture, "publication.create"),
        fixture.tenantId,
        ordinaryCreateInput("authority-wait-expiry") as CanonicalPublicationDraftInput,
        fixture.mfaSessionReference,
      );
      await waitForBlockedStatement(holderPid, "tenants");
      await waitUntilDatabaseTimeAtOrAfter(expiry);
      await holder.query("commit");
      committed = true;
      await expect(mutation).resolves.toEqual({
        outcome: "DENIED",
        code: "PERMISSION_DENIED",
      });
    } finally {
      if (!committed) {
        await holder.query("rollback").catch(() => undefined);
      }
      holder.release();
      await Promise.allSettled([mutation]);
    }
    await expect(publicationCount(fixture.tenantId)).resolves.toBe(0);
  });

  it("denies an edit when its grant expires during the Publication resource-lock wait", async () => {
    const fixture = await createFixture({ editGrantExpiresInMs: 1500 });
    const draft = await insertDraftPublication(fixture);
    const expiry = new Date((await databaseNow()).getTime() + 1500);
    await getDatabase()
      .update(tables.roleGrants)
      .set({ expiresAt: expiry })
      .where(eq(tables.roleGrants.id, fixture.editGrantId));
    const holder = await beginClient();
    let committed = false;
    let mutation: Promise<unknown> = Promise.resolve();
    try {
      const holderPid = await backendPid(holder);
      await holder.query(
        "select id from publications where tenant_id = $1 and id = $2 for update",
        [fixture.tenantId, draft.id],
      );
      mutation = editExecutor().editAuthorizedPublication(
        requestFor(fixture, "publication.edit"),
        fixture.tenantId,
        draft.id,
        ordinaryEditInput(1, "resource-wait-grant-expiry"),
        fixture.mfaSessionReference,
      );
      await waitForBlockedStatement(holderPid, "publications");
      await waitUntilDatabaseTimeAtOrAfter(expiry);
      await holder.query("commit");
      committed = true;
      await expect(mutation).resolves.toEqual({
        outcome: "DENIED",
        code: "PERMISSION_DENIED",
      });
    } finally {
      if (!committed) {
        await holder.query("rollback").catch(() => undefined);
      }
      holder.release();
      await Promise.allSettled([mutation]);
    }
    await expect(publicationRow(draft.id)).resolves.toMatchObject({
      version: 1,
      title: draft.title,
      body: draft.body,
    });
  });

  it("denies an edit when its MFA session expires during the Publication resource-lock wait", async () => {
    const fixture = await createFixture({ sessionExpiresInMs: 1500 });
    const draft = await insertDraftPublication(fixture);
    const expiry = new Date((await databaseNow()).getTime() + 1500);
    await getDatabase()
      .update(tables.authSessions)
      .set({ expiresAt: expiry })
      .where(eq(tables.authSessions.id, fixture.sessionId));
    const holder = await beginClient();
    let committed = false;
    let mutation: Promise<unknown> = Promise.resolve();
    try {
      const holderPid = await backendPid(holder);
      await holder.query(
        "select id from publications where tenant_id = $1 and id = $2 for update",
        [fixture.tenantId, draft.id],
      );
      mutation = editExecutor().editAuthorizedPublication(
        requestFor(fixture, "publication.edit"),
        fixture.tenantId,
        draft.id,
        ordinaryEditInput(1, "resource-wait-mfa-expiry"),
        fixture.mfaSessionReference,
      );
      await waitForBlockedStatement(holderPid, "publications");
      await waitUntilDatabaseTimeAtOrAfter(expiry);
      await holder.query("commit");
      committed = true;
      await expect(mutation).resolves.toEqual({
        outcome: "DENIED",
        code: "PERMISSION_DENIED",
      });
    } finally {
      if (!committed) {
        await holder.query("rollback").catch(() => undefined);
      }
      holder.release();
      await Promise.allSettled([mutation]);
    }
    await expect(publicationRow(draft.id)).resolves.toMatchObject({
      version: 1,
      title: draft.title,
      body: draft.body,
    });
  });

  it("locks the publication module state through the mutation commit", async () => {
    const fixture = await createFixture();
    let releaseInsert: () => void = () => undefined;
    const insertMayProceed = new Promise<void>((resolve) => {
      releaseInsert = resolve;
    });
    let authorityLocked: () => void = () => undefined;
    const authorityIsLocked = new Promise<void>((resolve) => {
      authorityLocked = resolve;
    });
    let mutation: Promise<unknown> = Promise.resolve();
    try {
      mutation = createExecutor(async () => {
        authorityLocked();
        await insertMayProceed;
      }).createAuthorizedPublication(
        requestFor(fixture, "publication.create"),
        fixture.tenantId,
        ordinaryCreateInput("module-lock-first") as CanonicalPublicationDraftInput,
        fixture.mfaSessionReference,
      );
      await Promise.race([
        authorityIsLocked,
        mutation.then(() => {
          throw new Error("Publication creation completed before its gate opened.");
        }),
      ]);

      const disabler = await beginClient();
      try {
        await disabler.query("SET LOCAL lock_timeout = '250ms'");
        await expect(
          disabler.query(
            `update "tenant_module_states" set enabled = false, version = version + 1 where tenant_id = $1 and module = 'publication'`,
            [fixture.tenantId],
          ),
        ).rejects.toMatchObject({ code: "55P03" });
      } finally {
        await disabler.query("rollback").catch(() => undefined);
        disabler.release();
      }

      releaseInsert();
      await expect(mutation).resolves.toMatchObject({ outcome: "CREATED" });
    } finally {
      releaseInsert();
      await Promise.allSettled([mutation]);
    }

    await getDatabase()
      .update(tables.tenantModuleStates)
      .set({ enabled: false, version: 2 })
      .where(eq(tables.tenantModuleStates.tenantId, fixture.tenantId));
    await expect(
      createService().createPublication({
        trustedContext: trustedContextFor(fixture),
        mfaSessionReference: fixture.mfaSessionReference,
        requestedTenantId: fixture.tenantId,
        publication: ordinaryCreateInput("module-disabled-after"),
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "PERMISSION_DENIED" });
    await expect(publicationCount(fixture.tenantId)).resolves.toBe(1);
  });
});
