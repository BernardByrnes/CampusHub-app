import { randomUUID } from "node:crypto";

import { loadEnvConfig } from "@next/env";
import { and, eq, inArray, like, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ASSURANCE_LEVELS } from "@/domain/authorization/assurance-level";
import {
  CAPABILITY_MODULE_SCOPES,
  CAPABILITY_VALUES,
} from "@/domain/authorization/capability-vocabulary";
import { validateRequestContext } from "@/domain/authorization/context-policy";
import { RESOURCE_VISIBILITIES } from "@/domain/authorization/resource-visibility";
import type { ResourceReadViewer } from "@/domain/authorization/resource-read-policy";
import type {
  ResolvedTenantReadFacts,
} from "@/domain/authorization/publication-read-contract";
import {
  PUBLICATION_AUDIENCE_MODES,
  PUBLICATION_LIFECYCLES,
  PUBLICATION_PRIORITIES,
  PUBLICATION_TYPES,
} from "@/domain/content/publication";
import {
  decodePublicationCursor,
  encodePublicationCursor,
  type PublicationCollectionQuery,
} from "@/domain/content/publication-collection";
import { isUuid } from "@/domain/identifiers/uuid";
import { MEMBERSHIP_LIFECYCLE_STATUSES } from "@/domain/membership/membership";
import { GUILD_TERM_STATUSES } from "@/domain/governance/guild-term";
import { ROLE_GRANT_ROLES } from "@/domain/governance/role-grant";
import { TENANT_LIFECYCLE_STATUSES } from "@/domain/tenancy/tenant";
import type { CampusHubDatabase } from "@/server/db/client";
import { memberships } from "@/server/db/schema/membership";
import type { MembershipRow, NewMembershipRow } from "@/server/db/schema/membership";
import { authSessions, authTwoFactors, authUsers } from "@/server/db/schema/auth";
import { guildTerms, roleGrants } from "@/server/db/schema/governance";
import type {
  GuildTermRow,
  NewGuildTermRow,
  NewRoleGrantRow,
  RoleGrantRow,
} from "@/server/db/schema/governance";
import { publications } from "@/server/db/schema/publication";
import type {
  NewPublicationRow,
  PublicationRow,
} from "@/server/db/schema/publication";
import { tenants, tenantModuleStates } from "@/server/db/schema/tenant";
import type { NewTenantRow, TenantRow } from "@/server/db/schema/tenant";
import type { Pool } from "pg";

import type { RequestContextService } from "@/application/context/resolve-request-context";
import type { CreatePublicationDraftInput } from "@/domain/content/publication-draft";
import type {
  ReadPublicationInput,
  ReadPublicationService,
} from "@/application/content/read-publication";
import type {
  ListPublicationsInput,
  ListPublicationsService,
  PublicationExposureResolver,
} from "@/application/content/list-publications";
import {
  PersistedPublicationAudienceBatchResolver,
  type PublicationAudienceResolver,
} from "@/application/content/publication-read-resolvers";
import type { DrizzleMembershipRepository } from "@/server/repositories/membership-repository";
import type { DrizzlePublicationRepository } from "@/server/repositories/publication-repository";
import type { DrizzleTenantRepository } from "@/server/repositories/tenant-repository";
import type { DrizzleGuildTermRepository } from "@/server/repositories/guild-term-repository";
import type { DrizzleRoleGrantRepository } from "@/server/repositories/role-grant-repository";
import type { PostgresCapabilityAuthorizer } from "@/server/authorization/postgres-capability-authorizer";

const ROLLBACK_MARKER = "CAMPUSHUB_INTENTIONAL_ROLLBACK";
const READ_NOW = new Date("2026-01-15T12:00:00.000Z");
const CAPABILITY_NOW = new Date("2026-09-05T12:00:00.000Z");

function loadIntegrationEnvironment() {
  const originalNodeEnv = process.env.NODE_ENV;
  const mutableEnvironment = process.env as Record<
    string,
    string | undefined
  >;

  if (originalNodeEnv === "test") {
    mutableEnvironment.NODE_ENV = "development";
  }

  try {
    return loadEnvConfig(process.cwd());
  } finally {
    if (originalNodeEnv === "test") {
      mutableEnvironment.NODE_ENV = originalNodeEnv;
    }
  }
}

if (process.env.CAMPUSHUB_DB_INTEGRATION !== "1") {
  throw new Error(
    "Real database integration is opt-in. Set CAMPUSHUB_DB_INTEGRATION=1.",
  );
}

const databaseUrlBeforeLoad = process.env.DATABASE_URL;
const loadedEnvironment = loadIntegrationEnvironment();
const localEnvFile = loadedEnvironment.loadedEnvFiles.find(
  (file) => file.path === ".env.local",
);
const localDatabaseUrl = localEnvFile?.env?.DATABASE_URL;

if (!localDatabaseUrl) {
  throw new Error(".env.local must provide DATABASE_URL for integration tests.");
}

if (
  databaseUrlBeforeLoad !== undefined &&
  databaseUrlBeforeLoad !== localDatabaseUrl
) {
  throw new Error(
    "A conflicting process DATABASE_URL is set; use the ignored .env.local value.",
  );
}

const configuredDatabaseUrl = process.env.DATABASE_URL;
if (
  typeof configuredDatabaseUrl !== "string" ||
  configuredDatabaseUrl.includes("PASTE_SUPABASE_CONNECTION_STRING_HERE")
) {
  throw new Error("DATABASE_URL is missing or still contains the placeholder.");
}

const parsedDatabaseUrl = new URL(configuredDatabaseUrl);
if (
  (parsedDatabaseUrl.protocol !== "postgres:" &&
    parsedDatabaseUrl.protocol !== "postgresql:") ||
  !parsedDatabaseUrl.hostname.endsWith(".pooler.supabase.com") ||
  parsedDatabaseUrl.port !== "5432"
) {
  throw new Error(
    "Integration tests require the Supabase Supavisor Session Pooler on port 5432.",
  );
}

const runPrefix = `campushub-it-${Date.now().toString(36)}-${randomUUID()
  .slice(0, 8)
  .toLowerCase()}`;

let databaseHandle: CampusHubDatabase | undefined;
let connectionPool: Pool | undefined;
let tenantRepository: DrizzleTenantRepository | undefined;
let membershipRepository: DrizzleMembershipRepository | undefined;
let guildTermRepository: DrizzleGuildTermRepository | undefined;
let roleGrantRepository: DrizzleRoleGrantRepository | undefined;
let capabilityAuthorizer: PostgresCapabilityAuthorizer | undefined;
let publicationRepository: DrizzlePublicationRepository | undefined;
let contextService: RequestContextService | undefined;
let readPublicationService: ReadPublicationService | undefined;
let readPublicationServiceClass: typeof ReadPublicationService | undefined;
let listPublicationsService: ListPublicationsService | undefined;
let listPublicationsServiceClass: typeof ListPublicationsService | undefined;
let serverVersion = "";
let currentDatabaseName = "";
let sequence = 0;
const syntheticTenantIds = new Set<string>();
const syntheticAuthUserIds = new Set<string>();

function getDatabase(): CampusHubDatabase {
  if (!databaseHandle) {
    throw new Error("Database was not initialized.");
  }

  return databaseHandle;
}

function getTenantRepository(): DrizzleTenantRepository {
  if (!tenantRepository) {
    throw new Error("Tenant repository was not initialized.");
  }

  return tenantRepository;
}

function getMembershipRepository(): DrizzleMembershipRepository {
  if (!membershipRepository) {
    throw new Error("Membership repository was not initialized.");
  }

  return membershipRepository;
}

function getGuildTermRepository(): DrizzleGuildTermRepository {
  if (!guildTermRepository) {
    throw new Error("Guild Term repository was not initialized.");
  }

  return guildTermRepository;
}

function getRoleGrantRepository(): DrizzleRoleGrantRepository {
  if (!roleGrantRepository) {
    throw new Error("Role Grant repository was not initialized.");
  }

  return roleGrantRepository;
}

function getCapabilityAuthorizer(): PostgresCapabilityAuthorizer {
  if (!capabilityAuthorizer) {
    throw new Error("Capability authorizer was not initialized.");
  }

  return capabilityAuthorizer;
}

function getPublicationRepository(): DrizzlePublicationRepository {
  if (!publicationRepository) {
    throw new Error("Publication repository was not initialized.");
  }

  return publicationRepository;
}

function getContextService(): RequestContextService {
  if (!contextService) {
    throw new Error("Request context service was not initialized.");
  }

  return contextService;
}

function getReadPublicationService(): ReadPublicationService {
  if (!readPublicationService) {
    throw new Error("Publication read service was not initialized.");
  }

  return readPublicationService;
}

function createCountingReadPublicationService(
  calls: Array<readonly [string, string]>,
  dependencyOverrides: Partial<{
    exposureResolver: PublicationExposureResolver | undefined;
    audienceResolver: PublicationAudienceResolver | undefined;
  }> = {},
): ReadPublicationService {
  if (!readPublicationServiceClass) {
    throw new Error("Publication read service class was not initialized.");
  }

  const exposureResolver: PublicationExposureResolver = {
    resolveExposure: (candidates) =>
      new Map(candidates.map((candidate) => [candidate.id, "READABLE" as const])),
  };
  const audienceResolver: PublicationAudienceResolver = {
    resolveAudience: () => ({ evaluated: true, eligible: true }),
  };

  return new readPublicationServiceClass({
    publications: {
      findPublicationByIdForTenant: async (tenantId, publicationId) => {
        calls.push([tenantId, publicationId]);
        return getPublicationRepository().findPublicationByIdForTenant(
          tenantId,
          publicationId,
        );
      },
    },
    exposureResolver,
    audienceResolver,
    ...dependencyOverrides,
  });
}

function getListPublicationsService(): ListPublicationsService {
  if (!listPublicationsService) {
    throw new Error("Publication collection service was not initialized.");
  }

  return listPublicationsService;
}

function createCountingListPublicationsService(
  queries: PublicationCollectionQuery[],
  exposureResolver: PublicationExposureResolver = {
    resolveExposure: (candidates) =>
      new Map(candidates.map((candidate) => [candidate.id, "READABLE"])),
  },
): ListPublicationsService {
  if (!listPublicationsServiceClass) {
    throw new Error("Publication collection service class was not initialized.");
  }

  return new listPublicationsServiceClass({
    publications: {
      listPublicationCandidatesForTenant: async (query) => {
        queries.push(query);
        return getPublicationRepository().listPublicationCandidatesForTenant(
          query,
        );
      },
    },
    exposureResolver,
    audienceBatchResolver: new PersistedPublicationAudienceBatchResolver({
      publications: getPublicationRepository(),
      memberships: getMembershipRepository(),
    }),
  });
}

function readFacts(
  tenantId: string,
  overrides: Partial<ResolvedTenantReadFacts> = {},
): ResolvedTenantReadFacts {
  return {
    tenantId,
    tenantStatus: "active",
    publicSurfacePermitted: true,
    onLeaveReadEnabled: true,
    alumniPublicReadEnabled: true,
    ...overrides,
  };
}

async function membershipViewerFor(
  tenant: TenantRow,
  membership: MembershipRow,
): Promise<ResourceReadViewer> {
  const resolution = await getContextService().resolveRequestContext(
    { identitySubjectId: membership.identitySubjectId },
    { tenantId: tenant.id },
  );

  if (!resolution.resolved) {
    throw new Error(`Could not resolve synthetic Membership: ${resolution.code}`);
  }

  return { kind: "membership", context: resolution.context };
}

function anonymousViewerFor(tenantId: string): ResourceReadViewer {
  return { kind: "anonymous", tenantId };
}

function readInput(
  tenantId: string,
  publicationId: string,
  viewer: ResourceReadViewer,
  overrides: Partial<ReadPublicationInput> = {},
): ReadPublicationInput {
  return {
    tenantId,
    publicationId,
    viewer,
    tenantFacts: readFacts(tenantId),
    now: READ_NOW,
    ...overrides,
  };
}

function listInput(
  tenantId: string,
  viewer: ResourceReadViewer,
  overrides: Partial<ListPublicationsInput> = {},
): ListPublicationsInput {
  return {
    tenantId,
    surface: "ACTIVE",
    viewer,
    tenantFacts: readFacts(tenantId),
    now: READ_NOW,
    ...overrides,
  };
}

function nextSlug(label: string): string {
  sequence += 1;
  return `${runPrefix}-${label}-${sequence}`;
}

function nextIdentity(label: string): string {
  sequence += 1;
  return `${runPrefix}-${label}-${sequence}`;
}

function requireValue<T>(value: T | null, message: string): T {
  if (value === null) {
    throw new Error(message);
  }

  return value;
}

function getPostgresCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }

  const candidate = error as {
    code?: unknown;
    cause?: unknown;
  };
  if (typeof candidate.code === "string") {
    return candidate.code;
  }

  return getPostgresCode(candidate.cause);
}

async function expectPostgresCode(
  operation: () => Promise<unknown>,
  expectedCode: string,
): Promise<void> {
  let caught: unknown;

  try {
    await operation();
  } catch (error) {
    caught = error;
  }

  expect(caught, `Expected PostgreSQL error ${expectedCode}`).toBeDefined();
  expect(getPostgresCode(caught)).toBe(expectedCode);
}

async function createTenant(
  overrides: Partial<NewTenantRow> = {},
): Promise<TenantRow> {
  const values: NewTenantRow = {
    slug: nextSlug("tenant"),
    displayName: `Synthetic ${runPrefix}`,
    status: "active",
    timezone: "Africa/Kampala",
    ...overrides,
  };
  const rows = await getDatabase().insert(tenants).values(values).returning();
  const row = rows[0];

  if (!row) {
    throw new Error("Tenant insert returned no row.");
  }

  syntheticTenantIds.add(row.id);
  return row;
}

async function createMembership(
  tenantId: string,
  overrides: Partial<NewMembershipRow> = {},
): Promise<MembershipRow> {
  const values: NewMembershipRow = {
    tenantId,
    identitySubjectId: nextIdentity("identity"),
    assuranceLevel: "L2",
    lifecycle: "verified",
    ...overrides,
  };
  const rows = await getDatabase()
    .insert(memberships)
    .values(values)
    .returning();
  const row = rows[0];

  if (!row) {
    throw new Error("Membership insert returned no row.");
  }

  return row;
}

async function createGuildTerm(
  tenantId: string,
  overrides: Partial<NewGuildTermRow> = {},
): Promise<GuildTermRow> {
  const values: NewGuildTermRow = {
    tenantId,
    label: `Synthetic Guild Term ${runPrefix}`,
    startsAt: new Date("2026-01-01T00:00:00.000Z"),
    endsAt: new Date("2026-12-31T23:59:59.000Z"),
    status: "active",
    ...overrides,
  };
  const rows = await getDatabase().insert(guildTerms).values(values).returning();
  const row = rows[0];

  if (!row) {
    throw new Error("Guild Term insert returned no row.");
  }

  return row;
}

async function createRoleGrant(
  tenantId: string,
  guildTermId: string,
  membershipId: string,
  overrides: Partial<NewRoleGrantRow> = {},
): Promise<RoleGrantRow> {
  const values: NewRoleGrantRow = {
    tenantId,
    guildTermId,
    membershipId,
    role: "publisher",
    capability: "publication.create",
    moduleScope: "publication",
    expiresAt: new Date("2026-12-01T00:00:00.000Z"),
    ...overrides,
  };
  const rows = await getDatabase().insert(roleGrants).values(values).returning();
  const row = rows[0];

  if (!row) {
    throw new Error("Role Grant insert returned no row.");
  }

  return row;
}

async function createSyntheticMfaSession(
  identitySubjectId: string,
): Promise<Readonly<{ identitySubjectId: string; sessionId: string }>> {
  syntheticAuthUserIds.add(identitySubjectId);
  await getDatabase().insert(authUsers).values({
    id: identitySubjectId,
    name: `Synthetic MFA fixture ${runPrefix}`,
    email: `${identitySubjectId}@example.invalid`,
    emailVerified: false,
    twoFactorEnabled: true,
  });
  await getDatabase().insert(authTwoFactors).values({
    id: randomUUID(),
    userId: identitySubjectId,
    secret: "synthetic-test-only-not-a-secret",
    backupCodes: "[]",
    verified: true,
  });
  const createdAt = new Date("2026-01-01T00:00:00.000Z");
  const sessionRows = await getDatabase()
    .insert(authSessions)
    .values({
      id: randomUUID(),
      token: `synthetic-token-${randomUUID()}`,
      userId: identitySubjectId,
      createdAt,
      updatedAt: createdAt,
      mfaVerifiedAt: createdAt,
      expiresAt: new Date("2099-01-01T00:00:00.000Z"),
    })
    .returning({ id: authSessions.id });
  const sessionId = sessionRows[0]?.id;
  if (sessionId === undefined) {
    throw new Error("Synthetic MFA session insert returned no row.");
  }
  return { identitySubjectId, sessionId };
}

async function createPublication(
  tenantId: string,
  overrides: Partial<NewPublicationRow> = {},
): Promise<PublicationRow> {
  const values: NewPublicationRow = {
    tenantId,
    type: "news",
    title: `Synthetic Publication ${runPrefix}`,
    body: `Synthetic publication body ${runPrefix}`,
    priority: "standard",
    visibility: "MEMBERS",
    lifecycle: "draft",
    audienceMode: "entire_tenant",
    authorOfficeLabel: "Guild Communications Office",
    publishAt: null,
    expiresAt: null,
    ...overrides,
  };
  const rows = await getDatabase()
    .insert(publications)
    .values(values)
    .returning();
  const row = rows[0];

  if (!row) {
    throw new Error("Publication insert returned no row.");
  }

  return row;
}

async function insertRawTenant(values: {
  slug: string;
  displayName?: string;
  status?: string;
  timezone?: string;
}): Promise<void> {
  await getDatabase().execute(sql`
    insert into "tenants" ("slug", "display_name", "status", "timezone")
    values (
      ${values.slug},
      ${values.displayName ?? `Synthetic ${runPrefix}`},
      ${values.status ?? "active"},
      ${values.timezone ?? "Africa/Kampala"}
    )
  `);
}

async function insertRawMembership(values: {
  tenantId: string;
  identitySubjectId: string;
  assuranceLevel?: string;
  lifecycle?: string;
}): Promise<void> {
  await getDatabase().execute(sql`
    insert into "memberships" (
      "tenant_id",
      "identity_subject_id",
      "assurance_level",
      "lifecycle"
    )
    values (
      ${values.tenantId},
      ${values.identitySubjectId},
      ${values.assuranceLevel ?? "L2"},
      ${values.lifecycle ?? "verified"}
    )
  `);
}

async function insertRawPublication(values: {
  tenantId?: string | null;
  type?: string;
  title?: string;
  body?: string;
  priority?: string;
  visibility?: string;
  lifecycle?: string;
  audienceMode?: string | null;
  authorOfficeLabel?: string | null;
  publishAt?: Date | null;
  expiresAt?: Date | null;
}): Promise<void> {
  await getDatabase().execute(sql`
    insert into "publications" (
      "tenant_id",
      "type",
      "title",
      "body",
      "priority",
      "visibility",
      "lifecycle",
      "audience_mode",
      "author_office_label",
      "publish_at",
      "expires_at"
    )
    values (
      ${values.tenantId ?? null},
      ${values.type ?? "news"},
      ${values.title ?? `Synthetic Publication ${runPrefix}`},
      ${values.body ?? `Synthetic publication body ${runPrefix}`},
      ${values.priority ?? "standard"},
      ${values.visibility ?? "MEMBERS"},
      ${values.lifecycle ?? "draft"},
      ${values.audienceMode === undefined ? "entire_tenant" : values.audienceMode},
      ${values.authorOfficeLabel === undefined ? `Synthetic Guild Communications Office` : values.authorOfficeLabel},
      ${values.publishAt ?? null},
      ${values.expiresAt ?? null}
    )
  `);
}

beforeAll(async () => {
  const databaseModule = await import("@/server/db/client");
  const tenantRepositoryModule = await import(
    "@/server/repositories/tenant-repository"
  );
  const membershipRepositoryModule = await import(
    "@/server/repositories/membership-repository"
  );
  const publicationRepositoryModule = await import(
    "@/server/repositories/publication-repository"
  );
  const guildTermRepositoryModule = await import(
    "@/server/repositories/guild-term-repository"
  );
  const roleGrantRepositoryModule = await import(
    "@/server/repositories/role-grant-repository"
  );
  const capabilityAuthorizerModule = await import(
    "@/server/authorization/postgres-capability-authorizer"
  );
  const contextModule = await import(
    "@/application/context/resolve-request-context"
  );
  const publicationReadModule = await import(
    "@/application/content/read-publication"
  );
  const publicationReadResolversModule = await import(
    "@/application/content/publication-read-resolvers"
  );
  const publicationCollectionModule = await import(
    "@/application/content/list-publications"
  );

  databaseHandle = databaseModule.db;
  connectionPool = databaseModule.pool;
  tenantRepository = new tenantRepositoryModule.DrizzleTenantRepository(
    databaseHandle,
  );
  membershipRepository =
    new membershipRepositoryModule.DrizzleMembershipRepository(databaseHandle);
  guildTermRepository = new guildTermRepositoryModule.DrizzleGuildTermRepository(
    databaseHandle,
  );
  roleGrantRepository = new roleGrantRepositoryModule.DrizzleRoleGrantRepository(
    databaseHandle,
  );
  capabilityAuthorizer = new capabilityAuthorizerModule.PostgresCapabilityAuthorizer({
    tenants: tenantRepository,
    memberships: membershipRepository,
    guildTerms: getGuildTermRepository(),
    roleGrants: getRoleGrantRepository(),
    clock: { now: () => CAPABILITY_NOW },
  });
  publicationRepository =
    new publicationRepositoryModule.DrizzlePublicationRepository(databaseHandle);
  contextService = new contextModule.RequestContextService({
    tenants: tenantRepository,
    memberships: membershipRepository,
  });
  readPublicationService = new publicationReadModule.ReadPublicationService({
    publications: getPublicationRepository(),
    exposureResolver: {
      resolveExposure: (candidates) =>
        new Map(candidates.map((candidate) => [candidate.id, "READABLE" as const])),
    },
    audienceResolver: new publicationReadResolversModule.PersistedPublicationAudienceResolver({
      publications: getPublicationRepository(),
      memberships: getMembershipRepository(),
    }),
  });
  readPublicationServiceClass = publicationReadModule.ReadPublicationService;
  listPublicationsService = new publicationCollectionModule.ListPublicationsService({
    publications: getPublicationRepository(),
    exposureResolver: {
      resolveExposure: (candidates) =>
        new Map(
          candidates.map((candidate) => [candidate.id, "READABLE" as const]),
        ),
    },
    audienceBatchResolver: new publicationReadResolversModule.PersistedPublicationAudienceBatchResolver({
      publications: getPublicationRepository(),
      memberships: getMembershipRepository(),
    }),
  });
  listPublicationsServiceClass =
    publicationCollectionModule.ListPublicationsService;

  const connectionResult = await databaseHandle.execute(sql`
    select current_database() as database_name, version() as server_version
  `);
  const connectionRow = connectionResult.rows[0] as
    | { database_name: string; server_version: string }
    | undefined;

  if (!connectionRow) {
    throw new Error("PostgreSQL connectivity query returned no row.");
  }

  currentDatabaseName = connectionRow.database_name;
  serverVersion = connectionRow.server_version;
});

afterAll(async () => {
  if (!databaseHandle) {
    await connectionPool?.end();
    return;
  }

  try {
    if (syntheticTenantIds.size > 0) {
      await databaseHandle
        .delete(roleGrants)
        .where(inArray(roleGrants.tenantId, [...syntheticTenantIds]));
      await databaseHandle
        .delete(guildTerms)
        .where(inArray(guildTerms.tenantId, [...syntheticTenantIds]));
      await databaseHandle
        .delete(publications)
        .where(inArray(publications.tenantId, [...syntheticTenantIds]));
      await databaseHandle
        .delete(tenantModuleStates)
        .where(
          inArray(tenantModuleStates.tenantId, [...syntheticTenantIds]),
        );
    }
    await databaseHandle
      .delete(memberships)
      .where(like(memberships.identitySubjectId, `${runPrefix}%`));
    await databaseHandle
      .delete(tenants)
      .where(like(tenants.slug, `${runPrefix}%`));
    if (syntheticAuthUserIds.size > 0) {
      await databaseHandle
        .delete(authUsers)
        .where(inArray(authUsers.id, [...syntheticAuthUserIds]));
    }
  } finally {
    await connectionPool?.end();
  }
});

describe("real Supabase PostgreSQL foundation", () => {
  it("connects through the Session Pooler and exposes the expected foundation", async () => {
    expect(currentDatabaseName).toBeTruthy();
    expect(serverVersion).toMatch(/^PostgreSQL \d+/);

    const selectOne = await getDatabase().execute(sql`select 1 as ok`);
    expect((selectOne.rows[0] as { ok: number }).ok).toBe(1);

    const tableResult = await getDatabase().execute(sql`
      select table_name
      from information_schema.tables
      where table_schema = 'public'
        and table_name in ('tenants', 'memberships', 'publications', 'guild_terms', 'role_grants')
      order by table_name
    `);
    expect(tableResult.rows.map((row) => String(row.table_name))).toEqual([
      "guild_terms",
      "memberships",
      "publications",
      "role_grants",
      "tenants",
    ]);

    const enumResult = await getDatabase().execute(sql`
      select
        t.typname as enum_name,
        e.enumlabel as enum_value
      from pg_type t
      join pg_namespace n on n.oid = t.typnamespace
      join pg_enum e on e.enumtypid = t.oid
      where n.nspname = 'public'
        and t.typname in (
          'tenant_lifecycle',
          'membership_lifecycle',
          'membership_assurance_level',
          'publication_type',
          'publication_lifecycle',
          'publication_visibility',
          'publication_priority',
          'publication_audience_mode',
          'guild_term_status',
          'role_grant_role',
          'role_grant_capability',
          'role_grant_module_scope'
        )
      order by t.typname, e.enumsortorder
    `);
    const enums = new Map<string, string[]>();
    for (const row of enumResult.rows) {
      const enumName = String(row.enum_name);
      const enumValues = enums.get(enumName) ?? [];
      enumValues.push(String(row.enum_value));
      enums.set(enumName, enumValues);
    }
    expect(enums.get("tenant_lifecycle")).toEqual([...TENANT_LIFECYCLE_STATUSES]);
    expect(enums.get("membership_lifecycle")).toEqual([
      ...MEMBERSHIP_LIFECYCLE_STATUSES,
    ]);
    expect(enums.get("membership_assurance_level")).toEqual([
      ...ASSURANCE_LEVELS,
    ]);
    expect(enums.get("publication_type")).toEqual([...PUBLICATION_TYPES]);
    expect(enums.get("publication_priority")).toEqual([
      ...PUBLICATION_PRIORITIES,
    ]);
    expect(enums.get("publication_lifecycle")).toEqual([
      ...PUBLICATION_LIFECYCLES,
    ]);
    expect(enums.get("publication_visibility")).toEqual([
      ...RESOURCE_VISIBILITIES,
    ]);
    expect(enums.get("publication_audience_mode")).toEqual([
      ...PUBLICATION_AUDIENCE_MODES,
    ]);
    expect(enums.get("guild_term_status")).toEqual([...GUILD_TERM_STATUSES]);
    expect(enums.get("role_grant_role")).toEqual([...ROLE_GRANT_ROLES]);
    expect(enums.get("role_grant_capability")).toEqual([...CAPABILITY_VALUES]);
    expect(enums.get("role_grant_module_scope")).toEqual([
      ...CAPABILITY_MODULE_SCOPES,
    ]);

    const indexResult = await getDatabase().execute(sql`
      select indexname
      from pg_indexes
      where schemaname = 'public'
        and indexname in (
          'tenants_slug_unique',
          'memberships_tenant_id_id_unique',
          'memberships_tenant_identity_unique',
          'guild_terms_one_active_per_tenant',
          'guild_terms_tenant_status',
          'role_grants_tenant_membership_capability',
          'publications_tenant_id_id',
          'publications_tenant_collection_order',
          'publications_tenant_lifecycle'
        )
      order by indexname
    `);
    expect(indexResult.rows.map((row) => String(row.indexname))).toEqual([
      "guild_terms_one_active_per_tenant",
      "guild_terms_tenant_status",
      "memberships_tenant_id_id_unique",
      "memberships_tenant_identity_unique",
      "publications_tenant_collection_order",
      "publications_tenant_id_id",
      "publications_tenant_lifecycle",
      "role_grants_tenant_membership_capability",
      "tenants_slug_unique",
    ]);

    const journalResult = await getDatabase().execute(sql`
      select count(*)::int as migration_count
      from "drizzle"."__drizzle_migrations"
    `);
    expect(
      Number(
        (journalResult.rows[0] as { migration_count: number }).migration_count,
      ),
    ).toBe(11);
  });

  it("generates distinct UUID defaults for Tenant and Membership", async () => {
    const tenant = await createTenant();
    const membership = await createMembership(tenant.id);

    expect(isUuid(tenant.id)).toBe(true);
    expect(isUuid(membership.id)).toBe(true);
    expect(tenant.id).not.toBe(membership.id);
  });

  it("generates a Publication UUID and round-trips exact fields", async () => {
    const tenant = await createTenant({ slug: nextSlug("publication-round-trip") });
    const inserted = await createPublication(tenant.id, {
      type: "notice",
      title: "Synthetic notice",
      body: "Synthetic notice body",
      priority: "priority",
      visibility: "PUBLIC",
      lifecycle: "published",
      audienceMode: "targeted",
      authorOfficeLabel: "Guild President's Office",
      publishAt: new Date("2030-01-15T09:30:00.000Z"),
      expiresAt: new Date("2030-02-15T09:30:00.000Z"),
    });
    const created = requireValue(
      await getPublicationRepository().findPublicationByIdForTenant(
        tenant.id,
        inserted.id,
      ),
      "Publication repository did not return the inserted row.",
    );

    expect(isUuid(created.id)).toBe(true);
    expect(created).toMatchObject({
      tenantId: tenant.id,
      type: "notice",
      title: "Synthetic notice",
      body: "Synthetic notice body",
      priority: "priority",
      visibility: "PUBLIC",
      lifecycle: "published",
      audienceMode: "targeted",
      authorOfficeLabel: "Guild President's Office",
    });
    expect(created.publishAt).toEqual(new Date("2030-01-15T09:30:00.000Z"));
    expect(created.expiresAt).toEqual(new Date("2030-02-15T09:30:00.000Z"));
    expect(created.createdAt).toBeInstanceOf(Date);
    expect(created.updatedAt).toBeInstanceOf(Date);

    const read = requireValue(
      await getPublicationRepository().findPublicationByIdForTenant(
        tenant.id,
        created.id,
      ),
      "Publication repository did not return the round-tripped row.",
    );
    expect(read).toEqual(created);
  });

  it("uses the standard priority default and nullable timestamps for drafts", async () => {
    const tenant = await createTenant({ slug: nextSlug("publication-draft-defaults") });
    const inserted = await createPublication(tenant.id, {
      authorOfficeLabel: "Sports Office",
    });
    const created = requireValue(
      await getPublicationRepository().findPublicationByIdForTenant(
        tenant.id,
        inserted.id,
      ),
      "Publication draft defaults were not returned.",
    );

    expect(created.priority).toBe("standard");
    expect(created.publishAt).toBeNull();
    expect(created.expiresAt).toBeNull();

    const persisted = await getDatabase()
      .select({
        priority: publications.priority,
        audienceMode: publications.audienceMode,
        authorOfficeLabel: publications.authorOfficeLabel,
        publishAt: publications.publishAt,
        expiresAt: publications.expiresAt,
      })
      .from(publications)
      .where(eq(publications.id, created.id));
    expect(persisted[0]).toEqual({
      priority: "standard",
      audienceMode: "entire_tenant",
      authorOfficeLabel: "Sports Office",
      publishAt: null,
      expiresAt: null,
    });
  });

  it("rejects a Publication referencing a nonexistent Tenant", async () => {
    await expectPostgresCode(
      () =>
        getDatabase()
          .insert(publications)
          .values({
            tenantId: randomUUID(),
            type: "news",
            title: "Synthetic foreign publication",
            body: "This insert must fail at the Tenant foreign key.",
            priority: "standard",
            visibility: "MEMBERS",
            lifecycle: "draft",
            audienceMode: "entire_tenant",
            authorOfficeLabel: "Guild Communications Office",
            publishAt: null,
            expiresAt: null,
          }),
      "23503",
    );
  });

  it("creates Publications only through a matching trusted Tenant context", async () => {
    const tenantA = await createTenant({ slug: nextSlug("create-context-a") });
    const tenantB = await createTenant({ slug: nextSlug("create-context-b") });
    const identitySubjectId = nextIdentity("create-context");
    const membershipA = await createMembership(tenantA.id, {
      identitySubjectId,
      assuranceLevel: "L2",
      lifecycle: "verified",
    });
    await createMembership(tenantB.id, {
      identitySubjectId,
      assuranceLevel: "L2",
      lifecycle: "verified",
    });
    const termA = await createGuildTerm(tenantA.id);
    await createRoleGrant(tenantA.id, termA.id, membershipA.id);
    await getDatabase().insert(tenantModuleStates).values({
      tenantId: tenantA.id,
      module: "publication",
      enabled: true,
      version: 1,
    });
    const mfaSessionReference = await createSyntheticMfaSession(identitySubjectId);

    const contextResolution = await getContextService().resolveRequestContext(
      { identitySubjectId },
      { tenantId: tenantA.id },
    );
    if (!contextResolution.resolved) {
      throw new Error("Tenant A trusted context did not resolve.");
    }

    const { CreatePublicationService } = await import(
      "@/application/content/create-publication"
    );
    const { PostgresAuthorizedPublicationCreateExecutor } = await import(
      "@/server/authorization/postgres-authorized-publication-create"
    );
    const service = new CreatePublicationService({
      capabilityAuthorizer: getCapabilityAuthorizer(),
      authorizedPublicationCreate:
        new PostgresAuthorizedPublicationCreateExecutor(
          {
            database: getDatabase(),
            authorizer: getCapabilityAuthorizer(),
          },
        ),
    });
    const publicationInput: CreatePublicationDraftInput = {
      type: "notice",
      title: `Trusted Tenant A create ${runPrefix}`,
      body: "Created through the matching trusted Tenant context.",
      audienceMode: "entire_tenant",
      authorOfficeLabel: "Guild Communications Office",
    };

    const created = await service.createPublication({
      trustedContext: contextResolution.context,
      mfaSessionReference,
      requestedTenantId: tenantA.id,
      publication: publicationInput,
    });
    expect(created.outcome).toBe("CREATED");
    if (created.outcome !== "CREATED") {
      throw new Error("Matching trusted Tenant create was denied.");
    }
    expect(created.publication).toMatchObject({
      tenantId: tenantA.id,
      title: publicationInput.title,
    });

    const persistedInA = await getPublicationRepository().findPublicationByIdForTenant(
      tenantA.id,
      created.publication.id,
    );
    expect(persistedInA).toMatchObject({
      id: created.publication.id,
      tenantId: tenantA.id,
    });
    await expect(
      getPublicationRepository().findPublicationByIdForTenant(
        tenantB.id,
        created.publication.id,
      ),
    ).resolves.toBeNull();

    await expect(
      service.createPublication({
        trustedContext: contextResolution.context,
        mfaSessionReference,
        requestedTenantId: tenantB.id,
        publication: {
          ...publicationInput,
          title: `Rejected Tenant B create ${runPrefix}`,
        },
      }),
    ).resolves.toEqual({
      outcome: "DENIED",
      code: "TENANT_SCOPE_NOT_FOUND",
    });
    const tenantBRows = await getDatabase()
      .select({ id: publications.id })
      .from(publications)
      .where(eq(publications.title, `Rejected Tenant B create ${runPrefix}`));
    expect(tenantBRows).toEqual([]);

    await expect(
      service.createPublication({
        trustedContext: contextResolution.context,
        mfaSessionReference,
        requestedTenantId: "banana",
        publication: publicationInput,
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });

    await expectPostgresCode(
      () =>
        getDatabase()
          .insert(publications)
          .values({
            tenantId: randomUUID(),
            version: 1,
            type: publicationInput.type,
            title: `Foreign FK create ${runPrefix}`,
            body: publicationInput.body,
            priority: "standard",
            visibility: "MEMBERS",
            lifecycle: "draft",
            audienceMode: publicationInput.audienceMode,
            authorOfficeLabel: publicationInput.authorOfficeLabel,
            publishAt: null,
            expiresAt: null,
          }),
      "23503",
    );
  });

  it("authorizes only current Membership-backed grants within each Tenant", async () => {
    const tenantA = await createTenant({ slug: nextSlug("capability-a") });
    const tenantB = await createTenant({ slug: nextSlug("capability-b") });
    const identitySubjectId = nextIdentity("capability-same-identity");
    const membershipA = await createMembership(tenantA.id, {
      identitySubjectId,
      lifecycle: "verified",
    });
    const membershipB = await createMembership(tenantB.id, {
      identitySubjectId,
      lifecycle: "verified",
    });
    const termA = await createGuildTerm(tenantA.id);
    const termB = await createGuildTerm(tenantB.id);
    const grantA = await createRoleGrant(tenantA.id, termA.id, membershipA.id, {
      createdAt: CAPABILITY_NOW,
    });
    await createRoleGrant(tenantB.id, termB.id, membershipB.id);

    const authorizationRequest = (
      tenant: TenantRow,
      membership: MembershipRow,
    ) => ({
      actor: {
        identitySubjectId: membership.identitySubjectId,
        tenantId: tenant.id,
        membershipId: membership.id,
      },
      context: {
        tenantStatus: tenant.status,
        membershipStatus: membership.lifecycle,
        assuranceLevel: membership.assuranceLevel,
      },
      capability: "publication.create" as const,
      scope: {
        tenantId: tenant.id,
        module: "publication" as const,
        resource: "publication",
      },
    });

    await expect(
      getCapabilityAuthorizer().authorize(
        authorizationRequest(tenantA, membershipA),
      ),
    ).resolves.toEqual({ allowed: true });
    await expect(
      getCapabilityAuthorizer().authorize(
        authorizationRequest(tenantB, membershipB),
      ),
    ).resolves.toEqual({ allowed: true });

    await getDatabase()
      .update(roleGrants)
      .set({ revokedAt: CAPABILITY_NOW })
      .where(eq(roleGrants.id, grantA.id));
    await expect(
      getCapabilityAuthorizer().authorize(
        authorizationRequest(tenantA, membershipA),
      ),
    ).resolves.toEqual({ allowed: false });
    await expect(
      getCapabilityAuthorizer().authorize(
        authorizationRequest(tenantB, membershipB),
      ),
    ).resolves.toEqual({ allowed: true });

    await getDatabase()
      .update(guildTerms)
      .set({ status: "closed" })
      .where(eq(guildTerms.id, termB.id));
    await expect(
      getCapabilityAuthorizer().authorize(
        authorizationRequest(tenantB, membershipB),
      ),
    ).resolves.toEqual({ allowed: false });

    const tenantExpired = await createTenant({ slug: nextSlug("capability-expired") });
    const membershipExpired = await createMembership(tenantExpired.id, {
      identitySubjectId: nextIdentity("capability-expired"),
    });
    const termExpired = await createGuildTerm(tenantExpired.id);
    await createRoleGrant(tenantExpired.id, termExpired.id, membershipExpired.id, {
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
      expiresAt: new Date("2026-02-01T00:00:00.000Z"),
    });
    await expect(
      getCapabilityAuthorizer().authorize(
        authorizationRequest(tenantExpired, membershipExpired),
      ),
    ).resolves.toEqual({ allowed: false });

    const tenantBeyondTerm = await createTenant({ slug: nextSlug("capability-term-bound") });
    const membershipBeyondTerm = await createMembership(tenantBeyondTerm.id, {
      identitySubjectId: nextIdentity("capability-term-bound"),
    });
    const termBeyondTerm = await createGuildTerm(tenantBeyondTerm.id);
    await createRoleGrant(
      tenantBeyondTerm.id,
      termBeyondTerm.id,
      membershipBeyondTerm.id,
      {
        expiresAt: new Date("2027-01-01T00:00:00.000Z"),
      },
    );
    await expect(
      getCapabilityAuthorizer().authorize(
        authorizationRequest(tenantBeyondTerm, membershipBeyondTerm),
      ),
    ).resolves.toEqual({ allowed: false });

    await getDatabase()
      .update(memberships)
      .set({ lifecycle: "stale" })
      .where(eq(memberships.id, membershipB.id));
    await expect(
      getCapabilityAuthorizer().authorize(
        authorizationRequest(tenantB, { ...membershipB, lifecycle: "stale" }),
      ),
    ).resolves.toEqual({ allowed: false });
  });

  it("rejects cross-Tenant Role Grants and duplicate active Terms", async () => {
    const tenantA = await createTenant({ slug: nextSlug("capability-fk-a") });
    const tenantB = await createTenant({ slug: nextSlug("capability-fk-b") });
    const membershipA = await createMembership(tenantA.id);
    const termA = await createGuildTerm(tenantA.id);

    await expectPostgresCode(
      () =>
        getDatabase()
          .insert(roleGrants)
          .values({
            tenantId: tenantB.id,
            guildTermId: termA.id,
            membershipId: membershipA.id,
            role: "publisher",
            capability: "publication.create",
            moduleScope: "publication",
            expiresAt: new Date("2026-12-01T00:00:00.000Z"),
          }),
      "23503",
    );

    await expectPostgresCode(
      () => createGuildTerm(tenantA.id),
      "23505",
    );
  });

  it("returns a Tenant A Publication within Tenant A scope", async () => {
    const tenantA = await createTenant({ slug: nextSlug("publication-owner") });
    const publication = await createPublication(tenantA.id, {
      title: "Tenant A publication",
      body: "Tenant A publication body",
    });

    const read = requireValue(
      await getPublicationRepository().findPublicationByIdForTenant(
        tenantA.id,
        publication.id,
      ),
      "Tenant A could not read its own Publication.",
    );
    expect(read).toMatchObject({
      id: publication.id,
      tenantId: tenantA.id,
      title: "Tenant A publication",
    });
  });

  it("makes foreign and nonexistent Publication lookups equivalent", async () => {
    const tenantA = await createTenant({ slug: nextSlug("publication-foreign-a") });
    const tenantB = await createTenant({ slug: nextSlug("publication-foreign-b") });
    const publication = await createPublication(tenantA.id);

    const foreign = await getPublicationRepository().findPublicationByIdForTenant(
      tenantB.id,
      publication.id,
    );
    const nonexistent =
      await getPublicationRepository().findPublicationByIdForTenant(
        tenantB.id,
        randomUUID(),
      );

    expect(foreign).toBeNull();
    expect(nonexistent).toBeNull();
    expect(foreign).toEqual(nonexistent);
  });

  it("returns null for malformed scoped UUIDs without reaching PostgreSQL", async () => {
    const tenant = await createTenant({ slug: nextSlug("publication-malformed-id") });
    const publication = await createPublication(tenant.id);

    await expect(
      getPublicationRepository().findPublicationByIdForTenant(
        tenant.id,
        "banana",
      ),
    ).resolves.toBeNull();
    await expect(
      getPublicationRepository().findPublicationByIdForTenant(
        "banana",
        publication.id,
      ),
    ).resolves.toBeNull();
  });

  it("returns only the requested Publication for multiple rows in one Tenant", async () => {
    const tenant = await createTenant({ slug: nextSlug("publication-multiple") });
    const first = await createPublication(tenant.id, {
      title: "First Publication",
      body: "First Publication body",
    });
    const second = await createPublication(tenant.id, {
      title: "Second Publication",
      body: "Second Publication body",
    });

    const readFirst = requireValue(
      await getPublicationRepository().findPublicationByIdForTenant(
        tenant.id,
        first.id,
      ),
      "First Publication was not readable.",
    );
    const readSecond = requireValue(
      await getPublicationRepository().findPublicationByIdForTenant(
        tenant.id,
        second.id,
      ),
      "Second Publication was not readable.",
    );

    expect(readFirst.id).toBe(first.id);
    expect(readFirst.title).toBe("First Publication");
    expect(readSecond.id).toBe(second.id);
    expect(readSecond.title).toBe("Second Publication");
  });

  it("isolates Publication rows across multiple Tenants", async () => {
    const tenantA = await createTenant({ slug: nextSlug("publication-isolation-a") });
    const tenantB = await createTenant({ slug: nextSlug("publication-isolation-b") });
    const publicationA = await createPublication(tenantA.id, {
      title: "Tenant A isolated Publication",
    });
    const publicationB = await createPublication(tenantB.id, {
      title: "Tenant B isolated Publication",
    });

    expect(
      await getPublicationRepository().findPublicationByIdForTenant(
        tenantA.id,
        publicationA.id,
      ),
    ).toMatchObject({ id: publicationA.id, tenantId: tenantA.id });
    expect(
      await getPublicationRepository().findPublicationByIdForTenant(
        tenantA.id,
        publicationB.id,
      ),
    ).toBeNull();
    expect(
      await getPublicationRepository().findPublicationByIdForTenant(
        tenantB.id,
        publicationB.id,
      ),
    ).toMatchObject({ id: publicationB.id, tenantId: tenantB.id });
    expect(
      await getPublicationRepository().findPublicationByIdForTenant(
        tenantB.id,
        publicationA.id,
      ),
    ).toBeNull();
  });

  it("enforces Publication enum, nonempty, and required-Tenant constraints", async () => {
    const tenant = await createTenant({ slug: nextSlug("publication-constraints") });

    await expectPostgresCode(
      () => insertRawPublication({ tenantId: tenant.id, type: "invalid" }),
      "22P02",
    );
    await expectPostgresCode(
      () => insertRawPublication({ tenantId: tenant.id, priority: "urgent" }),
      "22P02",
    );
    await expectPostgresCode(
      () => insertRawPublication({ tenantId: tenant.id, audienceMode: "invalid" }),
      "22P02",
    );
    await expectPostgresCode(
      () => insertRawPublication({ tenantId: tenant.id, audienceMode: null }),
      "23502",
    );
    await expectPostgresCode(
      () =>
        insertRawPublication({
          tenantId: tenant.id,
          lifecycle: "invalid",
        }),
      "22P02",
    );
    await expectPostgresCode(
      () =>
        insertRawPublication({
          tenantId: tenant.id,
          visibility: "PRIVATE",
        }),
      "22P02",
    );
    await expectPostgresCode(
      () => insertRawPublication({ tenantId: tenant.id, title: "   " }),
      "23514",
    );
    await expectPostgresCode(
      () =>
        insertRawPublication({
          tenantId: tenant.id,
          authorOfficeLabel: " ",
        }),
      "23514",
    );
    await expectPostgresCode(
      () =>
        insertRawPublication({
          tenantId: tenant.id,
          authorOfficeLabel: null,
        }),
      "23502",
    );
    await expectPostgresCode(
      () => insertRawPublication({ tenantId: tenant.id, body: "" }),
      "23514",
    );
    await expectPostgresCode(() => insertRawPublication({}), "23502");
  });

  it("preserves Publication ownership with ON DELETE RESTRICT metadata", async () => {
    const tenant = await createTenant({ slug: nextSlug("publication-restrict") });
    const publication = await createPublication(tenant.id);

    await expectPostgresCode(
      () => getDatabase().delete(tenants).where(eq(tenants.id, tenant.id)),
      "23503",
    );

    const publicationAfterDelete = await getDatabase()
      .select({ id: publications.id })
      .from(publications)
      .where(eq(publications.id, publication.id));
    expect(publicationAfterDelete).toHaveLength(1);

    const foreignKeyResult = await getDatabase().execute(sql`
      select
        confdeltype as delete_action,
        confupdtype as update_action,
        pg_get_constraintdef(oid) as definition
      from pg_constraint
      where conname = 'publications_tenant_id_tenants_id_fk'
    `);
    const foreignKey = foreignKeyResult.rows[0] as {
      delete_action: string;
      update_action: string;
      definition: string;
    };
    expect(foreignKey.delete_action).toBe("r");
    expect(foreignKey.update_action).toBe("c");
    expect(foreignKey.definition).toContain("ON UPDATE CASCADE");
    expect(foreignKey.definition).toContain("ON DELETE RESTRICT");
  });

  it("reads a Tenant A Publication through the scoped server service", async () => {
    const tenant = await createTenant({ slug: nextSlug("read-owner") });
    const membership = await createMembership(tenant.id, {
      assuranceLevel: "L2",
      lifecycle: "verified",
    });
    const publication = await createPublication(tenant.id, {
      visibility: "MEMBERS",
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
      audienceMode: "entire_tenant",
    });
    const viewer = await membershipViewerFor(tenant, membership);

    const result = await getReadPublicationService().getPublicationForRead(
      readInput(tenant.id, publication.id, viewer),
    );

    expect(result).toMatchObject({
      outcome: "FOUND",
      publication: { id: publication.id, tenantId: tenant.id },
    });
  });

  it("makes foreign and nonexistent service reads equivalent before policy evaluation", async () => {
    const tenantA = await createTenant({ slug: nextSlug("read-foreign-a") });
    const tenantB = await createTenant({ slug: nextSlug("read-foreign-b") });
    const membershipB = await createMembership(tenantB.id);
    const publicationA = await createPublication(tenantA.id, {
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const viewerB = await membershipViewerFor(tenantB, membershipB);

    const foreign = await getReadPublicationService().getPublicationForRead(
      readInput(tenantB.id, publicationA.id, viewerB),
    );
    const nonexistent =
      await getReadPublicationService().getPublicationForRead(
        readInput(tenantB.id, randomUUID(), viewerB),
      );

    expect(foreign).toEqual({ outcome: "NOT_FOUND" });
    expect(nonexistent).toEqual({ outcome: "NOT_FOUND" });
    expect(foreign).toEqual(nonexistent);
  });

  it("does not look up a foreign Publication for a misbound Membership viewer", async () => {
    const tenantA = await createTenant({ slug: nextSlug("read-bind-membership-a") });
    const tenantB = await createTenant({ slug: nextSlug("read-bind-membership-b") });
    const membershipA = await createMembership(tenantA.id);
    const publicationB = await createPublication(tenantB.id, {
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const viewerA = await membershipViewerFor(tenantA, membershipA);
    if (viewerA.kind !== "membership") {
      throw new Error("Expected a Membership viewer.");
    }
    const calls: Array<readonly [string, string]> = [];
    const service = createCountingReadPublicationService(calls);
    const factsB = readFacts(tenantB.id);

    const foreign = await service.getPublicationForRead(
      readInput(tenantB.id, publicationB.id, viewerA, {
        tenantFacts: factsB,
      }),
    );
    const nonexistent = await service.getPublicationForRead(
      readInput(tenantB.id, randomUUID(), viewerA, {
        tenantFacts: factsB,
      }),
    );

    expect(foreign).toEqual({ outcome: "NOT_FOUND" });
    expect(nonexistent).toEqual({ outcome: "NOT_FOUND" });
    expect(foreign).toEqual(nonexistent);
    expect(calls).toEqual([]);
  });

  it("does not look up a Publication for a misbound anonymous viewer", async () => {
    const tenantA = await createTenant({ slug: nextSlug("read-bind-anonymous-a") });
    const tenantB = await createTenant({ slug: nextSlug("read-bind-anonymous-b") });
    const publicationB = await createPublication(tenantB.id, {
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const calls: Array<readonly [string, string]> = [];
    const service = createCountingReadPublicationService(calls);

    await expect(
      service.getPublicationForRead(
        readInput(tenantB.id, publicationB.id, anonymousViewerFor(tenantA.id), {
          tenantFacts: readFacts(tenantB.id),
        }),
      ),
    ).resolves.toEqual({ outcome: "NOT_FOUND" });
    expect(calls).toEqual([]);
  });

  it("rejects misbound Tenant facts and Tenant status before lookup", async () => {
    const tenantA = await createTenant({ slug: nextSlug("read-bind-facts-a") });
    const tenantB = await createTenant({ slug: nextSlug("read-bind-facts-b") });
    const membershipA = await createMembership(tenantA.id);
    const publicationA = await createPublication(tenantA.id, {
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const viewerA = await membershipViewerFor(tenantA, membershipA);
    if (viewerA.kind !== "membership") {
      throw new Error("Expected a Membership viewer.");
    }
    const calls: Array<readonly [string, string]> = [];
    const service = createCountingReadPublicationService(calls);

    await expect(
      service.getPublicationForRead(
        readInput(tenantA.id, publicationA.id, viewerA, {
          tenantFacts: readFacts(tenantB.id),
        }),
      ),
    ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
    await expect(
      service.getPublicationForRead(
        readInput(tenantA.id, publicationA.id, anonymousViewerFor(tenantA.id), {
          tenantFacts: readFacts(tenantB.id),
        }),
      ),
    ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
    await expect(
      service.getPublicationForRead(
        readInput(tenantA.id, publicationA.id, {
          kind: "membership",
          context: { ...viewerA.context, tenantStatus: "archived" },
        }, {
          tenantFacts: readFacts(tenantA.id),
        }),
      ),
    ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
    expect(calls).toEqual([]);
  });

  it("rejects malformed viewers before any real repository lookup", async () => {
    const tenant = await createTenant({ slug: nextSlug("read-bind-malformed-viewer") });
    const publication = await createPublication(tenant.id, {
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const calls: Array<readonly [string, string]> = [];
    const service = createCountingReadPublicationService(calls);
    const malformedViewers = [
      {},
      { kind: "membership" },
      { kind: "anonymous", tenantId: "" },
      { kind: "unknown", tenantId: tenant.id },
    ];

    for (const malformedViewer of malformedViewers) {
      await expect(
        service.getPublicationForRead(
          readInput(tenant.id, publication.id, malformedViewer as never),
        ),
      ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
    }

    expect(calls).toEqual([]);
  });

  it("rejects malformed service UUIDs without repository access", async () => {
    const tenant = await createTenant({ slug: nextSlug("read-bind-malformed-uuid") });
    const publication = await createPublication(tenant.id);
    const membership = await createMembership(tenant.id);
    const viewer = await membershipViewerFor(tenant, membership);
    const calls: Array<readonly [string, string]> = [];
    const service = createCountingReadPublicationService(calls);

    await expect(
      service.getPublicationForRead(
        readInput(tenant.id, "banana", viewer),
      ),
    ).resolves.toEqual({ outcome: "NOT_FOUND" });
    await expect(
      service.getPublicationForRead(
        readInput("banana", publication.id, viewer, {
          tenantFacts: readFacts("banana"),
        } as Partial<ReadPublicationInput>),
      ),
    ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
    expect(calls).toEqual([]);
  });

  it("applies the Publication lifecycle and publishAt read matrix", async () => {
    const tenant = await createTenant({ slug: nextSlug("read-lifecycle") });
    const membership = await createMembership(tenant.id);
    const viewer = await membershipViewerFor(tenant, membership);
    const cases = [
      ["draft", new Date("2026-01-10T12:00:00.000Z"), "NOT_FOUND"],
      ["scheduled", new Date("2026-01-20T12:00:00.000Z"), "NOT_FOUND"],
      ["scheduled", new Date("2026-01-10T12:00:00.000Z"), "NOT_FOUND"],
      ["published", null, "NOT_FOUND"],
      ["published", new Date("2026-01-20T12:00:00.000Z"), "NOT_FOUND"],
      ["published", new Date("2026-01-10T12:00:00.000Z"), "FOUND"],
      ["expired", new Date("2026-01-10T12:00:00.000Z"), "FOUND"],
      ["archived", new Date("2026-01-10T12:00:00.000Z"), "FOUND"],
    ] as const;

    for (const [lifecycle, publishAt, outcome] of cases) {
      const publication = await createPublication(tenant.id, {
        lifecycle,
        publishAt,
        expiresAt:
          lifecycle === "expired"
            ? new Date("2026-01-11T12:00:00.000Z")
            : null,
      });
      const result = await getReadPublicationService().getPublicationForRead(
        readInput(tenant.id, publication.id, viewer),
      );

      expect(result.outcome).toBe(outcome);
      if (outcome === "NOT_FOUND") {
        expect(result).toEqual({ outcome: "NOT_FOUND" });
        expect(result).not.toHaveProperty("publication");
      } else {
        expect(result).toMatchObject({
          outcome: "FOUND",
          publication: { id: publication.id },
        });
      }
    }
  });

  it("denies suppressed content without returning Publication data", async () => {
    const tenant = await createTenant({ slug: nextSlug("read-suppressed") });
    const membership = await createMembership(tenant.id);
    const publication = await createPublication(tenant.id, {
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const viewer = await membershipViewerFor(tenant, membership);
    const suppressedService = createCountingReadPublicationService([], {
      exposureResolver: {
        resolveExposure: () => new Map([[publication.id, "SUPPRESSED"]]),
      },
    });

    const result = await suppressedService.getPublicationForRead(
      readInput(tenant.id, publication.id, viewer, {
      }),
    );

    expect(result).toEqual({ outcome: "NOT_FOUND" });
    expect(result).not.toHaveProperty("publication");
  });

  it("requires the explicit targeted audience decision and honors its result", async () => {
    const tenant = await createTenant({ slug: nextSlug("read-targeted") });
    const membership = await createMembership(tenant.id);
    const publication = await createPublication(tenant.id, {
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
      audienceMode: "targeted",
    });
    const viewer = await membershipViewerFor(tenant, membership);

    const missingAudienceResolver = createCountingReadPublicationService([], {
      audienceResolver: undefined,
    });
    await expect(
      missingAudienceResolver.getPublicationForRead(
        readInput(tenant.id, publication.id, viewer),
      ),
    ).resolves.toEqual({ outcome: "NOT_FOUND" });
    const ineligibleAudienceResolver = createCountingReadPublicationService([], {
      audienceResolver: {
        resolveAudience: () => ({ evaluated: true, eligible: false }),
      },
    });
    await expect(
      ineligibleAudienceResolver.getPublicationForRead(
        readInput(tenant.id, publication.id, viewer),
      ),
    ).resolves.toEqual({ outcome: "NOT_FOUND" });
    await expect(
      getReadPublicationService().getPublicationForRead(
        readInput(tenant.id, publication.id, viewer),
      ),
    ).resolves.toEqual({ outcome: "NOT_FOUND" });
  });

  it("preserves PUBLIC, membership, and assurance policy outcomes", async () => {
    const tenant = await createTenant({ slug: nextSlug("read-visibility") });
    const l1Membership = await createMembership(tenant.id, {
      assuranceLevel: "L1",
    });
    const publicPublication = await createPublication(tenant.id, {
      visibility: "PUBLIC",
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const membersPublication = await createPublication(tenant.id, {
      visibility: "MEMBERS",
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const verifiedPublication = await createPublication(tenant.id, {
      visibility: "VERIFIED_MEMBERS",
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const l1Viewer = await membershipViewerFor(tenant, l1Membership);

    await expect(
      getReadPublicationService().getPublicationForRead(
        readInput(tenant.id, publicPublication.id, anonymousViewerFor(tenant.id)),
      ),
    ).resolves.toMatchObject({ outcome: "FOUND" });
    await expect(
      getReadPublicationService().getPublicationForRead(
        readInput(tenant.id, membersPublication.id, anonymousViewerFor(tenant.id)),
      ),
    ).resolves.toEqual({ outcome: "NOT_FOUND" });
    await expect(
      getReadPublicationService().getPublicationForRead(
        readInput(tenant.id, verifiedPublication.id, l1Viewer),
      ),
    ).resolves.toEqual({ outcome: "NOT_FOUND" });
  });

  it("keeps suspended Tenants readable for existing readable content", async () => {
    const tenant = await createTenant({
      slug: nextSlug("read-suspended-tenant"),
      status: "suspended",
    });
    const membership = await createMembership(tenant.id);
    const publication = await createPublication(tenant.id, {
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const viewer = await membershipViewerFor(tenant, membership);

    await expect(
      getReadPublicationService().getPublicationForRead(
        readInput(tenant.id, publication.id, viewer, {
          tenantFacts: readFacts(tenant.id, { tenantStatus: "suspended" }),
        }),
      ),
    ).resolves.toMatchObject({ outcome: "FOUND" });
  });

  it("requires archived Tenant notice state and preserves ACTIVE versus ENDED", async () => {
    const tenant = await createTenant({
      slug: nextSlug("read-archived-tenant"),
      status: "archived",
    });
    const membership = await createMembership(tenant.id);
    const publication = await createPublication(tenant.id, {
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const viewer = await membershipViewerFor(tenant, membership);

    await expect(
      getReadPublicationService().getPublicationForRead(
        readInput(tenant.id, publication.id, viewer, {
          tenantFacts: readFacts(tenant.id, {
            tenantStatus: "archived",
            archiveNoticeState: "ACTIVE",
          }),
        }),
      ),
    ).resolves.toMatchObject({ outcome: "FOUND" });
    await expect(
      getReadPublicationService().getPublicationForRead(
        readInput(tenant.id, publication.id, viewer, {
          tenantFacts: readFacts(tenant.id, {
            tenantStatus: "archived",
            archiveNoticeState: "ENDED",
          }),
        }),
      ),
    ).resolves.toEqual({ outcome: "NOT_FOUND" });
    await expect(
      getReadPublicationService().getPublicationForRead(
        readInput(tenant.id, publication.id, viewer, {
          tenantFacts: readFacts(tenant.id, { tenantStatus: "archived" }),
        }),
      ),
    ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
  });

  it("preserves stale, participation-suspended, suspended, and on-leave Membership results", async () => {
    const statuses = [
      ["stale", true, undefined],
      ["participation_suspended", true, undefined],
      ["suspended", false, undefined],
      ["on_leave", true, true],
      ["on_leave", false, false],
    ] as const;

    for (const [membershipStatus, allowed, onLeaveReadEnabled] of statuses) {
      const tenant = await createTenant({
        slug: nextSlug(`read-${membershipStatus.replaceAll("_", "-")}`),
      });
      const membership = await createMembership(tenant.id, {
        lifecycle: membershipStatus,
      });
      const publication = await createPublication(tenant.id, {
        lifecycle: "published",
        publishAt: new Date("2026-01-10T12:00:00.000Z"),
      });
      const viewer = await membershipViewerFor(tenant, membership);
      const result = await getReadPublicationService().getPublicationForRead(
        readInput(tenant.id, publication.id, viewer, {
          tenantFacts: readFacts(tenant.id, {
            onLeaveReadEnabled: onLeaveReadEnabled ?? true,
          }),
        }),
      );

      if (allowed) {
        expect(result).toMatchObject({ outcome: "FOUND" });
      } else {
        expect(result).toEqual({ outcome: "NOT_FOUND" });
      }
    }
  });

  it("keeps alumni PUBLIC access configuration-controlled", async () => {
    const tenant = await createTenant({ slug: nextSlug("read-alumni") });
    const membership = await createMembership(tenant.id, {
      lifecycle: "alumni",
    });
    const publicPublication = await createPublication(tenant.id, {
      visibility: "PUBLIC",
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const memberPublication = await createPublication(tenant.id, {
      visibility: "MEMBERS",
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const viewer = await membershipViewerFor(tenant, membership);

    await expect(
      getReadPublicationService().getPublicationForRead(
        readInput(tenant.id, publicPublication.id, viewer, {
          tenantFacts: readFacts(tenant.id, { alumniPublicReadEnabled: true }),
        }),
      ),
    ).resolves.toMatchObject({ outcome: "FOUND" });
    await expect(
      getReadPublicationService().getPublicationForRead(
        readInput(tenant.id, publicPublication.id, viewer, {
          tenantFacts: readFacts(tenant.id, { alumniPublicReadEnabled: false }),
        }),
      ),
    ).resolves.toEqual({ outcome: "NOT_FOUND" });
    await expect(
      getReadPublicationService().getPublicationForRead(
        readInput(tenant.id, memberPublication.id, viewer),
      ),
    ).resolves.toEqual({ outcome: "NOT_FOUND" });
  });

  it("keeps transferred-out and closed Memberships on PUBLIC-only reads", async () => {
    for (const lifecycle of ["transferred_out", "closed"] as const) {
      const tenant = await createTenant({
        slug: nextSlug(`read-${lifecycle.replaceAll("_", "-")}`),
      });
      const membership = await createMembership(tenant.id, { lifecycle });
      const publicPublication = await createPublication(tenant.id, {
        visibility: "PUBLIC",
        lifecycle: "published",
        publishAt: new Date("2026-01-10T12:00:00.000Z"),
      });
      const memberPublication = await createPublication(tenant.id, {
        visibility: "MEMBERS",
        lifecycle: "published",
        publishAt: new Date("2026-01-10T12:00:00.000Z"),
      });
      const viewer = await membershipViewerFor(tenant, membership);

      await expect(
        getReadPublicationService().getPublicationForRead(
          readInput(tenant.id, publicPublication.id, viewer),
        ),
      ).resolves.toMatchObject({ outcome: "FOUND" });
      await expect(
        getReadPublicationService().getPublicationForRead(
          readInput(tenant.id, memberPublication.id, viewer),
        ),
      ).resolves.toEqual({ outcome: "NOT_FOUND" });
    }
  });

  it("lists only Tenant-scoped ACTIVE and ARCHIVE candidates with lifecycle, time, and audience filtering", async () => {
    const tenantA = await createTenant({ slug: nextSlug("collection-sql-a") });
    const tenantB = await createTenant({ slug: nextSlug("collection-sql-b") });
    const membershipA = await createMembership(tenantA.id);
    const active = await createPublication(tenantA.id, {
      title: "active",
      visibility: "PUBLIC",
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
      expiresAt: null,
    });
    const scheduledFuture = await createPublication(tenantA.id, {
      title: "scheduled-future",
      lifecycle: "scheduled",
      publishAt: new Date("2026-01-20T12:00:00.000Z"),
    });
    const scheduledPast = await createPublication(tenantA.id, {
      title: "scheduled-past",
      lifecycle: "scheduled",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const draft = await createPublication(tenantA.id, {
      title: "draft",
      lifecycle: "draft",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const publishedFuture = await createPublication(tenantA.id, {
      title: "published-future",
      lifecycle: "published",
      publishAt: new Date("2026-01-20T12:00:00.000Z"),
    });
    const publishedExpired = await createPublication(tenantA.id, {
      title: "published-expired",
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
      expiresAt: new Date("2026-01-15T12:00:00.000Z"),
    });
    const expired = await createPublication(tenantA.id, {
      title: "expired",
      lifecycle: "expired",
      publishAt: new Date("2026-01-09T12:00:00.000Z"),
    });
    const archived = await createPublication(tenantA.id, {
      title: "archived",
      lifecycle: "archived",
      publishAt: new Date("2026-01-08T12:00:00.000Z"),
    });
    const targeted = await createPublication(tenantA.id, {
      title: "targeted",
      visibility: "PUBLIC",
      lifecycle: "published",
      audienceMode: "targeted",
      publishAt: new Date("2026-01-07T12:00:00.000Z"),
    });
    const noPublishAt = await createPublication(tenantA.id, {
      title: "no-publish-at",
      lifecycle: "published",
      publishAt: null,
    });
    const tenantBActive = await createPublication(tenantB.id, {
      title: "tenant-b-active",
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });

    const activePage =
      await getPublicationRepository().listPublicationCandidatesForTenant({
        tenantId: tenantA.id,
        surface: "ACTIVE",
        now: READ_NOW,
        cursor: null,
        limit: 50,
      });
    const archivePage =
      await getPublicationRepository().listPublicationCandidatesForTenant({
        tenantId: tenantA.id,
        surface: "ARCHIVE",
        now: READ_NOW,
        cursor: null,
        limit: 50,
      });

    expect(activePage.items.map((item) => item.id)).toEqual([
      active.id,
      targeted.id,
    ]);
    expect(activePage.items.every((item) => item.tenantId === tenantA.id)).toBe(
      true,
    );
    expect(activePage.items.map((item) => item.id)).not.toContain(tenantBActive.id);
    expect(activePage.items.map((item) => item.id)).not.toContain(
      scheduledFuture.id,
    );
    expect(activePage.items.map((item) => item.id)).not.toContain(
      scheduledPast.id,
    );
    expect(activePage.items.map((item) => item.id)).not.toContain(draft.id);
    expect(activePage.items.map((item) => item.id)).not.toContain(
      publishedFuture.id,
    );
    expect(activePage.items.map((item) => item.id)).not.toContain(
      publishedExpired.id,
    );
    expect(activePage.items.map((item) => item.id)).not.toContain(noPublishAt.id);

    expect(new Set(archivePage.items.map((item) => item.id))).toEqual(
      new Set([publishedExpired.id, expired.id, archived.id]),
    );
    expect(archivePage.items.every((item) => item.tenantId === tenantA.id)).toBe(
      true,
    );
    expect(archivePage.items.map((item) => item.id)).not.toContain(
      scheduledPast.id,
    );

    const archiveViewer = await membershipViewerFor(tenantA, membershipA);
    const archiveResult = await getListPublicationsService().listPublications(
      listInput(tenantA.id, archiveViewer, {
        surface: "ARCHIVE",
        limit: 50,
      }),
    );
    expect(archiveResult).toMatchObject({ outcome: "OK", nextCursor: null });
    if (archiveResult.outcome === "OK") {
      expect(new Set(archiveResult.items.map((item) => item.id))).toEqual(
        new Set([publishedExpired.id, expired.id, archived.id]),
      );
    }
  });

  it("applies canonical visibility, assurance, exposure, and batch authorization to collections", async () => {
    const tenant = await createTenant({ slug: nextSlug("collection-policy") });
    const l1Membership = await createMembership(tenant.id, {
      assuranceLevel: "L1",
    });
    const l2Membership = await createMembership(tenant.id, {
      assuranceLevel: "L2",
    });
    const publicPublication = await createPublication(tenant.id, {
      title: "collection-public",
      visibility: "PUBLIC",
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const membersPublication = await createPublication(tenant.id, {
      title: "collection-members",
      visibility: "MEMBERS",
      lifecycle: "published",
      publishAt: new Date("2026-01-09T12:00:00.000Z"),
    });
    const verifiedPublication = await createPublication(tenant.id, {
      title: "collection-verified",
      visibility: "VERIFIED_MEMBERS",
      lifecycle: "published",
      publishAt: new Date("2026-01-08T12:00:00.000Z"),
    });
    const suppressedPublication = await createPublication(tenant.id, {
      title: "collection-suppressed",
      visibility: "PUBLIC",
      lifecycle: "published",
      publishAt: new Date("2026-01-07T12:00:00.000Z"),
    });
    const targetedPublication = await createPublication(tenant.id, {
      title: "collection-targeted",
      visibility: "PUBLIC",
      lifecycle: "published",
      audienceMode: "targeted",
      publishAt: new Date("2026-01-06T12:00:00.000Z"),
    });
    const queries: PublicationCollectionQuery[] = [];
    let exposureCalls = 0;
    const service = createCountingListPublicationsService(queries, {
      resolveExposure: (candidates) => {
        exposureCalls += 1;
        return new Map(
          candidates.map((candidate) => [
            candidate.id,
            candidate.id === suppressedPublication.id
              ? ("SUPPRESSED" as const)
              : ("READABLE" as const),
          ]),
        );
      },
    });
    const anonymous = anonymousViewerFor(tenant.id);
    const l1Viewer = await membershipViewerFor(tenant, l1Membership);
    const l2Viewer = await membershipViewerFor(tenant, l2Membership);

    const anonymousResult = await service.listPublications(
      listInput(tenant.id, anonymous, { limit: 50 }),
    );
    const l1Result = await service.listPublications(
      listInput(tenant.id, l1Viewer, { limit: 50 }),
    );
    const l2Result = await service.listPublications(
      listInput(tenant.id, l2Viewer, { limit: 50 }),
    );

    expect(anonymousResult).toMatchObject({
      outcome: "OK",
      items: [{ id: publicPublication.id }],
      nextCursor: null,
    });
    expect(l1Result).toMatchObject({ outcome: "OK", nextCursor: null });
    expect(l1Result.outcome === "OK" ? l1Result.items.map((item) => item.id) : []).toEqual(
      expect.arrayContaining([publicPublication.id, membersPublication.id]),
    );
    expect(l1Result.outcome === "OK" ? l1Result.items.map((item) => item.id) : []).not.toContain(
      verifiedPublication.id,
    );
    expect(l2Result).toMatchObject({ outcome: "OK", nextCursor: null });
    expect(l2Result.outcome === "OK" ? l2Result.items.map((item) => item.id) : []).toEqual(
      expect.arrayContaining([
        publicPublication.id,
        membersPublication.id,
        verifiedPublication.id,
      ]),
    );
    for (const result of [anonymousResult, l1Result, l2Result]) {
      expect(result.outcome === "OK" ? result.items.map((item) => item.id) : []).not.toContain(
        suppressedPublication.id,
      );
      expect(result.outcome === "OK" ? result.items.map((item) => item.id) : []).not.toContain(
        targetedPublication.id,
      );
    }
    expect(exposureCalls).toBe(3);
    expect(queries.every((query) => query.tenantId === tenant.id)).toBe(true);
    expect(queries.every((query) => query.limit <= 150)).toBe(true);
  });

  it("preserves restrictive Membership and Tenant lifecycle collection outcomes", async () => {
    const cases = [
      {
        status: "stale",
        expected: "both",
        onLeaveReadEnabled: undefined,
        alumniPublicReadEnabled: undefined,
      },
      {
        status: "participation_suspended",
        expected: "both",
        onLeaveReadEnabled: undefined,
        alumniPublicReadEnabled: undefined,
      },
      {
        status: "suspended",
        expected: "none",
        onLeaveReadEnabled: undefined,
        alumniPublicReadEnabled: undefined,
      },
      {
        status: "on_leave",
        expected: "both",
        onLeaveReadEnabled: true,
        alumniPublicReadEnabled: undefined,
      },
      {
        status: "on_leave",
        expected: "public",
        onLeaveReadEnabled: false,
        alumniPublicReadEnabled: undefined,
      },
      {
        status: "alumni",
        expected: "public",
        onLeaveReadEnabled: undefined,
        alumniPublicReadEnabled: true,
      },
      {
        status: "alumni",
        expected: "none",
        onLeaveReadEnabled: undefined,
        alumniPublicReadEnabled: false,
      },
      {
        status: "transferred_out",
        expected: "public",
        onLeaveReadEnabled: undefined,
        alumniPublicReadEnabled: undefined,
      },
      {
        status: "closed",
        expected: "public",
        onLeaveReadEnabled: undefined,
        alumniPublicReadEnabled: undefined,
      },
    ] as const;

    for (const testCase of cases) {
      const tenant = await createTenant({
        slug: nextSlug(
          `collection-${testCase.status.replaceAll("_", "-")}`,
        ),
      });
      const membership = await createMembership(tenant.id, {
        lifecycle: testCase.status,
      });
      const publicPublication = await createPublication(tenant.id, {
        visibility: "PUBLIC",
        lifecycle: "published",
        publishAt: new Date("2026-01-10T12:00:00.000Z"),
      });
      const membersPublication = await createPublication(tenant.id, {
        visibility: "MEMBERS",
        lifecycle: "published",
        publishAt: new Date("2026-01-09T12:00:00.000Z"),
      });
      const viewer = await membershipViewerFor(tenant, membership);
      const result = await getListPublicationsService().listPublications(
        listInput(tenant.id, viewer, {
          tenantFacts: readFacts(tenant.id, {
            onLeaveReadEnabled: testCase.onLeaveReadEnabled ?? true,
            alumniPublicReadEnabled: testCase.alumniPublicReadEnabled ?? true,
          }),
          limit: 50,
        }),
      );

      expect(result.outcome).toBe("OK");
      if (result.outcome !== "OK") {
        continue;
      }

      const expectedIds =
        testCase.expected === "both"
          ? [publicPublication.id, membersPublication.id]
          : testCase.expected === "public"
            ? [publicPublication.id]
            : [];
      expect(result.items.map((item) => item.id)).toEqual(
        expect.arrayContaining(expectedIds),
      );
      expect(result.items).toHaveLength(expectedIds.length);
    }
  });

  it("preserves suspended and archived Tenant collection read rules", async () => {
    const suspendedTenant = await createTenant({
      slug: nextSlug("collection-suspended-tenant"),
      status: "suspended",
    });
    const suspendedMembership = await createMembership(suspendedTenant.id);
    const suspendedPublication = await createPublication(suspendedTenant.id, {
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const suspendedViewer = await membershipViewerFor(
      suspendedTenant,
      suspendedMembership,
    );

    await expect(
      getListPublicationsService().listPublications(
        listInput(suspendedTenant.id, suspendedViewer, {
          tenantFacts: readFacts(suspendedTenant.id, {
            tenantStatus: "suspended",
          }),
        }),
      ),
    ).resolves.toMatchObject({
      outcome: "OK",
      items: [{ id: suspendedPublication.id }],
    });

    const archivedTenant = await createTenant({
      slug: nextSlug("collection-archived-tenant"),
      status: "archived",
    });
    const archivedMembership = await createMembership(archivedTenant.id);
    const archivedPublication = await createPublication(archivedTenant.id, {
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const archivedViewer = await membershipViewerFor(
      archivedTenant,
      archivedMembership,
    );

    await expect(
      getListPublicationsService().listPublications(
        listInput(archivedTenant.id, archivedViewer, {
          tenantFacts: readFacts(archivedTenant.id, {
            tenantStatus: "archived",
            archiveNoticeState: "ACTIVE",
          }),
        }),
      ),
    ).resolves.toMatchObject({
      outcome: "OK",
      items: [{ id: archivedPublication.id }],
    });
    await expect(
      getListPublicationsService().listPublications(
        listInput(archivedTenant.id, archivedViewer, {
          tenantFacts: readFacts(archivedTenant.id, {
            tenantStatus: "archived",
            archiveNoticeState: "ENDED",
          }),
        }),
      ),
    ).resolves.toEqual({ outcome: "OK", items: [], nextCursor: null });
  });

  it("binds Tenant and cursor trust before a collection query", async () => {
    const tenantA = await createTenant({ slug: nextSlug("collection-bind-a") });
    const tenantB = await createTenant({ slug: nextSlug("collection-bind-b") });
    const membershipA = await createMembership(tenantA.id);
    const publicationB = await createPublication(tenantB.id, {
      lifecycle: "published",
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });
    const viewerA = await membershipViewerFor(tenantA, membershipA);
    const queries: PublicationCollectionQuery[] = [];
    const service = createCountingListPublicationsService(queries);

    await expect(
      service.listPublications(
        listInput(tenantB.id, viewerA, {
          tenantFacts: readFacts(tenantB.id),
        }),
      ),
    ).resolves.toEqual({ outcome: "OK", items: [], nextCursor: null });
    await expect(
      service.listPublications(
        listInput(tenantB.id, anonymousViewerFor(tenantB.id), {
          cursor: "not-a-cursor",
        }),
      ),
    ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_CURSOR" });
    await expect(
      service.listPublications(
        listInput(tenantB.id, anonymousViewerFor(tenantB.id), {
          tenantFacts: readFacts(tenantA.id),
        }),
      ),
    ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });

    const tenantACursor = encodePublicationCursor({
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
      id: randomUUID(),
    });
    if (tenantACursor === null) {
      throw new Error("Could not create a synthetic keyset cursor.");
    }
    await expect(
      service.listPublications(
        listInput(tenantB.id, anonymousViewerFor(tenantB.id), {
          cursor: tenantACursor,
        }),
      ),
    ).resolves.toMatchObject({ outcome: "OK" });

    expect(queries).toHaveLength(1);
    expect(queries[0]?.tenantId).toBe(tenantB.id);
    expect(publicationB.tenantId).toBe(tenantB.id);
  });

  it("keeps same-timestamp pages complete and ignores a newer concurrent insert after the cursor", async () => {
    const tenant = await createTenant({ slug: nextSlug("collection-pagination") });
    const oldPublications: PublicationRow[] = [];
    for (let index = 0; index < 5; index += 1) {
      oldPublications.push(
        await createPublication(tenant.id, {
          title: `same-timestamp-${index}`,
          visibility: "PUBLIC",
          lifecycle: "published",
          publishAt: new Date("2026-01-10T12:00:00.000Z"),
        }),
      );
    }
    const viewer = anonymousViewerFor(tenant.id);
    const firstPage = await getListPublicationsService().listPublications(
      listInput(tenant.id, viewer, { limit: 2 }),
    );
    expect(firstPage.outcome).toBe("OK");
    if (firstPage.outcome !== "OK" || firstPage.nextCursor === null) {
      throw new Error("Expected a first-page cursor.");
    }
    expect(decodePublicationCursor(firstPage.nextCursor)).toMatchObject({
      id: firstPage.items[1]?.id,
      publishAt: new Date("2026-01-10T12:00:00.000Z"),
    });

    const newer = await createPublication(tenant.id, {
      title: "newer-after-page-one",
      visibility: "PUBLIC",
      lifecycle: "published",
      publishAt: new Date("2026-01-14T12:00:00.000Z"),
    });
    const returnedIds = [...firstPage.items.map((item) => item.id)];
    let cursor: string | null = firstPage.nextCursor;
    let pageCount = 1;
    while (cursor !== null) {
      const page = await getListPublicationsService().listPublications(
        listInput(tenant.id, viewer, { limit: 2, cursor }),
      );
      expect(page.outcome).toBe("OK");
      if (page.outcome !== "OK") {
        break;
      }
      returnedIds.push(...page.items.map((item) => item.id));
      cursor = page.nextCursor;
      pageCount += 1;
      if (pageCount > 5) {
        throw new Error("Collection pagination did not terminate.");
      }
    }

    const expectedOldRows =
      await getPublicationRepository().listPublicationCandidatesForTenant({
        tenantId: tenant.id,
        surface: "ACTIVE",
        now: READ_NOW,
        cursor: null,
        limit: 50,
      });
    const expectedOldIds = expectedOldRows.items
      .filter((item) => oldPublications.some((old) => old.id === item.id))
      .map((item) => item.id);

    expect(returnedIds).toEqual(expectedOldIds);
    expect(returnedIds).not.toContain(newer.id);
    expect(new Set(returnedIds).size).toBe(returnedIds.length);
    expect(pageCount).toBe(3);
  });

  it("handles a realistic 120-row volume without cross-Tenant hydration or unbounded page queries", async () => {
    const tenantA = await createTenant({ slug: nextSlug("collection-volume-a") });
    const tenantB = await createTenant({ slug: nextSlug("collection-volume-b") });
    const membershipA = await createMembership(tenantA.id, {
      assuranceLevel: "L2",
    });
    const values: NewPublicationRow[] = Array.from(
      { length: 120 },
      (_, index) => {
        const lifecycle =
          index % 11 === 0
            ? "draft"
            : index % 11 === 1
              ? "scheduled"
              : index % 11 === 2
                ? "published"
                : index % 11 === 3
                  ? "published"
                  : index % 11 === 4
                    ? "expired"
                    : index % 11 === 5
                      ? "archived"
                      : "published";
        const publishAt =
          index % 11 === 2
            ? new Date("2026-01-20T12:00:00.000Z")
            : new Date(`2026-01-${String((index % 10) + 1).padStart(2, "0")}T12:00:00.000Z`);
        const expiresAt =
          index % 11 === 3 || index % 11 === 4
            ? new Date("2026-01-14T12:00:00.000Z")
            : null;

        return {
          tenantId: index % 2 === 0 ? tenantA.id : tenantB.id,
          type: "news",
          title: `${runPrefix}-volume-title-${index}`,
          body: `${runPrefix}-volume-body-${index}`,
          priority: "standard",
          visibility:
            index % 3 === 0
              ? "PUBLIC"
              : index % 3 === 1
                ? "MEMBERS"
                : "VERIFIED_MEMBERS",
          lifecycle,
          audienceMode: index % 13 === 0 ? "targeted" : "entire_tenant",
          authorOfficeLabel: "Guild Communications Office",
          publishAt,
          expiresAt,
        };
      },
    );
    const inserted = await getDatabase().insert(publications).values(values).returning();
    expect(inserted).toHaveLength(120);

    const viewer = await membershipViewerFor(tenantA, membershipA);
    const queries: PublicationCollectionQuery[] = [];
    const service = createCountingListPublicationsService(queries);
    const returnedIds: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const result = await service.listPublications(
        listInput(tenantA.id, viewer, { limit: 50, cursor }),
      );
      expect(result.outcome).toBe("OK");
      if (result.outcome !== "OK") {
        break;
      }
      returnedIds.push(...result.items.map((item) => item.id));
      cursor = result.nextCursor;
      pages += 1;
      if (pages > 4) {
        throw new Error("Volume collection pagination did not terminate.");
      }
    } while (cursor !== null);

    const expected =
      await getPublicationRepository().listPublicationCandidatesForTenant({
        tenantId: tenantA.id,
        surface: "ACTIVE",
        now: READ_NOW,
        cursor: null,
        limit: 150,
      });
    expect(returnedIds).toEqual(
      expected.items
        .filter((item) => item.audienceMode === "entire_tenant")
        .map((item) => item.id),
    );
    expect(returnedIds.every((id) => inserted.some((row) => row.id === id && row.tenantId === tenantA.id))).toBe(
      true,
    );
    expect(new Set(returnedIds).size).toBe(returnedIds.length);
    expect(queries.length).toBeGreaterThan(0);
    expect(queries.every((query) => query.tenantId === tenantA.id)).toBe(true);
    expect(queries.every((query) => query.limit >= 1 && query.limit <= 150)).toBe(
      true,
    );
  });

  it("runs safe representative ACTIVE and ARCHIVE EXPLAIN checks with the Tenant predicate and keyset order", async () => {
    const tenant = await createTenant({ slug: nextSlug("collection-explain") });
    const explainIndex = await getDatabase().execute(sql`
      select indexname
      from pg_indexes
      where schemaname = 'public'
        and tablename = 'publications'
        and indexname = 'publications_tenant_collection_order'
    `);
    expect(explainIndex.rows).toHaveLength(1);

    const activePlan = await getDatabase().execute(sql`
      explain (costs off)
      select "id"
      from "publications"
      where "tenant_id" = ${tenant.id}
        and "lifecycle" = 'published'
        and "publish_at" is not null
        and "publish_at" <= ${READ_NOW}
        and ("expires_at" is null or "expires_at" > ${READ_NOW})
        and (
          "publish_at" < ${READ_NOW}
          or ("publish_at" = ${READ_NOW} and "id" < ${randomUUID()})
        )
      order by "publish_at" desc, "id" desc
      limit 151
    `);
    const archivePlan = await getDatabase().execute(sql`
      explain (costs off)
      select "id"
      from "publications"
      where "tenant_id" = ${tenant.id}
        and "publish_at" is not null
        and "publish_at" <= ${READ_NOW}
        and (
          "lifecycle" in ('expired', 'archived')
          or (
            "lifecycle" = 'published'
            and "expires_at" is not null
            and "expires_at" <= ${READ_NOW}
          )
        )
        and (
          "publish_at" < ${READ_NOW}
          or ("publish_at" = ${READ_NOW} and "id" < ${randomUUID()})
        )
      order by "publish_at" desc, "id" desc
      limit 151
    `);
    const planText = (result: { rows: unknown[] }) =>
      result.rows
        .flatMap((row) =>
          typeof row === "object" && row !== null
            ? Object.values(row as Record<string, unknown>).map(String)
            : [String(row)],
        )
        .join("\n")
        .toLowerCase();

    expect(planText(activePlan)).toContain("tenant_id");
    expect(planText(activePlan)).toContain("publish_at");
    expect(planText(archivePlan)).toContain("tenant_id");
    expect(planText(archivePlan)).toContain("publish_at");
    expect(planText(activePlan)).not.toContain("offset");
    expect(planText(archivePlan)).not.toContain("offset");
  });

  it("accepts every Tenant lifecycle and rejects an invalid enum value", async () => {
    for (const status of TENANT_LIFECYCLE_STATUSES) {
      const tenant = await createTenant({
        slug: nextSlug(`tenant-${status}`),
        status,
      });
      expect(tenant.status).toBe(status);
    }

    await expectPostgresCode(
      () =>
        insertRawTenant({
          slug: nextSlug("invalid-tenant-lifecycle"),
          status: "unknown",
        }),
      "22P02",
    );
  });

  it("accepts every Membership lifecycle and rejects an invalid enum value", async () => {
    const tenant = await createTenant();

    for (const lifecycle of MEMBERSHIP_LIFECYCLE_STATUSES) {
      const membership = await createMembership(tenant.id, {
        identitySubjectId: nextIdentity(`lifecycle-${lifecycle}`),
        lifecycle,
      });
      expect(membership.lifecycle).toBe(lifecycle);
    }

    await expectPostgresCode(
      () =>
        insertRawMembership({
          tenantId: tenant.id,
          identitySubjectId: nextIdentity("invalid-membership-lifecycle"),
          lifecycle: "invalid",
        }),
      "22P02",
    );
  });

  it("accepts every assurance level and rejects L4", async () => {
    const tenant = await createTenant();

    for (const assuranceLevel of ASSURANCE_LEVELS) {
      const membership = await createMembership(tenant.id, {
        identitySubjectId: nextIdentity(`assurance-${assuranceLevel}`),
        assuranceLevel,
      });
      expect(membership.assuranceLevel).toBe(assuranceLevel);
    }

    await expectPostgresCode(
      () =>
        insertRawMembership({
          tenantId: tenant.id,
          identitySubjectId: nextIdentity("invalid-assurance"),
          assuranceLevel: "L4",
        }),
      "22P02",
    );
  });

  it("enforces the database slug-format check", async () => {
    const validTenant = await createTenant({ slug: nextSlug("valid-slug") });
    expect(validTenant.slug).toContain(runPrefix);

    const malformedSlugs = [
      `${runPrefix.toUpperCase()}-uppercase`,
      `${runPrefix}-with space`,
      `-${runPrefix}-leading`,
      `${runPrefix}-trailing-`,
      "",
      "a".repeat(81),
    ];

    for (const slug of malformedSlugs) {
      await expectPostgresCode(
        () => insertRawTenant({ slug }),
        "23514",
      );
    }
  });

  it("enforces unique Tenant slugs in PostgreSQL", async () => {
    const slug = nextSlug("duplicate-slug");
    await createTenant({ slug });

    await expectPostgresCode(
      () =>
        getDatabase()
          .insert(tenants)
          .values({
            slug,
            displayName: `Synthetic duplicate ${runPrefix}`,
            status: "active",
            timezone: "Africa/Kampala",
          })
          .returning(),
      "23505",
    );
  });

  it("enforces tenant-scoped Membership uniqueness", async () => {
    const tenantA = await createTenant({ slug: nextSlug("unique-tenant-a") });
    const identitySubjectId = nextIdentity("scoped-identity");
    await createMembership(tenantA.id, { identitySubjectId });

    await expectPostgresCode(
      () =>
        getDatabase()
          .insert(memberships)
          .values({
            tenantId: tenantA.id,
            identitySubjectId,
            assuranceLevel: "L2",
            lifecycle: "verified",
          })
          .returning(),
      "23505",
    );

    const tenantB = await createTenant({ slug: nextSlug("unique-tenant-b") });
    const secondMembership = await createMembership(tenantB.id, {
      identitySubjectId,
    });
    expect(secondMembership.identitySubjectId).toBe(identitySubjectId);
    expect(secondMembership.tenantId).toBe(tenantB.id);
  });

  it("rejects a Membership referencing a nonexistent Tenant", async () => {
    await expectPostgresCode(
      () =>
        insertRawMembership({
          tenantId: randomUUID(),
          identitySubjectId: nextIdentity("foreign-key"),
        }),
      "23503",
    );
  });

  it("proves ON DELETE RESTRICT and ON UPDATE CASCADE metadata", async () => {
    const tenant = await createTenant({ slug: nextSlug("restrict-tenant") });
    const membership = await createMembership(tenant.id);

    await expectPostgresCode(
      () => getDatabase().delete(tenants).where(eq(tenants.id, tenant.id)),
      "23503",
    );

    const membershipAfterDelete = await getDatabase()
      .select({ id: memberships.id })
      .from(memberships)
      .where(eq(memberships.id, membership.id));
    expect(membershipAfterDelete).toHaveLength(1);

    const foreignKeyResult = await getDatabase().execute(sql`
      select
        confdeltype as delete_action,
        confupdtype as update_action,
        pg_get_constraintdef(oid) as definition
      from pg_constraint
      where conname = 'memberships_tenant_id_tenants_id_fk'
    `);
    const foreignKey = foreignKeyResult.rows[0] as {
      delete_action: string;
      update_action: string;
      definition: string;
    };
    expect(foreignKey.delete_action).toBe("r");
    expect(foreignKey.update_action).toBe("c");
    expect(foreignKey.definition).toContain("ON UPDATE CASCADE");
    expect(foreignKey.definition).toContain("ON DELETE RESTRICT");
  });

  it("enforces the declared nonempty database checks", async () => {
    const tenantForMembership = await createTenant();

    await expectPostgresCode(
      () =>
        insertRawTenant({
          slug: nextSlug("blank-display-name"),
          displayName: "   ",
        }),
      "23514",
    );
    await expectPostgresCode(
      () =>
        insertRawTenant({
          slug: nextSlug("blank-timezone"),
          timezone: "   ",
        }),
      "23514",
    );
    await expectPostgresCode(
      () =>
        insertRawMembership({
          tenantId: tenantForMembership.id,
          identitySubjectId: "   ",
        }),
      "23514",
    );
  });

  it("keeps IANA timezone validation in the domain and round-trips valid values", async () => {
    const { isValidIanaTimezone } = await import("@/domain/tenancy/tenant");
    expect(isValidIanaTimezone("Africa/Kampala")).toBe(true);
    expect(isValidIanaTimezone("Mars/Olympus")).toBe(false);

    const tenant = await createTenant({ timezone: "Africa/Kampala" });
    const readTenant = requireValue(
      await getTenantRepository().findTenantById(tenant.id),
      "Timezone test Tenant was not readable.",
    );
    expect(readTenant.timezone).toBe("Africa/Kampala");
  });

  it("round-trips a Tenant through the real Drizzle repository", async () => {
    const tenant = await createTenant({
      slug: nextSlug("tenant-round-trip"),
      displayName: "Synthetic Round Trip Tenant",
      status: "grace",
      timezone: "Africa/Kampala",
    });
    const readTenant = requireValue(
      await getTenantRepository().findTenantBySlug(tenant.slug),
      "Tenant repository did not return the inserted row.",
    );

    expect(readTenant).toMatchObject({
      id: tenant.id,
      slug: tenant.slug,
      displayName: "Synthetic Round Trip Tenant",
      status: "grace",
      timezone: "Africa/Kampala",
    });
    expect(readTenant.createdAt).toBeInstanceOf(Date);
    expect(readTenant.updatedAt).toBeInstanceOf(Date);
  });

  it("round-trips a Membership through the real Drizzle repository", async () => {
    const tenant = await createTenant({ slug: nextSlug("membership-round-trip") });
    const membership = await createMembership(tenant.id, {
      identitySubjectId: nextIdentity("membership-round-trip"),
      assuranceLevel: "L1",
      lifecycle: "stale",
    });
    const readMembership = requireValue(
      await getMembershipRepository().findMembershipByIdForTenant(
        tenant.id,
        membership.id,
      ),
      "Membership repository did not return the inserted row.",
    );
    const readByRelation = requireValue(
      await getMembershipRepository().findMembershipForIdentityAndTenant(
        membership.identitySubjectId,
        tenant.id,
      ),
      "Membership relation lookup did not return the inserted row.",
    );

    expect(readMembership).toMatchObject({
      id: membership.id,
      tenantId: tenant.id,
      identitySubjectId: membership.identitySubjectId,
      assuranceLevel: "L1",
      lifecycle: "stale",
    });
    expect(readByRelation.id).toBe(membership.id);
    expect(readMembership.createdAt).toBeInstanceOf(Date);
    expect(readMembership.updatedAt).toBeInstanceOf(Date);
  });

  it("keeps Membership ID reads explicitly Tenant-scoped and fails closed for malformed UUIDs", async () => {
    const tenantA = await createTenant({ slug: nextSlug("membership-scope-a") });
    const tenantB = await createTenant({ slug: nextSlug("membership-scope-b") });
    const membershipA = await createMembership(tenantA.id, {
      identitySubjectId: nextIdentity("membership-scope-a"),
    });
    const membershipB = await createMembership(tenantB.id, {
      identitySubjectId: nextIdentity("membership-scope-b"),
    });

    const sameTenant = await getMembershipRepository().findMembershipByIdForTenant(
      tenantA.id,
      membershipA.id,
    );
    const foreignMembership =
      await getMembershipRepository().findMembershipByIdForTenant(
        tenantA.id,
        membershipB.id,
      );
    const nonexistentMembership =
      await getMembershipRepository().findMembershipByIdForTenant(
        tenantB.id,
        randomUUID(),
      );
    const foreignOrNonexistent =
      await getMembershipRepository().findMembershipByIdForTenant(
        tenantB.id,
        membershipA.id,
      );
    const malformedTenant =
      await getMembershipRepository().findMembershipByIdForTenant(
        "banana",
        membershipA.id,
      );
    const malformedMembership =
      await getMembershipRepository().findMembershipByIdForTenant(
        tenantA.id,
        "banana",
      );
    const malformedRelation =
      await getMembershipRepository().findMembershipForIdentityAndTenant(
        membershipA.identitySubjectId,
        "banana",
      );

    expect(sameTenant?.id).toBe(membershipA.id);
    expect(foreignMembership).toBeNull();
    expect(nonexistentMembership).toBeNull();
    expect(foreignOrNonexistent).toBeNull();
    expect(foreignOrNonexistent).toEqual(nonexistentMembership);
    expect(malformedTenant).toBeNull();
    expect(malformedMembership).toBeNull();
    expect(malformedRelation).toBeNull();
  });

  it("isolates the active context when one identity has Memberships in two Tenants", async () => {
    const tenantA = await createTenant({ slug: nextSlug("a4-context-a") });
    const tenantB = await createTenant({ slug: nextSlug("a4-context-b") });
    const identitySubjectId = nextIdentity("a4-dual-membership");
    const membershipA = await createMembership(tenantA.id, {
      identitySubjectId,
      assuranceLevel: "L1",
      lifecycle: "verified",
    });
    const membershipB = await createMembership(tenantB.id, {
      identitySubjectId,
      assuranceLevel: "L3",
      lifecycle: "on_leave",
    });

    const contextA = await getContextService().resolveRequestContext(
      { identitySubjectId },
      { tenantId: tenantA.id },
    );
    const contextB = await getContextService().resolveRequestContext(
      { identitySubjectId },
      { tenantId: tenantB.id },
    );

    expect(contextA).toEqual({
      resolved: true,
      context: {
        identitySubjectId,
        tenantId: tenantA.id,
        tenantStatus: tenantA.status,
        membershipId: membershipA.id,
        assuranceLevel: "L1",
        membershipStatus: "verified",
      },
    });
    expect(contextB).toEqual({
      resolved: true,
      context: {
        identitySubjectId,
        tenantId: tenantB.id,
        tenantStatus: tenantB.status,
        membershipId: membershipB.id,
        assuranceLevel: "L3",
        membershipStatus: "on_leave",
      },
    });

    expect(JSON.stringify(contextA)).not.toContain(tenantB.id);
    expect(JSON.stringify(contextA)).not.toContain(membershipB.id);
    expect(JSON.stringify(contextB)).not.toContain(tenantA.id);
    expect(JSON.stringify(contextB)).not.toContain(membershipA.id);
    await expect(
      getContextService().resolveRequestContext({ identitySubjectId }),
    ).resolves.toEqual({ resolved: false, code: "TENANT_REQUIRED" });

    const membershipAUnderB =
      await getMembershipRepository().findMembershipByIdForTenant(
        tenantB.id,
        membershipA.id,
      );
    const membershipBUnderA =
      await getMembershipRepository().findMembershipByIdForTenant(
        tenantA.id,
        membershipB.id,
      );
    const nonexistent =
      await getMembershipRepository().findMembershipByIdForTenant(
        tenantA.id,
        randomUUID(),
      );

    expect(membershipAUnderB).toBeNull();
    expect(membershipBUnderA).toBeNull();
    expect(membershipAUnderB).toEqual(nonexistent);
    expect(membershipBUnderA).toEqual(nonexistent);
  });

  it("resolves trusted context through real repositories and application policy", async () => {
    const tenant = await createTenant({ slug: nextSlug("context-tenant") });
    const membership = await createMembership(tenant.id, {
      identitySubjectId: nextIdentity("context-identity"),
      assuranceLevel: "L2",
      lifecycle: "verified",
    });
    const result = await getContextService().resolveRequestContext(
      { identitySubjectId: membership.identitySubjectId },
      { tenantId: tenant.id },
    );

    expect(result).toEqual({
      resolved: true,
      context: {
        identitySubjectId: membership.identitySubjectId,
        tenantId: tenant.id,
        tenantStatus: "active",
        membershipId: membership.id,
        assuranceLevel: "L2",
        membershipStatus: "verified",
      },
    });
  });

  it("equates nonexistent Tenants with existing Tenants that have no Membership", async () => {
    const existingTenant = await createTenant({
      slug: nextSlug("context-no-membership"),
    });
    const existingWithoutMembership =
      await getContextService().resolveRequestContext(
        { identitySubjectId: nextIdentity("context-missing-membership") },
        { tenantId: existingTenant.id },
      );
    const nonexistentTenant = await getContextService().resolveRequestContext(
      { identitySubjectId: nextIdentity("context-missing-tenant") },
      { tenantId: randomUUID() },
    );

    expect(existingWithoutMembership).toEqual({
      resolved: false,
      code: "TENANT_SCOPE_NOT_FOUND",
    });
    expect(nonexistentTenant).toEqual(existingWithoutMembership);
  });

  it("rejects malformed Tenant UUIDs before PostgreSQL and hardens the Tenant repository", async () => {
    const tenantRepositoryResult =
      await getTenantRepository().findTenantById("banana");
    const resolution = await getContextService().resolveRequestContext(
      { identitySubjectId: nextIdentity("context-malformed-tenant") },
      { tenantId: "banana" },
    );

    expect(tenantRepositoryResult).toBeNull();
    expect(resolution).toEqual({
      resolved: false,
      code: "TENANT_SCOPE_NOT_FOUND",
    });
  });

  it("resolves restrictive lifecycle states as trusted facts", async () => {
    const suspendedTenant = await createTenant({
      slug: nextSlug("suspended-tenant"),
      status: "suspended",
    });
    const suspendedTenantMembership = await createMembership(
      suspendedTenant.id,
      { identitySubjectId: nextIdentity("suspended-tenant") },
    );
    const suspendedTenantResult = await getContextService().resolveRequestContext(
      { identitySubjectId: suspendedTenantMembership.identitySubjectId },
      { tenantId: suspendedTenant.id },
    );
    expect(suspendedTenantResult).toMatchObject({
      resolved: true,
      context: { tenantStatus: "suspended" },
    });

    const staleTenant = await createTenant({ slug: nextSlug("stale-membership") });
    const staleMembership = await createMembership(staleTenant.id, {
      identitySubjectId: nextIdentity("stale-membership"),
      lifecycle: "stale",
    });
    const staleResult = await getContextService().resolveRequestContext(
      { identitySubjectId: staleMembership.identitySubjectId },
      { tenantId: staleTenant.id },
    );
    expect(staleResult).toMatchObject({
      resolved: true,
      context: { membershipStatus: "stale" },
    });

    const participationTenant = await createTenant({
      slug: nextSlug("participation-suspended"),
    });
    const participationMembership = await createMembership(
      participationTenant.id,
      {
        identitySubjectId: nextIdentity("participation-suspended"),
        lifecycle: "participation_suspended",
      },
    );
    const participationResult =
      await getContextService().resolveRequestContext(
        { identitySubjectId: participationMembership.identitySubjectId },
        { tenantId: participationTenant.id },
      );
    expect(participationResult).toMatchObject({
      resolved: true,
      context: { membershipStatus: "participation_suspended" },
    });
  });

  it("rejects a persisted cross-Tenant context join", async () => {
    const tenantA = await createTenant({ slug: nextSlug("cross-tenant-a") });
    const tenantB = await createTenant({ slug: nextSlug("cross-tenant-b") });
    const membershipA = await createMembership(tenantA.id, {
      identitySubjectId: nextIdentity("cross-tenant"),
    });
    const readTenantB = requireValue(
      await getTenantRepository().findTenantById(tenantB.id),
      "Tenant B was not readable.",
    );
    const readMembershipA = requireValue(
      await getMembershipRepository().findMembershipByIdForTenant(
        tenantA.id,
        membershipA.id,
      ),
      "Membership A was not readable.",
    );

    expect(
      validateRequestContext({
        identitySubjectId: membershipA.identitySubjectId,
        tenant: readTenantB,
        membership: readMembershipA,
      }),
    ).toEqual({ resolved: false, code: "CONTEXT_MISMATCH" });
  });

  it("rejects a persisted cross-identity context join", async () => {
    const tenant = await createTenant({ slug: nextSlug("cross-identity") });
    const membership = await createMembership(tenant.id, {
      identitySubjectId: nextIdentity("identity-a"),
    });
    const readTenant = requireValue(
      await getTenantRepository().findTenantById(tenant.id),
      "Cross-identity Tenant was not readable.",
    );
    const readMembership = requireValue(
      await getMembershipRepository().findMembershipByIdForTenant(
        tenant.id,
        membership.id,
      ),
      "Cross-identity Membership was not readable.",
    );

    expect(
      validateRequestContext({
        identitySubjectId: nextIdentity("identity-b"),
        tenant: readTenant,
        membership: readMembership,
      }),
    ).toEqual({ resolved: false, code: "CONTEXT_MISMATCH" });
  });

  it("allows exactly one concurrent Membership for a Tenant and identity", async () => {
    const tenant = await createTenant({ slug: nextSlug("concurrent") });
    const identitySubjectId = nextIdentity("concurrent");
    const insertAttempt = () =>
      getDatabase()
        .insert(memberships)
        .values({
          tenantId: tenant.id,
          identitySubjectId,
          assuranceLevel: "L2",
          lifecycle: "verified",
        })
        .returning();

    const results = await Promise.allSettled([insertAttempt(), insertAttempt()]);
    const successes = results.filter(
      (result) => result.status === "fulfilled",
    );
    const failures = results.filter((result) => result.status === "rejected");

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expect(
      getPostgresCode((failures[0] as PromiseRejectedResult).reason),
    ).toBe("23505");

    const persisted = await getDatabase()
      .select({ id: memberships.id })
      .from(memberships)
      .where(
        and(
          eq(memberships.tenantId, tenant.id),
          eq(memberships.identitySubjectId, identitySubjectId),
        ),
      );
    expect(persisted).toHaveLength(1);
  });

  it("rolls back a real PostgreSQL transaction completely", async () => {
    const slug = nextSlug("rollback");
    const identitySubjectId = nextIdentity("rollback");

    await expect(
      getDatabase().transaction(async (transaction) => {
        const tenantRows = await transaction
          .insert(tenants)
          .values({
            slug,
            displayName: `Synthetic rollback ${runPrefix}`,
            status: "active",
            timezone: "Africa/Kampala",
          })
          .returning();
        const tenant = tenantRows[0];

        if (!tenant) {
          throw new Error("Rollback Tenant insert returned no row.");
        }

        await transaction.insert(memberships).values({
          tenantId: tenant.id,
          identitySubjectId,
          assuranceLevel: "L2",
          lifecycle: "verified",
        });
        throw new Error(ROLLBACK_MARKER);
      }),
    ).rejects.toThrow(ROLLBACK_MARKER);

    const remainingTenant = await getDatabase()
      .select({ id: tenants.id })
      .from(tenants)
      .where(eq(tenants.slug, slug));
    const remainingMembership = await getDatabase()
      .select({ id: memberships.id })
      .from(memberships)
      .where(eq(memberships.identitySubjectId, identitySubjectId));
    expect(remainingTenant).toHaveLength(0);
    expect(remainingMembership).toHaveLength(0);
  });
});
