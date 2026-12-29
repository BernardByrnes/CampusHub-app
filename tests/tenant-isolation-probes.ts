import { readFileSync } from "node:fs";
import { PgDialect, getTableConfig } from "drizzle-orm/pg-core";
import { expect, vi } from "vitest";

vi.mock("@/server/db/client", () => ({ db: {} }));

import { validateRequestContext } from "@/domain/authorization/context-policy";
import {
  PersistedPublicationAudienceBatchResolver,
  PersistedPublicationAudienceResolver,
} from "@/application/content/publication-read-resolvers";
import type { ResourceReadViewer } from "@/domain/authorization/resource-read-policy";
import type { ResolvedTenantReadFacts } from "@/domain/authorization/publication-read-contract";
import type { Publication } from "@/domain/content/publication";
import type { CreatePublicationDraftInput } from "@/domain/content/publication-draft";
import type { UpdatePublicationDraftInput } from "@/domain/content/publication-draft-edit";
import type { PublishPublicationInput } from "@/domain/content/publication-publish";
import { CreatePublicationService } from "@/application/content/create-publication";
import { CampusHomeService } from "@/application/content/campus-home";
import { EditPublicationDraftService } from "@/application/content/edit-publication-draft";
import { PublishPublicationService } from "@/application/content/publish-publication";
import { ListPublicationsService } from "@/application/content/list-publications";
import { ReadPublicationService } from "@/application/content/read-publication";
import { SportsManagementService } from "@/application/sports/manage-sports";
import { FixtureManagementService } from "@/application/sports/manage-fixtures";
import { ListFixturesService } from "@/application/sports/list-fixtures";
import { ListResultsService } from "@/application/sports/list-results";
import { ResultManagementService } from "@/application/sports/manage-results";
import { EventManagementService } from "@/application/events/manage-events";
import { ReadEventService } from "@/application/events/read-events";
import type { EventRecord } from "@/server/repositories/event-repository";
import { OrganiserManagementService } from "@/application/organisers/manage-organisers";
import { EventRsvpService } from "@/application/events/manage-event-rsvp";
import { evaluateEventParticipation } from "@/domain/events/event-rsvp";
import { PostgresAuthorizedEventManagementExecutor } from "@/server/authorization/postgres-authorized-events";
import { PostgresAuthorizedOrganiserManagementExecutor } from "@/server/authorization/postgres-authorized-organisers";
import {
  getPublicationAudienceReadinessForTenant,
  validatePublicationAudienceConfirmationForTenant,
} from "@/application/content/publication-audience-readiness";
import { validatePublicationAudienceConfirmation } from "@/domain/authorization/publication-audience-confirmation";
import { RequestContextService } from "@/application/context/resolve-request-context";
import {
  resolveStudentHomeContext,
  type StudentHomeContextDependencies,
} from "@/server/context/student-home-context";
import type { TrustedRequestContext } from "@/domain/authorization/trusted-request-context";
import type { CampusHubDatabase } from "@/server/db/client";
import {
  academicDivisions,
  auditEvents,
  campuses,
  guildTerms,
  memberships,
  publicationAudienceCriteria,
  programmes,
  publications,
  residences,
  roleGrants,
  competitions,
  fixtures,
  resultRevisions,
  results,
  sports,
  teams,
  tenantAcademicYearConfig,
  events,
  eventAudienceCriteria,
  opportunities,
  opportunityAudienceCriteria,
  opportunityVettingRecords,
  eventLifecycleHistory,
  tenantModuleStates,
  eventRsvps,
  eventRsvpIdempotency,
  xpLedgerEntries,
  xpSourceClaims,
  xpEventRsvpSourceClaims,
  quizEditions,
  quizSnapshots,
  quizSnapshotItems,
  quizAttempts,
  quizAttemptGenerations,
  quizCompletionSources,
  quizRetryReceipts,
  sponsors,
  sponsorPlacements,
  organisers,
  tenants,
  type MembershipRow,
} from "@/server/db/schema";
import { DrizzleMembershipRepository } from "@/server/repositories/membership-repository";
import { finalizeOwnQuiz, readOwnQuizResultProjection, startOrResumeOwnQuiz } from "@/server/repositories/quiz-repository";
import { readOwnXpSummary,readOwnXpSummaryReadOnly } from "@/server/repositories/own-xp-summary-repository";
import { createSponsor,changeSponsor,createSponsorPlacementDraft,changeSponsorPlacementDraft,approveSponsorPlacementDraft,suspendSponsorPlacement,type SyntheticSponsorshipPorts } from "@/server/repositories/sponsorship-draft-repository";
import { lockTenantMembershipXpDayInTransaction } from "@/server/repositories/xp-ledger-repository";
import { DrizzleFixtureRepository } from "@/server/repositories/fixture-repository";
import { DrizzleResultRepository } from "@/server/repositories/result-repository";
import { DrizzlePublicationRepository } from "@/server/repositories/publication-repository";
import { DrizzleGuildTermRepository } from "@/server/repositories/guild-term-repository";
import { DrizzleRoleGrantRepository } from "@/server/repositories/role-grant-repository";
import { PostgresCapabilityAuthorizer } from "@/server/authorization/postgres-capability-authorizer";
import { PostgresPrivilegedMutationAuthority } from "@/server/authorization/postgres-privileged-mutation-authority";
import { PostgresAuthorizedSportsManagementExecutor } from "@/server/authorization/postgres-authorized-sports";

const tenantAId = "00000000-0000-4000-8000-000000000001";
const tenantBId = "00000000-0000-4000-8000-000000000002";
const membershipAId = "00000000-0000-4000-8000-000000000011";
const membershipBId = "00000000-0000-4000-8000-000000000012";
const termId = "00000000-0000-4000-8000-000000000013";
const publicationId = "00000000-0000-4000-8000-000000000021";
const foreignPublicationId = "00000000-0000-4000-8000-000000000022";
const now = new Date("2026-01-15T12:00:00.000Z");

const tenantA = {
  id: tenantAId,
  slug: "tenant-a",
  displayName: "Tenant A",
  status: "active" as const,
  timezone: "Africa/Kampala",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
};
const tenantB = { ...tenantA, id: tenantBId, slug: "tenant-b" };
const membershipA = {
  id: membershipAId,
  tenantId: tenantAId,
  identitySubjectId: "same-identity",
  assuranceLevel: "L2" as const,
  lifecycle: "verified" as const,
  createdAt: tenantA.createdAt,
  updatedAt: tenantA.updatedAt,
};
const membershipB = { ...membershipA, id: membershipBId, tenantId: tenantBId };

const tenantFactsA: ResolvedTenantReadFacts = {
  tenantId: tenantAId,
  tenantStatus: "active",
  publicSurfacePermitted: true,
  onLeaveReadEnabled: true,
  alumniPublicReadEnabled: true,
};
const anonymousViewerA: ResourceReadViewer = {
  kind: "anonymous",
  tenantId: tenantAId,
};
const publicationA: Publication = {
  id: publicationId,
  tenantId: tenantAId,
  version: 1,
  type: "news",
  title: "Tenant A publication",
  body: "Tenant A body",
  priority: "standard",
  visibility: "PUBLIC",
  lifecycle: "published",
  audienceMode: "entire_tenant",
  authorOfficeLabel: "Communications",
  publishAt: new Date("2026-01-10T12:00:00.000Z"),
  expiresAt: null,
  createdAt: tenantA.createdAt,
  updatedAt: tenantA.updatedAt,
};
const publicationDraftA: Publication = {
  ...publicationA,
  lifecycle: "draft",
  publishAt: null,
};

function expectTenantOwnedTable(table: unknown): void {
  const config = getTableConfig(table as never);
  const columns = Object.values(config.columns) as Array<{ name: string }>;
  expect(columns.map((column) => column.name)).toContain("tenant_id");
  expect(config.foreignKeys.length).toBeGreaterThan(0);
}

function expectForeignKey(
  table: unknown,
  localColumns: readonly string[],
  foreignColumns: readonly string[],
): void {
  const config = getTableConfig(table as never);
  const found = config.foreignKeys.some((foreignKey) => {
    const reference = foreignKey.reference();
    return (
      reference.columns.map((column) => column.name).join(",") ===
        localColumns.join(",") &&
      reference.foreignColumns.map((column) => column.name).join(",") ===
        foreignColumns.join(",") &&
      foreignKey.onDelete === "restrict" &&
      foreignKey.onUpdate === "cascade"
    );
  });

  expect(found).toBe(true);
}

function expectTenantCompositeIdentity(table: unknown): void {
  const config = getTableConfig(table as never);
  const uniqueConstraintNames = config.uniqueConstraints.map(
    (constraint) => constraint.name,
  );
  expect(uniqueConstraintNames).toContain(`${config.name}_tenant_id_id_unique`);
  expectForeignKey(table, ["tenant_id"], ["id"]);
}

async function membershipContextProbe(): Promise<void> {
  const service = new RequestContextService({
    tenants: {
      findTenantById: async (id) => (id === tenantAId ? tenantA : tenantB),
      findTenantBySlug: async (slug) => (slug === tenantA.slug ? tenantA : tenantB),
    },
    memberships: {
      findMembershipByIdForTenant: async () => null,
      findMembershipForIdentityAndTenant: async (_identity, tenantId) =>
        tenantId === tenantAId ? membershipA : membershipB,
    },
  });

  const contextA = await service.resolveRequestContext(
    { identitySubjectId: "same-identity" },
    { tenantId: tenantAId },
  );
  const contextB = await service.resolveRequestContext(
    { identitySubjectId: "same-identity" },
    { tenantId: tenantBId },
  );

  expect(contextA).toMatchObject({
    resolved: true,
    context: { tenantId: tenantAId, membershipId: membershipAId },
  });
  expect(contextB).toMatchObject({
    resolved: true,
    context: { tenantId: tenantBId, membershipId: membershipBId },
  });
  expect(
    validateRequestContext({
      identitySubjectId: "same-identity",
      tenant: tenantB,
      membership: membershipA,
    }),
  ).toEqual({ resolved: false, code: "CONTEXT_MISMATCH" });
}

async function authStudentContextProbe(): Promise<void> {
  const service = new RequestContextService({
    tenants: {
      findTenantById: async (id) =>
        id === tenantAId ? tenantA : id === tenantBId ? tenantB : null,
      findTenantBySlug: async (slug) =>
        slug === tenantA.slug ? tenantA : slug === tenantB.slug ? tenantB : null,
    },
    memberships: {
      findMembershipByIdForTenant: async () => null,
      findMembershipForIdentityAndTenant: async (identity, tenantId) => {
        if (identity !== "same-identity") return null;
        return tenantId === tenantAId
          ? membershipA
          : tenantId === tenantBId
            ? { ...membershipB, lifecycle: "on_leave" as const }
            : null;
      },
    },
  });

  const dependencies: StudentHomeContextDependencies = {
    readIdentity: async () => ({ identitySubjectId: "same-identity" }),
    readSelectedTenantSlug: async () => tenantA.slug,
    contextResolver: service,
    readTenantBySlug: async (slug) =>
      slug === tenantA.slug ? tenantA : slug === tenantB.slug ? tenantB : null,
  };

  const active = await resolveStudentHomeContext(
    { mode: "current", expectedTenantSlug: tenantA.slug },
    dependencies,
  );
  expect(active).toMatchObject({
    status: "READY",
    tenantSlug: tenantA.slug,
    request: {
      context: {
        tenantId: tenantAId,
        membershipId: membershipAId,
        membershipStatus: "verified",
      },
      tenantFacts: {
        publicSurfacePermitted: false,
        onLeaveReadEnabled: false,
        alumniPublicReadEnabled: false,
      },
    },
  });

  const tamperedQuery = await resolveStudentHomeContext(
    { mode: "current", expectedTenantSlug: tenantB.slug },
    dependencies,
  );
  expect(tamperedQuery).toEqual({ status: "DENIED" });

  const unownedTenant = await resolveStudentHomeContext(
    { mode: "selection", tenantSlug: "not-owned" },
    dependencies,
  );
  expect(unownedTenant).toEqual({ status: "DENIED" });

  const unverifiedMembership = await resolveStudentHomeContext(
    { mode: "selection", tenantSlug: tenantB.slug },
    dependencies,
  );
  expect(unverifiedMembership).toEqual({ status: "DENIED" });
}

async function ownUniversityChoicesProbe(): Promise<void> {
  vi.resetModules();
  const headers = new Headers({ cookie: "campushub-selected-tenant=foreign-campus", "x-subject": "foreign" });
  const session = vi.fn().mockResolvedValue({ user: { id: "signed-x" } });
  const select = vi.fn();
  const where = vi.fn();
  const limit = vi.fn();
  select.mockReturnValue({ from: () => ({ innerJoin: () => ({ where }) }) });
  where.mockReturnValue({ orderBy: () => ({ limit }) });
  limit.mockResolvedValue([{ slug: "campus-a", displayName: "A" }]);
  vi.doMock("next/headers", () => ({ headers: async () => headers }));
  vi.doMock("@/server/auth/auth", () => ({ getAuth: () => ({ api: { getSession: session } }) }));
  vi.doMock("@/server/db/client", () => ({ db: { select } }));

  try {
    const { readOwnUniversityChoices } = await import("@/server/auth/read-own-university-choices");
    const read = readOwnUniversityChoices as (...args: unknown[]) => Promise<unknown>;
    await expect(read({ identitySubjectId: "foreign", tenantSlug: "foreign-campus" })).resolves.toEqual({
      status: "READY", choices: [{ slug: "campus-a", displayName: "A" }], incomplete: false,
    });
    expect(session).toHaveBeenCalledExactlyOnceWith({ headers, query: { disableCookieCache: true } });
    expect(Object.keys(select.mock.calls[0]?.[0])).toEqual(["slug", "displayName"]);
    const firstWhere = new PgDialect().sqlToQuery(where.mock.calls[0]?.[0]);
    expect(firstWhere.params).toEqual(["signed-x", "verified", "active"]);
    expect(firstWhere.sql).toContain('"memberships"."identity_subject_id"');
    expect(firstWhere.sql).toContain('"memberships"."lifecycle"');
    expect(firstWhere.sql).toContain('"tenants"."status"');
    expect(limit).toHaveBeenCalledExactlyOnceWith(21);

    session.mockResolvedValueOnce({ user: { id: "signed-y" } });
    limit.mockResolvedValueOnce([]);
    await expect(read()).resolves.toEqual({ status: "READY", choices: [], incomplete: false });
    expect(new PgDialect().sqlToQuery(where.mock.lastCall?.[0]).params).toEqual(["signed-y", "verified", "active"]);

    select.mockClear();
    session.mockResolvedValueOnce(null);
    await expect(read()).resolves.toEqual({ status: "AUTH_REQUIRED" });
    expect(select).not.toHaveBeenCalled();

    session.mockResolvedValueOnce({ user: { id: "signed-x" } });
    limit.mockResolvedValueOnce([{ slug: "campus-a", displayName: "A", identitySubjectId: "foreign" }]);
    await expect(read()).resolves.toEqual({ status: "UNAVAILABLE" });
  } finally {
    vi.doUnmock("next/headers");
    vi.doUnmock("@/server/auth/auth");
    vi.doMock("@/server/db/client", () => ({ db: {} }));
    vi.resetModules();
  }
}

async function membershipIdProbe(): Promise<void> {
  const database = {
    select: () => {
      throw new Error("malformed Membership UUID reached SQL");
    },
  } as unknown as CampusHubDatabase;
  const repository = new DrizzleMembershipRepository(database);

  await expect(
    repository.findMembershipByIdForTenant("banana", membershipAId),
  ).resolves.toBeNull();
  await expect(
    repository.findMembershipByIdForTenant(tenantAId, "banana"),
  ).resolves.toBeNull();
}

function audienceFactsRow(): Pick<
  MembershipRow,
  | "id"
  | "tenantId"
  | "campusId"
  | "campusProvenance"
  | "academicDivisionId"
  | "academicDivisionProvenance"
  | "programmeId"
  | "programmeProvenance"
  | "academicYear"
  | "academicYearProvenance"
  | "residenceState"
  | "residenceId"
  | "residenceProvenance"
> {
  return {
    id: membershipAId,
    tenantId: tenantAId,
    campusId: "00000000-0000-4000-8000-000000000031",
    campusProvenance: "self_declared",
    academicDivisionId: "00000000-0000-4000-8000-000000000032",
    academicDivisionProvenance: "roster_derived",
    programmeId: "00000000-0000-4000-8000-000000000033",
    programmeProvenance: "self_declared",
    academicYear: 2,
    academicYearProvenance: "institution_verified",
    residenceState: "non_resident",
    residenceId: null,
    residenceProvenance: "roster_derived",
  };
}

function audienceFactsDatabase(
  rows: readonly Record<string, unknown>[],
): CampusHubDatabase {
  return {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => rows,
        }),
      }),
    }),
  } as unknown as CampusHubDatabase;
}

async function membershipAudienceFactsProbe(): Promise<void> {
  const malformedDatabase = {
    select: () => {
      throw new Error("malformed audience-facts UUID reached SQL");
    },
  } as unknown as CampusHubDatabase;
  const malformedRepository = new DrizzleMembershipRepository(
    malformedDatabase,
  );

  await expect(
    malformedRepository.findMembershipAudienceFactsByIdForTenant(
      "banana",
      membershipAId,
    ),
  ).resolves.toBeNull();
  await expect(
    malformedRepository.findMembershipAudienceFactsByIdForTenant(
      tenantAId,
      "banana",
    ),
  ).resolves.toBeNull();

  const repository = new DrizzleMembershipRepository(
    audienceFactsDatabase([audienceFactsRow()]),
  );
  await expect(
    repository.findMembershipAudienceFactsByIdForTenant(
      tenantAId,
      membershipAId,
    ),
  ).resolves.toMatchObject({
    membershipId: membershipAId,
    tenantId: tenantAId,
    campus: { provenance: "self_declared" },
  });

  const missingCampusRepository = new DrizzleMembershipRepository(
    audienceFactsDatabase([
      { ...audienceFactsRow(), campusId: null, campusProvenance: null },
    ]),
  );
  await expect(
    missingCampusRepository.findMembershipAudienceFactsByIdForTenant(
      tenantAId,
      membershipAId,
    ),
  ).resolves.toBeNull();

  const foreignOrMissingRepository = new DrizzleMembershipRepository(
    audienceFactsDatabase([]),
  );
  await expect(
    foreignOrMissingRepository.findMembershipAudienceFactsByIdForTenant(
      tenantAId,
      membershipBId,
    ),
  ).resolves.toBeNull();
}

function membershipPersistenceProbe(): void {
  expectTenantOwnedTable(memberships);
  expectForeignKey(memberships, ["tenant_id", "campus_id"], ["tenant_id", "id"]);
  expectForeignKey(
    memberships,
    ["tenant_id", "academic_division_id"],
    ["tenant_id", "id"],
  );
  expectForeignKey(
    memberships,
    ["tenant_id", "programme_id", "academic_division_id"],
    ["tenant_id", "id", "academic_division_id"],
  );
  expectForeignKey(
    memberships,
    ["tenant_id", "residence_id"],
    ["tenant_id", "id"],
  );
}

function publicationAudienceCriteriaPersistenceProbe(): void {
  expectTenantOwnedTable(publicationAudienceCriteria);
  expectForeignKey(
    publicationAudienceCriteria,
    ["tenant_id", "publication_id"],
    ["tenant_id", "id"],
  );
  expectForeignKey(
    publicationAudienceCriteria,
    ["tenant_id", "campus_id"],
    ["tenant_id", "id"],
  );
  expectForeignKey(
    publicationAudienceCriteria,
    ["tenant_id", "academic_division_id"],
    ["tenant_id", "id"],
  );
  expectForeignKey(
    publicationAudienceCriteria,
    ["tenant_id", "programme_id"],
    ["tenant_id", "id"],
  );
  expectForeignKey(
    publicationAudienceCriteria,
    ["tenant_id", "residence_id"],
    ["tenant_id", "id"],
  );

  const config = getTableConfig(publicationAudienceCriteria);
  expect(config.checks.map((constraint) => constraint.name)).toContain(
    "publication_audience_criteria_payload_shape",
  );
  expect(config.indexes.map((index) => index.config.name)).toEqual(
    expect.arrayContaining([
      "publication_audience_criteria_campus_unique",
      "publication_audience_criteria_division_unique",
      "publication_audience_criteria_programme_unique",
      "publication_audience_criteria_academic_year_unique",
      "publication_audience_criteria_specific_residence_unique",
      "publication_audience_criteria_residence_target_unique",
    ]),
  );
}

function auditPersistenceProbe(): void {
  expectTenantOwnedTable(auditEvents);
  expectForeignKey(auditEvents, ["tenant_id"], ["id"]);
  expectForeignKey(
    auditEvents,
    ["tenant_id", "actor_membership_id"],
    ["tenant_id", "id"],
  );

  const config = getTableConfig(auditEvents);
  expect(Object.values(config.columns).map((column) => column.name)).toEqual(
    expect.arrayContaining([
      "id",
      "tenant_id",
      "sequence",
      "event_type",
      "actor_membership_id",
      "resource_type",
      "resource_id",
      "resource_version",
      "occurred_at",
      "event_facts",
      "previous_hash",
      "current_hash",
      "key_version",
      "integrity_format_version",
      "event_contract_version",
    ]),
  );
  expect(config.uniqueConstraints.map((constraint) => constraint.name)).toContain(
    "audit_events_tenant_sequence_unique",
  );
  expect(config.indexes.map((index) => index.config.name)).toEqual(
    expect.arrayContaining([
      "audit_events_tenant_resource",
      "audit_events_tenant_event_type",
      "audit_events_sponsorship_revision_once",
    ]),
  );
  expect(config.checks.map((constraint) => constraint.name)).toEqual(
    expect.arrayContaining([
      "audit_events_sequence_positive",
      "audit_events_event_type_closed",
      "audit_events_resource_type_closed",
      "audit_events_resource_version_positive",
      "audit_events_event_facts_object",
      "audit_events_hash_shape",
      "audit_events_key_version_positive",
      "audit_events_integrity_format_supported",
      "audit_events_event_contract_supported",
      "audit_events_sponsorship_contract",
    ]),
  );
}

function publicationAudienceNoSqlDatabase(): CampusHubDatabase {
  return {
    select: () => {
      throw new Error("invalid audience repository input reached SQL");
    },
    transaction: () => {
      throw new Error("invalid audience repository input reached transaction");
    },
  } as unknown as CampusHubDatabase;
}

async function publicationAudienceDefinitionProbe(): Promise<void> {
  const repository = new DrizzlePublicationRepository(
    publicationAudienceNoSqlDatabase(),
  );

  await expect(
    repository.findPublicationAudienceDefinitionForTenant(
      "banana",
      publicationId,
    ),
  ).resolves.toBeNull();
  await expect(
    repository.findPublicationAudienceDefinitionForTenant(
      tenantAId,
      "banana",
    ),
  ).resolves.toBeNull();

  const emptyDatabase = {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => [],
        }),
      }),
    }),
  } as unknown as CampusHubDatabase;
  const foreignPublicationRepository = new DrizzlePublicationRepository(
    emptyDatabase,
  );
  await expect(
    foreignPublicationRepository.findPublicationAudienceDefinitionForTenant(
      tenantAId,
      foreignPublicationId,
    ),
  ).resolves.toBeNull();
}

async function publicationAudienceDefinitionBatchProbe(): Promise<void> {
  let selectCalls = 0;
  const database = {
    select: () => {
      selectCalls += 1;
      throw new Error("invalid batch audience input reached SQL");
    },
  } as unknown as CampusHubDatabase;
  const repository = new DrizzlePublicationRepository(database);

  await expect(
    repository.findPublicationAudienceDefinitionsForTenant(
      "banana",
      [publicationId],
    ),
  ).resolves.toEqual(new Map());
  await expect(
    repository.findPublicationAudienceDefinitionsForTenant(
      tenantAId,
      ["banana"],
    ),
  ).resolves.toEqual(new Map());
  await expect(
    repository.findPublicationAudienceDefinitionsForTenant(
      tenantAId,
      [publicationId, publicationId],
    ),
  ).resolves.toEqual(new Map());
  await expect(
    repository.findPublicationAudienceDefinitionsForTenant(tenantAId, []),
  ).resolves.toEqual(new Map());
  expect(selectCalls).toBe(0);
}

async function publicationAudienceReplacementProbe(): Promise<void> {
  const repository = new DrizzlePublicationRepository(
    publicationAudienceNoSqlDatabase(),
  );
  const definition = {
    tenantId: tenantAId,
    publicationId,
    mode: "entire_tenant" as const,
    groups: [],
  };

  await expect(
    repository.replaceDraftPublicationAudienceForTenant(
      "banana",
      publicationId,
      1,
      definition,
    ),
  ).resolves.toEqual({ ok: false, error: "NOT_FOUND" });
  await expect(
    repository.replaceDraftPublicationAudienceForTenant(
      tenantAId,
      "banana",
      1,
      definition,
    ),
  ).resolves.toEqual({ ok: false, error: "NOT_FOUND" });

  const emptyTransactionDatabase = {
    transaction: async (
      callback: (transaction: CampusHubDatabase) => Promise<unknown>,
    ) =>
      callback({
        select: () => ({
          from: () => ({
            where: () => ({
              for: () => ({ limit: async () => [] }),
            }),
          }),
        }),
      } as unknown as CampusHubDatabase),
  } as unknown as CampusHubDatabase;
  const foreignPublicationRepository = new DrizzlePublicationRepository(
    emptyTransactionDatabase,
  );
  await expect(
    foreignPublicationRepository.replaceDraftPublicationAudienceForTenant(
      tenantAId,
      foreignPublicationId,
      1,
      { ...definition, publicationId: foreignPublicationId },
    ),
  ).resolves.toEqual({ ok: false, error: "NOT_FOUND" });
}

async function publicationAudienceTargetValidityProbe(): Promise<void> {
  const repository = new DrizzlePublicationRepository(
    publicationAudienceNoSqlDatabase(),
  );
  const entireDefinition = {
    tenantId: tenantAId,
    publicationId,
    mode: "entire_tenant" as const,
    groups: [],
  };

  await expect(
    repository.arePublicationAudienceTargetsCurrentlyValidForTenant(
      tenantAId,
      entireDefinition,
    ),
  ).resolves.toBe(true);
  await expect(
    repository.arePublicationAudienceTargetsCurrentlyValidForTenant(
      tenantBId,
      entireDefinition,
    ),
  ).resolves.toBe(false);
  await expect(
    repository.arePublicationAudienceTargetsCurrentlyValidForTenant(
      tenantAId,
      "banana",
    ),
  ).resolves.toBe(false);
}

async function publicationAudienceCountProbe(): Promise<void> {
  let selectCalls = 0;
  const emptyDatabase = {
    select: () => {
      selectCalls += 1;
      return {
        from: () => ({
          where: () => ({ limit: async () => [] }),
        }),
      };
    },
  } as unknown as CampusHubDatabase;
  const repository = new DrizzlePublicationRepository(emptyDatabase);

  await expect(
    repository.countPublicationAudienceMembershipsForTenant(
      "banana",
      publicationId,
    ),
  ).resolves.toBeNull();
  await expect(
    repository.countPublicationAudienceMembershipsForTenant(
      tenantAId,
      "banana",
    ),
  ).resolves.toBeNull();
  await expect(
    repository.countPublicationAudienceMembershipsForTenant(
      tenantAId,
      foreignPublicationId,
    ),
  ).resolves.toBeNull();
  expect(selectCalls).toBe(1);
}

async function publicationAudienceAtomicProbe(): Promise<void> {
  const repository = new DrizzlePublicationRepository(
    publicationAudienceNoSqlDatabase(),
  );

  await expect(
    repository.readPublicationAudienceReadinessSnapshotForTenant(
      "banana",
      publicationId,
    ),
  ).resolves.toBeNull();
  await expect(
    repository.readPublicationAudienceReadinessSnapshotForTenant(
      tenantAId,
      "banana",
    ),
  ).resolves.toBeNull();
  await expect(
    repository.validatePublicationAudienceConfirmationAtomicallyForTenant(
      "banana",
      publicationId,
      { expectedPublicationVersion: 1, confirmedRecipientCount: 0 },
    ),
  ).resolves.toBeNull();
  await expect(
    repository.validatePublicationAudienceConfirmationAtomicallyForTenant(
      tenantAId,
      "banana",
      { expectedPublicationVersion: 1, confirmedRecipientCount: 0 },
    ),
  ).resolves.toBeNull();
}

async function publicationAudienceReadinessProbe(): Promise<void> {
  const calls: string[] = [];
  const dependencies = {
    publications: {
      readPublicationAudienceReadinessSnapshotForTenant: async (
        tenantId: string,
        id: string,
      ) => {
        calls.push(`snapshot:${tenantId}:${id}`);
        return id === publicationId && tenantId === tenantAId
          ? {
              publication: publicationA,
              definition: null,
              targetsCurrentlyValid: false,
              estimatedRecipientCount: null,
            }
          : null;
      },
      validatePublicationAudienceConfirmationAtomicallyForTenant: async () => null,
    },
  };

  await expect(
    getPublicationAudienceReadinessForTenant(
      dependencies,
      tenantAId,
      foreignPublicationId,
    ),
  ).resolves.toBeNull();
  await expect(
    getPublicationAudienceReadinessForTenant(
      dependencies,
      tenantAId,
      publicationId,
    ),
  ).resolves.toMatchObject({
    audienceDefinitionValid: false,
    targetsCurrentlyValid: false,
    estimatedRecipientCount: null,
  });
  expect(calls).toEqual([
    `snapshot:${tenantAId}:${foreignPublicationId}`,
    `snapshot:${tenantAId}:${publicationId}`,
  ]);
}

async function publicationAudienceConfirmationProbe(): Promise<void> {
  const dependencies = {
    publications: {
      readPublicationAudienceReadinessSnapshotForTenant: async () => null,
      validatePublicationAudienceConfirmationAtomicallyForTenant: async (
        tenantId: string,
        id: string,
        input: unknown,
      ) =>
        tenantId === tenantAId && id === publicationId
          ? validatePublicationAudienceConfirmation(input, {
              publicationVersion: 1,
              estimatedRecipientCount: 2,
              audienceDefinitionValid: true,
              targetsCurrentlyValid: true,
            })
          : null,
    },
  };

  await expect(
    validatePublicationAudienceConfirmationForTenant(
      dependencies,
      tenantBId,
      publicationId,
      { expectedPublicationVersion: 1, confirmedRecipientCount: 2 },
    ),
  ).resolves.toBeNull();
  await expect(
    validatePublicationAudienceConfirmationForTenant(
      dependencies,
      tenantAId,
      publicationId,
      {
        expectedPublicationVersion: 1,
        confirmedRecipientCount: 2,
        identitySubjectIds: ["must-not-be-accepted"],
      },
    ),
  ).resolves.toEqual({ ok: false, error: "RECONFIRM_REQUIRED" });
}

async function publicationDirectProbe(): Promise<void> {
  const draft = { ...publicationA, lifecycle: "draft" as const };
  const service = new ReadPublicationService({
    publications: {
      findPublicationByIdForTenant: async (_tenantId, id) =>
        id === publicationId ? draft : null,
    },
    exposureResolver: {
      resolveExposure: (candidates) =>
        new Map(candidates.map((candidate) => [candidate.id, "READABLE" as const])),
    },
  });
  const input = (id: string) => ({
    tenantId: tenantAId,
    publicationId: id,
    viewer: anonymousViewerA,
    tenantFacts: tenantFactsA,
    now,
  });

  const hidden = await service.getPublicationForRead(input(publicationId));
  const nonexistent = await service.getPublicationForRead(
    input(foreignPublicationId),
  );
  expect(hidden).toEqual({ outcome: "NOT_FOUND" });
  expect(hidden).toEqual(nonexistent);

  const targetedPublication = {
    ...publicationA,
    visibility: "PUBLIC" as const,
    lifecycle: "published" as const,
    audienceMode: "targeted" as const,
    publishAt: new Date("2026-01-10T12:00:00.000Z"),
  };
  let definitionCalls = 0;
  let membershipFactsCalls = 0;
  const audienceResolver = new PersistedPublicationAudienceResolver({
    publications: {
      findPublicationAudienceDefinitionForTenant: async (tenantId, id) => {
        definitionCalls += 1;
        return {
          tenantId,
          publicationId: id,
          mode: "targeted" as const,
          groups: [
            {
              dimension: "campus" as const,
              provenancePolicy: "authoritative_only" as const,
              campusIds: ["00000000-0000-4000-8000-000000000031"],
            },
          ],
        };
      },
    },
    memberships: {
      findMembershipAudienceFactsByIdForTenant: async () => {
        membershipFactsCalls += 1;
        return null;
      },
    },
  });
  const targetedService = new ReadPublicationService({
    publications: {
      findPublicationByIdForTenant: async () => targetedPublication,
    },
    exposureResolver: {
      resolveExposure: (candidates) =>
        new Map(candidates.map((candidate) => [candidate.id, "READABLE" as const])),
    },
    audienceResolver,
  });
  await expect(
    targetedService.getPublicationForRead({
      tenantId: tenantAId,
      publicationId,
      viewer: anonymousViewerA,
      tenantFacts: tenantFactsA,
      now,
    }),
  ).resolves.toEqual({ outcome: "NOT_FOUND" });
  expect(definitionCalls).toBe(1);
  expect(membershipFactsCalls).toBe(0);
}

async function publicationAudienceResolverProbe(): Promise<void> {
  const targetedPublication = {
    ...publicationA,
    visibility: "PUBLIC" as const,
    lifecycle: "published" as const,
    audienceMode: "targeted" as const,
    publishAt: new Date("2026-01-10T12:00:00.000Z"),
  };
  const definition = {
    tenantId: tenantAId,
    publicationId,
    mode: "targeted" as const,
    groups: [
      {
        dimension: "campus" as const,
        provenancePolicy: "authoritative_only" as const,
        campusIds: ["00000000-0000-4000-8000-000000000031"],
      },
    ],
  };
  const membershipViewerA: Extract<
    ResourceReadViewer,
    { kind: "membership" }
  > = {
    kind: "membership",
    context: {
      identitySubjectId: "identity-a",
      tenantId: tenantAId,
      tenantStatus: "active",
      membershipId: membershipAId,
      assuranceLevel: "L2",
      membershipStatus: "verified",
    },
  };
  const membershipViewerB: Extract<
    ResourceReadViewer,
    { kind: "membership" }
  > = {
    kind: "membership",
    context: {
      ...membershipViewerA.context,
      tenantId: tenantBId,
      membershipId: membershipBId,
    },
  };
  const definitionCalls: Array<readonly [string, string]> = [];
  const membershipFactsCalls: Array<readonly [string, string]> = [];
  const resolver = new PersistedPublicationAudienceResolver({
    publications: {
      findPublicationAudienceDefinitionForTenant: async (tenantId, id) => {
        definitionCalls.push([tenantId, id]);
        return definition;
      },
    },
    memberships: {
      findMembershipAudienceFactsByIdForTenant: async (tenantId, id) => {
        membershipFactsCalls.push([tenantId, id]);
        return null;
      },
    },
  });

  await expect(
    resolver.resolveAudience({
      publication: targetedPublication,
      viewer: membershipViewerB,
    }),
  ).resolves.toEqual({ evaluated: true, eligible: false });
  expect(definitionCalls).toEqual([]);
  expect(membershipFactsCalls).toEqual([]);

  await expect(
    resolver.resolveAudience({
      publication: targetedPublication,
      viewer: anonymousViewerA,
    }),
  ).resolves.toEqual({ evaluated: true, eligible: false });
  expect(definitionCalls).toEqual([[tenantAId, publicationId]]);
  expect(membershipFactsCalls).toEqual([]);

  await expect(
    resolver.resolveAudience({
      publication: targetedPublication,
      viewer: membershipViewerA,
    }),
  ).resolves.toEqual({ evaluated: true, eligible: false });
  expect(definitionCalls).toEqual([
    [tenantAId, publicationId],
    [tenantAId, publicationId],
  ]);
  expect(membershipFactsCalls).toEqual([[tenantAId, membershipAId]]);

  const malformedResolver = new PersistedPublicationAudienceResolver({
    publications: {
      findPublicationAudienceDefinitionForTenant: async () => null,
    },
    memberships: {
      findMembershipAudienceFactsByIdForTenant: async () => {
        throw new Error("Membership lookup must not run for malformed definition");
      },
    },
  });
  await expect(
    malformedResolver.resolveAudience({
      publication: targetedPublication,
      viewer: membershipViewerA,
    }),
  ).resolves.toEqual({ evaluated: true, eligible: false });
}

async function publicationAudienceBatchResolverProbe(): Promise<void> {
  const targetedPublication = {
    ...publicationA,
    visibility: "PUBLIC" as const,
    lifecycle: "published" as const,
    audienceMode: "targeted" as const,
    publishAt: new Date("2026-01-10T12:00:00.000Z"),
  };
  const entireTenantPublication = publicationA;
  const definition = {
    tenantId: tenantAId,
    publicationId,
    mode: "targeted" as const,
    groups: [
      {
        dimension: "campus" as const,
        provenancePolicy: "authoritative_only" as const,
        campusIds: ["00000000-0000-4000-8000-000000000031"],
      },
    ],
  };
  const membershipFacts = {
    membershipId: membershipAId,
    tenantId: tenantAId,
    campus: {
      value: "00000000-0000-4000-8000-000000000031",
      provenance: "roster_derived" as const,
    },
    residence: {
      state: "non_resident" as const,
      residenceId: null,
      provenance: "roster_derived" as const,
    },
  };
  const definitionCalls: Array<readonly [string, readonly string[]]> = [];
  const membershipCalls: Array<readonly [string, string]> = [];
  const resolver = new PersistedPublicationAudienceBatchResolver({
    publications: {
      findPublicationAudienceDefinitionsForTenant: async (tenantId, ids) => {
        definitionCalls.push([tenantId, ids]);
        return new Map([[publicationId, definition]]);
      },
    },
    memberships: {
      findMembershipAudienceFactsByIdForTenant: async (tenantId, id) => {
        membershipCalls.push([tenantId, id]);
        return membershipFacts;
      },
    },
  });
  const membershipViewerA: Extract<
    ResourceReadViewer,
    { kind: "membership" }
  > = {
    kind: "membership",
    context: {
      identitySubjectId: "identity-a",
      tenantId: tenantAId,
      tenantStatus: "active",
      membershipId: membershipAId,
      assuranceLevel: "L2",
      membershipStatus: "verified",
    },
  };
  const membershipViewerB: Extract<
    ResourceReadViewer,
    { kind: "membership" }
  > = {
    kind: "membership",
    context: {
      ...membershipViewerA.context,
      tenantId: tenantBId,
      membershipId: membershipBId,
    },
  };

  await expect(
    resolver.resolveAudienceBatch({
      tenantId: tenantAId,
      publications: [targetedPublication],
      viewer: membershipViewerB,
    }),
  ).resolves.toEqual(new Map());
  expect(definitionCalls).toEqual([]);
  expect(membershipCalls).toEqual([]);

  await expect(
    resolver.resolveAudienceBatch({
      tenantId: tenantAId,
      publications: [targetedPublication],
      viewer: anonymousViewerA,
    }),
  ).resolves.toEqual(
    new Map([[publicationId, { evaluated: true, eligible: false }]]),
  );
  expect(definitionCalls).toEqual([]);
  expect(membershipCalls).toEqual([]);

  await expect(
    resolver.resolveAudienceBatch({
      tenantId: tenantAId,
      publications: [targetedPublication],
      viewer: membershipViewerA,
    }),
  ).resolves.toEqual(
    new Map([[publicationId, { evaluated: true, eligible: true }]]),
  );
  expect(definitionCalls).toEqual([[tenantAId, [publicationId]]]);
  expect(membershipCalls).toEqual([[tenantAId, membershipAId]]);

  await expect(
    resolver.resolveAudienceBatch({
      tenantId: tenantAId,
      publications: [entireTenantPublication],
      viewer: membershipViewerA,
    }),
  ).resolves.toEqual(new Map());
  await expect(
    resolver.resolveAudienceBatch({
      tenantId: tenantAId,
      publications: [{ ...targetedPublication, tenantId: tenantBId }],
      viewer: membershipViewerA,
    }),
  ).resolves.toEqual(new Map());
  expect(definitionCalls).toHaveLength(1);
  expect(membershipCalls).toHaveLength(1);
}

async function publicationCollectionProbe(): Promise<void> {
  const foreign = { ...publicationA, id: foreignPublicationId, tenantId: tenantBId };
  let observedTenantId: string | undefined;
  const service = new ListPublicationsService({
    publications: {
      listPublicationCandidatesForTenant: async (query) => {
        observedTenantId = query.tenantId;
        return { items: [foreign], hasMoreCandidateRows: false };
      },
    },
    exposureResolver: {
      resolveExposure: (candidates) =>
        new Map(candidates.map((candidate) => [candidate.id, "READABLE" as const])),
    },
  });

  const result = await service.listPublications({
    tenantId: tenantAId,
    surface: "ACTIVE",
    viewer: anonymousViewerA,
    tenantFacts: tenantFactsA,
    now,
    limit: 1,
  });
  expect(result).toEqual({ outcome: "OK", items: [], nextCursor: null });
  expect(observedTenantId).toBe(tenantAId);
}

async function homeCollectionProbe(): Promise<void> {
  const foreign = {
    ...publicationA,
    id: foreignPublicationId,
    tenantId: tenantBId,
  };
  let observedTenantId: string | undefined;
  const list = new ListPublicationsService({
    publications: {
      listPublicationCandidatesForTenant: async (query) => {
        observedTenantId = query.tenantId;
        return { items: [foreign], hasMoreCandidateRows: false };
      },
    },
    exposureResolver: {
      resolveExposure: (candidates) =>
        new Map(
          candidates.map((candidate) => [candidate.id, "READABLE" as const]),
        ),
    },
  });
  const home = new CampusHomeService({
    listPublications: list,
    readPublication: {
      getPublicationForRead: async () => ({ outcome: "NOT_FOUND" as const }),
    },
  });
  const context: TrustedRequestContext = {
    identitySubjectId: "same-identity",
    tenantId: tenantAId,
    tenantStatus: "active",
    membershipId: membershipAId,
    assuranceLevel: "L2",
    membershipStatus: "verified",
  };

  await expect(
    home.getFeed({
      context,
      tenantFacts: tenantFactsA,
      tenantDisplayName: tenantA.displayName,
      tenantTimezone: tenantA.timezone,
      now,
      limit: 1,
    }),
  ).resolves.toEqual({
    outcome: "READY",
    tenantDisplayName: tenantA.displayName,
    items: [],
    nextCursor: null,
  });
  expect(observedTenantId).toBe(tenantAId);
}

async function homeDetailProbe(): Promise<void> {
  const foreign = {
    ...publicationA,
    id: foreignPublicationId,
    tenantId: tenantBId,
    title: "Tenant B publication",
    body: "Tenant B body",
  };
  const candidates = [publicationA, foreign];
  const observedLookups: Array<readonly [string, string]> = [];
  const read = new ReadPublicationService({
    publications: {
      findPublicationByIdForTenant: async (tenantId, id) => {
        observedLookups.push([tenantId, id]);
        return (
          candidates.find(
            (candidate) =>
              candidate.tenantId === tenantId && candidate.id === id,
          ) ?? null
        );
      },
    },
    exposureResolver: {
      resolveExposure: (items) =>
        new Map(items.map((item) => [item.id, "READABLE" as const])),
    },
  });
  const list = new ListPublicationsService({
    publications: {
      listPublicationCandidatesForTenant: async () => ({
        items: [],
        hasMoreCandidateRows: false,
      }),
    },
    exposureResolver: {
      resolveExposure: (items) =>
        new Map(items.map((item) => [item.id, "READABLE" as const])),
    },
  });
  const home = new CampusHomeService({
    listPublications: list,
    readPublication: read,
  });
  const context: TrustedRequestContext = {
    identitySubjectId: "same-identity",
    tenantId: tenantAId,
    tenantStatus: "active",
    membershipId: membershipAId,
    assuranceLevel: "L2",
    membershipStatus: "verified",
  };
  const detailInput = (id: string) => ({
    context,
    tenantFacts: tenantFactsA,
    tenantDisplayName: tenantA.displayName,
    tenantTimezone: tenantA.timezone,
    publicationId: id,
    now,
  });

  const found = await home.getDetail(detailInput(publicationId));
  expect(found.outcome).toBe("FOUND");
  if (found.outcome === "FOUND") {
    expect(found.publication.id).toBe(publicationId);
    expect(found.publication.title).toBe(publicationA.title);
    expect(found.publication.body).toBe(publicationA.body);
  }

  const foreignResult = await home.getDetail(
    detailInput(foreignPublicationId),
  );
  const nonexistentResult = await home.getDetail(
    detailInput("00000000-0000-4000-8000-000000000023"),
  );
  expect(foreignResult).toEqual({ outcome: "NOT_FOUND" });
  expect(nonexistentResult).toEqual({ outcome: "NOT_FOUND" });
  expect(foreignResult).toEqual(nonexistentResult);
  expect(observedLookups).toEqual([
    [tenantAId, publicationId],
    [tenantAId, foreignPublicationId],
    [tenantAId, "00000000-0000-4000-8000-000000000023"],
  ]);

  const deniedHome = new CampusHomeService({
    listPublications: list,
    readPublication: {
      getPublicationForRead: async () => ({
        outcome: "DENIED" as const,
        code: "MEMBERSHIP_REQUIRED" as const,
      }),
    },
  });
  await expect(
    deniedHome.getDetail(detailInput(publicationId)),
  ).resolves.toEqual({ outcome: "NOT_FOUND" });
}

async function publicationCreateProbe(): Promise<void> {
  const calls: Array<{
    tenantId: string;
    input: CreatePublicationDraftInput;
  }> = [];
  const service = new CreatePublicationService({
    authorizedPublicationCreate: {
      createAuthorizedPublication: async (_request, tenantId, input) => {
        calls.push({ tenantId, input });
        return { outcome: "CREATED", publication: publicationDraftA };
      },
    },
    capabilityAuthorizer: {
      authorize: async () => ({ allowed: true }),
    },
  });
  const trustedContext: TrustedRequestContext = {
    identitySubjectId: "same-identity",
    tenantId: tenantAId,
    tenantStatus: "active",
    membershipId: membershipAId,
    assuranceLevel: "L2",
    membershipStatus: "verified",
  };
  const mfaSessionReference = {
    identitySubjectId: trustedContext.identitySubjectId,
    sessionId: "fixture-session-a",
  };
  const publicationInput: CreatePublicationDraftInput = {
    type: "news",
    title: "Tenant A create probe",
    body: "Tenant A create probe body",
    audienceMode: "entire_tenant",
    authorOfficeLabel: "Communications",
  };
  const canonicalPublicationInput = {
    ...publicationInput,
    priority: "standard" as const,
    visibility: "MEMBERS" as const,
    expiresAt: null,
  };

  await expect(
    service.createPublication({
      trustedContext,
      mfaSessionReference,
      requestedTenantId: tenantBId,
      publication: publicationInput,
    }),
  ).resolves.toEqual({
    outcome: "DENIED",
    code: "TENANT_SCOPE_NOT_FOUND",
  });
  await expect(
    service.createPublication({
      trustedContext,
      mfaSessionReference,
      requestedTenantId: "banana",
      publication: publicationInput,
    }),
  ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
  expect(calls).toHaveLength(0);

  await expect(
    service.createPublication({
      trustedContext,
      mfaSessionReference,
      requestedTenantId: tenantAId,
      publication: publicationInput,
    }),
  ).resolves.toEqual({ outcome: "CREATED", publication: publicationDraftA });
  expect(calls).toEqual([
    { tenantId: tenantAId, input: canonicalPublicationInput },
  ]);
}

async function publicationEditProbe(): Promise<void> {
  const calls: Array<{ tenantId: string; publicationId: string }> = [];
  const tenantBMutations: string[] = [];
  const service = new EditPublicationDraftService({
    authorizedPublicationDraftEdit: {
      editAuthorizedPublication: async (
        _request,
        tenantId,
        publicationId,
      ) => {
        calls.push({ tenantId, publicationId });
        if (tenantId === tenantBId) {
          tenantBMutations.push(publicationId);
        }
        return { outcome: "DENIED", code: "NOT_FOUND" };
      },
    },
    capabilityAuthorizer: {
      authorize: async () => ({ allowed: true }),
    },
  });
  const trustedContext: TrustedRequestContext = {
    identitySubjectId: "same-identity",
    tenantId: tenantAId,
    tenantStatus: "active",
    membershipId: membershipAId,
    assuranceLevel: "L2",
    membershipStatus: "verified",
  };
  const mfaSessionReference = {
    identitySubjectId: trustedContext.identitySubjectId,
    sessionId: "fixture-session-a",
  };
  const editInput: UpdatePublicationDraftInput = {
    expectedVersion: 1,
    type: "notice",
    title: "Tenant A edit probe",
    body: "Tenant A edit probe body",
    priority: "standard",
    visibility: "MEMBERS",
    authorOfficeLabel: "Communications",
    expiresAt: null,
  };

  await expect(
    service.editPublicationDraft({
      trustedContext,
      mfaSessionReference,
      requestedTenantId: tenantAId,
      publicationId: foreignPublicationId,
      edit: editInput,
    }),
  ).resolves.toEqual({ outcome: "DENIED", code: "NOT_FOUND" });
  expect(calls).toEqual([
    { tenantId: tenantAId, publicationId: foreignPublicationId },
  ]);
  expect(tenantBMutations).toHaveLength(0);

  await expect(
    service.editPublicationDraft({
      trustedContext,
      mfaSessionReference,
      requestedTenantId: tenantBId,
      publicationId: foreignPublicationId,
      edit: editInput,
    }),
  ).resolves.toEqual({ outcome: "DENIED", code: "TENANT_SCOPE_NOT_FOUND" });
  expect(calls).toHaveLength(1);
  expect(tenantBMutations).toHaveLength(0);
}

async function publicationPublishProbe(): Promise<void> {
  const calls: Array<{
    tenantId: string;
    publicationId: string;
    input: PublishPublicationInput;
  }> = [];
  const service = new PublishPublicationService({
    authorizedPublicationPublish: {
      publishAuthorizedPublication: async (
        _request,
        tenantId,
        publicationId,
        input,
      ) => {
        calls.push({ tenantId, publicationId, input });
        return { outcome: "DENIED", code: "NOT_FOUND" };
      },
    },
    capabilityAuthorizer: {
      authorize: async () => ({ allowed: true }),
    },
  });
  const trustedContext: TrustedRequestContext = {
    identitySubjectId: "same-identity",
    tenantId: tenantAId,
    tenantStatus: "active",
    membershipId: membershipAId,
    assuranceLevel: "L2",
    membershipStatus: "verified",
  };
  const publishInput = {
    expectedVersion: 1,
    confirmedRecipientCount: 0,
  };

  await expect(
    service.publishPublication({
      trustedContext,
      mfaSessionReference: { identitySubjectId: trustedContext.identitySubjectId, sessionId: "synthetic-session" },
      requestedTenantId: tenantAId,
      publicationId: foreignPublicationId,
      publish: publishInput,
    }),
  ).resolves.toEqual({ outcome: "DENIED", code: "NOT_FOUND" });
  expect(calls).toEqual([
    {
      tenantId: tenantAId,
      publicationId: foreignPublicationId,
      input: publishInput,
    },
  ]);

  await expect(
    service.publishPublication({
      trustedContext,
      mfaSessionReference: { identitySubjectId: trustedContext.identitySubjectId, sessionId: "synthetic-session" },
      requestedTenantId: tenantBId,
      publicationId: foreignPublicationId,
      publish: publishInput,
    }),
  ).resolves.toEqual({ outcome: "DENIED", code: "TENANT_SCOPE_NOT_FOUND" });
  expect(calls).toHaveLength(1);
}

async function guildTermActiveProbe(): Promise<void> {
  const database = {
    select: () => {
      throw new Error("malformed Guild Term Tenant UUID reached SQL");
    },
  } as unknown as CampusHubDatabase;

  await expect(
    new DrizzleGuildTermRepository(database).findActiveGuildTermForTenant(
      "banana",
      now,
    ),
  ).resolves.toBeNull();
}

async function roleGrantCapabilityProbe(): Promise<void> {
  const database = {
    select: () => {
      throw new Error("malformed Role Grant Tenant UUID reached SQL");
    },
  } as unknown as CampusHubDatabase;

  await expect(
    new DrizzleRoleGrantRepository(database).findCapabilityGrantForTenant({
      tenantId: "banana",
      guildTermId: termId,
      membershipId: membershipAId,
      capability: "publication.create",
      moduleScope: "publication",
      now,
      termEndsAt: new Date("2026-12-31T23:59:59.000Z"),
    }),
  ).resolves.toBeNull();
}

async function publicationRetractionProbe(): Promise<void> {
  // Default non-fixture/test scope can never obtain a canonical retract permit.
  const forbidden=vi.fn(async()=>{throw Error("retraction scope must deny before lookup")});
  const authorizer=new PostgresCapabilityAuthorizer({tenants:{findTenantById:forbidden},memberships:{findMembershipByIdForTenant:forbidden},
    guildTerms:{findActiveGuildTermForTenant:forbidden},roleGrants:{findCapabilityGrantForTenant:forbidden}});
  const request={actor:{tenantId:tenantAId,membershipId:membershipAId,identitySubjectId:"same-identity"},
    context:{tenantStatus:"active",membershipStatus:"verified",assuranceLevel:"L2"},capability:"publication.retract",
    scope:{tenantId:tenantAId,module:"publication",resource:"publication"}} as const;
  expect(await authorizer.authorize(request)).toEqual({allowed:false});
  const prepareResource=vi.fn(async()=>true as const),guardedMutation=vi.fn(async()=>true);
  expect(await new PostgresPrivilegedMutationAuthority().run({select:forbidden,execute:forbidden} as never,{
    request,capability:"publication.retract",moduleScope:"publication",resource:"publication",
    prepareResource,guardedMutation})).toEqual({ok:false,code:"PERMISSION_DENIED"});
  expect(forbidden).not.toHaveBeenCalled();expect(prepareResource).not.toHaveBeenCalled();expect(guardedMutation).not.toHaveBeenCalled();
}

async function capabilityAuthorizationProbe(): Promise<void> {
  const authorizer = new PostgresCapabilityAuthorizer({
    tenants: {
      findTenantById: async () => tenantA,
    },
    memberships: {
      findMembershipByIdForTenant: async () => membershipA,
    },
    guildTerms: {
      findActiveGuildTermForTenant: async () => ({
        id: termId,
        tenantId: tenantAId,
        label: "Term A",
        startsAt: new Date("2026-01-01T00:00:00.000Z"),
        endsAt: new Date("2026-12-31T23:59:59.000Z"),
        status: "active" as const,
        createdAt: tenantA.createdAt,
        updatedAt: tenantA.updatedAt,
      }),
    },
    roleGrants: {
      findCapabilityGrantForTenant: async () => ({
        id: "00000000-0000-4000-8000-000000000031",
        tenantId: tenantAId,
        guildTermId: termId,
        membershipId: membershipAId,
        role: "publisher" as const,
        capability: "publication.create" as const,
        moduleScope: "publication" as const,
        expiresAt: new Date("2026-12-01T00:00:00.000Z"),
        revokedAt: null,
        createdAt: tenantA.createdAt,
        updatedAt: tenantA.updatedAt,
      }),
    },
    clock: { now: () => now },
  });

  await expect(
    authorizer.authorize({
      actor: {
        identitySubjectId: "same-identity",
        tenantId: tenantAId,
        membershipId: membershipAId,
      },
      context: {
        tenantStatus: "active",
        membershipStatus: "verified",
        assuranceLevel: "L2",
      },
      capability: "publication.create",
      scope: {
        tenantId: tenantAId,
        module: "publication",
        resource: "publication",
      },
    }),
  ).resolves.toEqual({ allowed: true });

  await expect(
    authorizer.authorize({
      actor: {
        identitySubjectId: "same-identity",
        tenantId: tenantAId,
        membershipId: membershipAId,
      },
      context: {
        tenantStatus: "active",
        membershipStatus: "verified",
        assuranceLevel: "L2",
      },
      capability: "publication.create",
      scope: {
        tenantId: tenantBId,
        module: "publication",
        resource: "publication",
      },
    }),
  ).resolves.toEqual({ allowed: false });
}

async function sportsManagementProbe(): Promise<void> {
  const trustedContext: TrustedRequestContext = {
    identitySubjectId: "same-identity",
    tenantId: tenantAId,
    tenantStatus: "active",
    membershipId: membershipAId,
    assuranceLevel: "L2",
    membershipStatus: "verified",
  };
  const calls: string[] = [];
  const service = new SportsManagementService({
    capabilityAuthorizer: {
      authorize: async () => {
        calls.push("authorize");
        return { allowed: true };
      },
    },
    gateway: {
      createSport: async () => {
        calls.push("createSport");
        return { ok: false, error: "PERMISSION_DENIED" };
      },
      updateSport: async () => {
        calls.push("updateSport");
        return { ok: false, error: "PERMISSION_DENIED" };
      },
      deactivateSport: async () => {
        calls.push("deactivateSport");
        return { ok: false, error: "PERMISSION_DENIED" };
      },
      createCompetition: async () => {
        calls.push("createCompetition");
        return { ok: false, error: "PERMISSION_DENIED" };
      },
      updateCompetition: async () => {
        calls.push("updateCompetition");
        return { ok: false, error: "PERMISSION_DENIED" };
      },
      deactivateCompetition: async () => {
        calls.push("deactivateCompetition");
        return { ok: false, error: "PERMISSION_DENIED" };
      },
      createTeam: async () => {
        calls.push("createTeam");
        return { ok: false, error: "PERMISSION_DENIED" };
      },
      updateTeam: async () => {
        calls.push("updateTeam");
        return { ok: false, error: "PERMISSION_DENIED" };
      },
      deactivateTeam: async () => {
        calls.push("deactivateTeam");
        return { ok: false, error: "PERMISSION_DENIED" };
      },
    },
    sports: { listSportsForTenant: async () => [] },
    competitions: { listCompetitionsForTenant: async () => [] },
    teams: { listTeamsForTenant: async () => [] },
  });

  await expect(
    service.createSport({
      trustedContext,
      requestedTenantId: tenantBId,
      sport: { name: "Tenant B must not be reachable" },
    }),
  ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
  expect(calls).toEqual([]);
}

async function sportsAuthorizationProbe(): Promise<void> {
  const authorizer = new PostgresCapabilityAuthorizer({
    tenants: {
      findTenantById: async () => tenantA,
    },
    memberships: {
      findMembershipByIdForTenant: async () => membershipA,
    },
    guildTerms: {
      findActiveGuildTermForTenant: async () => ({
        id: termId,
        tenantId: tenantAId,
        label: "Term A",
        startsAt: new Date("2026-01-01T00:00:00.000Z"),
        endsAt: new Date("2026-12-31T23:59:59.000Z"),
        status: "active" as const,
        createdAt: tenantA.createdAt,
        updatedAt: tenantA.updatedAt,
      }),
    },
    roleGrants: {
      findCapabilityGrantForTenant: async () => ({
        id: "00000000-0000-4000-8000-000000000032",
        tenantId: tenantAId,
        guildTermId: termId,
        membershipId: membershipAId,
        role: "publisher" as const,
        capability: "sport.manage" as const,
        moduleScope: "sports" as const,
        expiresAt: new Date("2026-12-01T00:00:00.000Z"),
        revokedAt: null,
        createdAt: tenantA.createdAt,
        updatedAt: tenantA.updatedAt,
      }),
    },
    clock: { now: () => now },
  });

  const actor = {
    identitySubjectId: "same-identity",
    tenantId: tenantAId,
    membershipId: membershipAId,
  };
  const context = {
    tenantStatus: "active" as const,
    membershipStatus: "verified" as const,
    assuranceLevel: "L2" as const,
  };

  await expect(
    authorizer.authorize({
      actor,
      context,
      capability: "sport.manage",
      scope: { tenantId: tenantAId, module: "sports", resource: "team" },
    }),
  ).resolves.toEqual({ allowed: true });

  await expect(
    authorizer.authorize({
      actor,
      context,
      capability: "sport.manage",
      scope: { tenantId: tenantAId, module: "publication", resource: "team" },
    }),
  ).resolves.toEqual({ allowed: false });

  await expect(
    authorizer.authorize({
      actor,
      context,
      capability: "sport.manage",
      scope: { tenantId: tenantAId, module: "sports", resource: "fixture" },
    }),
  ).resolves.toEqual({ allowed: true });
}

async function fixturesManagementProbe(): Promise<void> {
  const calls: string[] = [];
  const service = new FixtureManagementService({
    capabilityAuthorizer: {
      authorize: async () => {
        calls.push("authorize");
        return { allowed: true };
      },
    },
    gateway: {
      createFixture: async () => ({ ok: false, error: "PERMISSION_DENIED" }),
      updateFixture: async () => ({ ok: false, error: "PERMISSION_DENIED" }),
      postponeFixture: async () => ({ ok: false, error: "PERMISSION_DENIED" }),
      cancelFixture: async () => ({ ok: false, error: "PERMISSION_DENIED" }),
      completeFixture: async () => ({ ok: false, error: "PERMISSION_DENIED" }),
      abandonFixture: async () => ({ ok: false, error: "PERMISSION_DENIED" }),
    },
    fixtures: { listFixturesForTenant: async () => [] },
  });
  const trustedContext = {
    identitySubjectId: "fixture-probe-identity",
    tenantId: tenantAId,
    membershipId: membershipAId,
    tenantStatus: "active" as const,
    membershipStatus: "verified" as const,
    assuranceLevel: "L2" as const,
  };
  await expect(
    service.createFixture({
      trustedContext,
      requestedTenantId: tenantBId,
      fixture: {},
    }),
  ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
  expect(calls).toEqual([]);
}

async function fixturesStudentReadProbe(): Promise<void> {
  let repositoryCalled = false;
  const service = new ListFixturesService({
    fixtures: {
      listFixturesForTenant: async () => {
        repositoryCalled = true;
        return [];
      },
    },
  });
  const trustedContext = {
    identitySubjectId: "fixture-read-probe-identity",
    tenantId: tenantAId,
    membershipId: membershipAId,
    tenantStatus: "active" as const,
    membershipStatus: "verified" as const,
    assuranceLevel: "L2" as const,
  };
  await expect(
    service.listFixtures({
      trustedContext,
      requestedTenantId: tenantBId,
      filters: {},
    }),
  ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
  expect(repositoryCalled).toBe(false);
}

async function fixturesStudentPageServiceProbe(): Promise<void> {
  let repositoryCalled = false;
  const service = new ListFixturesService({
    fixtures: {
      listFixturesForTenant: async () => [],
      listStudentFixturePageForTenant: async () => {
        repositoryCalled = true;
        return { ok: true as const, items: [] };
      },
    },
  });
  const trustedContext = {
    identitySubjectId: "fixture-page-probe-identity",
    tenantId: tenantAId,
    membershipId: membershipAId,
    tenantStatus: "active" as const,
    membershipStatus: "verified" as const,
    assuranceLevel: "L2" as const,
  };

  await expect(
    service.listStudentFixturePage({
      trustedContext,
      requestedTenantId: tenantBId,
      cursor: "malformed",
      filters: {},
    }),
  ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
  await expect(
    service.listStudentFixturePage({
      trustedContext,
      requestedTenantId: tenantAId,
      cursor: "malformed",
      filters: {},
    }),
  ).resolves.toEqual({ outcome: "INVALID_CURSOR" });
  expect(repositoryCalled).toBe(false);
}

async function fixturesStudentPagePersistenceProbe(): Promise<void> {
  const whereExpressions: unknown[] = [];
  let queryCount = 0;
  const query = {
    from: () => query,
    innerJoin: () => query,
    where: (expression: unknown) => {
      whereExpressions.push(expression);
      return query;
    },
    limit: async () => {
      queryCount += 1;
      return [];
    },
  };
  const transaction = { select: () => query };
  const repository = new DrizzleFixtureRepository({
    transaction: async (callback: (transaction: never) => Promise<unknown>) =>
      callback(transaction as never),
  } as never);
  const boundary = {
    fixtureId: "00000000-0000-4000-8000-000000000099",
    version: 4,
  };

  await expect(
    repository.listStudentFixturePageForTenant(
      tenantAId,
      { sportName: "Football", state: "scheduled" },
      boundary,
    ),
  ).resolves.toEqual({ ok: false, error: "INVALID_CURSOR" });
  expect(queryCount).toBe(1);
  const compiled = new PgDialect().sqlToQuery(whereExpressions[0] as never);
  expect(compiled.sql).toContain('"fixtures"."tenant_id" = $1');
  expect(compiled.sql).toContain('"fixtures"."id" =');
  expect(compiled.sql).toContain('"fixtures"."version" =');
  expect(compiled.sql).toContain('"sports"."name" =');
  expect(compiled.sql).toContain('"fixtures"."state" =');
  expect(compiled.params).toContain(tenantAId);
  expect(compiled.params).toContain(boundary.fixtureId);
  expect(compiled.params).toContain(boundary.version);
}

async function resultPreparedDraftProbe(): Promise<void> {
  const { prepareResultDraftInTransaction } = await import("@/server/repositories/result-repository");
  const fixtureId = "00000000-0000-4000-8000-000000000099";
  const select = vi.fn(), insert = vi.fn(), update = vi.fn();
  const transaction = {select,insert,update} as never;
  const command = {kind:"create",fixtureId,homeScore:0,awayScore:0} as const;
  expect(await prepareResultDraftInTransaction(transaction,"invalid",command)).toEqual({ok:false,code:"NOT_READY"});
  expect(await prepareResultDraftInTransaction(transaction,tenantAId,{...command,tenantId:tenantBId})).toEqual({ok:false,code:"NOT_READY"});
  expect(await prepareResultDraftInTransaction(transaction,tenantAId,{kind:"edit",resultId:fixtureId,expectedVersion:2147483647,homeScore:1,awayScore:1})).toEqual({ok:false,code:"NOT_READY"});
  expect(select).not.toHaveBeenCalled();
  const lock = vi.fn().mockReturnValue({limit:async()=>[{id:fixtureId,tenantId:tenantBId,state:"completed"}]});
  select.mockReturnValue({from:()=>({where:()=>({for:lock})})});
  expect(await prepareResultDraftInTransaction(transaction,tenantAId,command)).toEqual({ok:false,code:"NOT_FOUND"});
  expect(lock).toHaveBeenCalledWith("update");expect(insert).not.toHaveBeenCalled();expect(update).not.toHaveBeenCalled();
}

async function resultPreparedDraftAuthorityProbe(): Promise<void> {
  const { PostgresAuthorizedResultDraftExecutor } = await import("@/server/authorization/postgres-authorized-sports");
  const transaction = vi.fn(), executor = new PostgresAuthorizedResultDraftExecutor({transaction} as never,{} as never);
  const request = {actor:{tenantId:tenantAId,membershipId:membershipAId,identitySubjectId:"synthetic"},context:{tenantStatus:"active",membershipStatus:"verified",assuranceLevel:"L2"},capability:"sport.manage",scope:{tenantId:tenantAId,module:"sports",resource:"result"}} as const;
  const command = {kind:"create",fixtureId:"00000000-0000-4000-8000-000000000099",homeScore:0,awayScore:0} as const;
  const mfa = {identitySubjectId:"synthetic",sessionId:"synthetic-session"};
  const denied = {outcome:"DENIED",code:"PERMISSION_DENIED"};
  expect(await executor.saveDraft(request,tenantBId,command,mfa)).toEqual(denied);
  expect(await executor.saveDraft({...request,scope:{...request.scope,tenantId:tenantBId}},tenantAId,command,mfa)).toEqual(denied);
  expect(await executor.saveDraft({...request,scope:{...request.scope,resource:"fixture"}},tenantAId,command,mfa)).toEqual(denied);
  expect(await executor.saveDraft(request,tenantAId,command,{...mfa,identitySubjectId:"foreign"})).toEqual(denied);
  expect(await executor.saveDraft(request,tenantAId,command,null)).toEqual(denied);
  expect(transaction).not.toHaveBeenCalled();
}

async function resultsAuthorizationProbe(): Promise<void> {
  const executor = new PostgresAuthorizedSportsManagementExecutor({
    database: {} as never,
    authorizer: {} as never,
    auditEvents: {} as never,
  });
  await expect(
    executor.publishResult(
      {
        actor: {
          identitySubjectId: "result-probe-identity",
          tenantId: tenantAId,
          membershipId: membershipAId,
        },
        context: {
          tenantStatus: "active",
          membershipStatus: "verified",
          assuranceLevel: "L2",
        },
        capability: "publication.create" as never,
        scope: { tenantId: tenantAId, module: "sports", resource: "result" },
      },
      tenantAId,
      "00000000-0000-4000-8000-000000000099",
      { expectedVersion: 1 },
    ),
  ).resolves.toEqual({ ok: false, error: "PERMISSION_DENIED" });
}

async function resultsManagementProbe(): Promise<void> {
  let gatewayCalled = false;
  const service = new ResultManagementService({
    capabilityAuthorizer: { authorize: vi.fn() } as never,
    gateway: {
      createResult: async () => {
        gatewayCalled = true;
        return { ok: false, error: "PERSISTENCE_FAILED" };
      },
      updateResultDraft: async () => ({ ok: false, error: "PERSISTENCE_FAILED" }),
      publishResult: async () => ({ ok: false, error: "PERSISTENCE_FAILED" }),
      correctResult: async () => ({ ok: false, error: "PERSISTENCE_FAILED" }),
    },
    results: {
      listManagedResultsForTenant: async () => [],
      listResultRevisionsForTenant: async () => ({ ok: true as const, items: [] }),
    },
  });
  await expect(
    service.createDraftResult({
      trustedContext: {
        identitySubjectId: "result-management-probe",
        tenantId: tenantAId,
        membershipId: membershipAId,
        tenantStatus: "active",
        membershipStatus: "verified",
        assuranceLevel: "L2",
      },
      requestedTenantId: tenantBId,
      result: {
        fixtureId: publicationId,
        homeScore: 1,
        awayScore: 0,
      },
    }),
  ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
  expect(gatewayCalled).toBe(false);
}

async function resultsStudentReadProbe(): Promise<void> {
  let repositoryCalled = false;
  const service = new ListResultsService({
    results: {
      listPublishedResultsForTenant: async () => {
        repositoryCalled = true;
        return [];
      },
      listResultRevisionsForTenant: async () => ({ ok: true as const, items: [] }),
    },
  });
  await expect(
    service.listResults({
      trustedContext: {
        identitySubjectId: "result-read-probe",
        tenantId: tenantAId,
        membershipId: membershipAId,
        tenantStatus: "active",
        membershipStatus: "verified",
        assuranceLevel: "L2",
      },
      requestedTenantId: tenantBId,
      filters: {},
    }),
  ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
  expect(repositoryCalled).toBe(false);
}

async function resultsHistoryPageServiceProbe(): Promise<void> {
  const listPublishedResultsForTenant = vi.fn(async () => []);
  const listResultRevisionsForTenant = vi.fn(async () => ({
    ok: true as const,
    items: [],
  }));
  const listResultRevisionPageForTenant = vi.fn(async () => ({
    ok: true as const,
    items: [],
    hasEarlier: false,
  }));
  const service = new ListResultsService({
    results: {
      listPublishedResultsForTenant,
      listResultRevisionsForTenant,
      listResultRevisionPageForTenant,
    },
  });
  const trustedContext: TrustedRequestContext = {
    identitySubjectId: "result-history-page-probe",
    tenantId: tenantAId,
    membershipId: membershipAId,
    tenantStatus: "active",
    membershipStatus: "verified",
    assuranceLevel: "L2",
  };
  const input = {
    trustedContext,
    resultId: "00000000-0000-4000-8000-000000000082",
    before: "3",
    limit: 2,
  };

  await expect(
    service.listCorrectionHistoryPage({ ...input, requestedTenantId: tenantBId }),
  ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
  await expect(
    service.listCorrectionHistoryPage({
      ...input,
      requestedTenantId: tenantAId,
      before: "03",
    }),
  ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
  expect(listResultRevisionPageForTenant).not.toHaveBeenCalled();
  expect(listResultRevisionsForTenant).not.toHaveBeenCalled();
  expect(listPublishedResultsForTenant).not.toHaveBeenCalled();
}

async function resultsHistoryPagePersistenceProbe(): Promise<void> {
  const localResultId = "00000000-0000-4000-8000-000000000081";
  const foreignResultId = "00000000-0000-4000-8000-000000000082";
  const publishedResults = [
    { id: localResultId, tenantId: tenantAId, lifecycle: "published" },
    { id: foreignResultId, tenantId: tenantBId, lifecycle: "published" },
  ];
  const dialect = new PgDialect();
  const whereCalls: { table: unknown; sql: string; params: unknown[] }[] = [];
  const database = {
    select: () => ({
      from: (table: unknown) => ({
        where: (expression: Parameters<PgDialect["sqlToQuery"]>[0]) => {
          const { sql, params } = dialect.sqlToQuery(expression);
          whereCalls.push({ table, sql, params });
          const query = {
            orderBy: () => query,
            limit: async () =>
              table === results
                ? publishedResults.filter(({ id, tenantId }) =>
                    params.includes(id) && params.includes(tenantId),
                  )
                : [],
          };
          return query;
        },
      }),
    }),
  };
  const repository = new DrizzleResultRepository(database as never);

  await expect(
    repository.listResultRevisionPageForTenant(tenantAId, foreignResultId, "3", 2),
  ).resolves.toEqual({ ok: false, error: "NOT_FOUND" });
  expect(whereCalls).toHaveLength(1);
  expect(whereCalls[0]?.table).toBe(results);
  expect(whereCalls[0]).toMatchObject({
    sql: '("results"."tenant_id" = $1 and "results"."id" = $2)',
    params: [tenantAId, foreignResultId],
  });

  await expect(
    repository.listResultRevisionPageForTenant(tenantAId, localResultId, "3", 2),
  ).resolves.toEqual({ ok: true, items: [], hasEarlier: false });
  expect(whereCalls).toHaveLength(3);
  expect(whereCalls[2]?.table).toBe(resultRevisions);
  expect(whereCalls[2]).toMatchObject({
    sql: '("result_revisions"."tenant_id" = $1 and "result_revisions"."result_id" = $2 and "result_revisions"."revision_number" < $3)',
    params: [tenantAId, localResultId, 3],
  });
}

async function resultsStudentPageServiceProbe(): Promise<void> {
  const resultId = "00000000-0000-4000-8000-000000000083";
  const listStudentResultPageForTenant = vi.fn(
    async () => ({
      ok: true as const,
      items: [],
      nextBoundary: { resultId, version: 3 },
    }),
  );
  const service = new ListResultsService({
    results: {
      listPublishedResultsForTenant: vi.fn(async () => []),
      listResultRevisionsForTenant: vi.fn(async () => ({
        ok: true as const,
        items: [],
      })),
      listStudentResultPageForTenant,
    },
  });
  const trustedContext: TrustedRequestContext = {
    identitySubjectId: "result-student-page-probe",
    tenantId: tenantAId,
    membershipId: membershipAId,
    tenantStatus: "active",
    membershipStatus: "verified",
    assuranceLevel: "L2",
  };
  await expect(
    service.listStudentResultPage({
      trustedContext,
      requestedTenantId: tenantBId,
      cursor: "malformed",
      filters: {},
    }),
  ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
  await expect(
    service.listStudentResultPage({
      trustedContext,
      requestedTenantId: tenantAId,
      cursor: "malformed",
      filters: {},
    }),
  ).resolves.toEqual({ outcome: "INVALID_CURSOR" });
  await expect(
    service.listStudentResultPage({
      trustedContext,
      requestedTenantId: tenantAId,
      cursor: `${resultId}.3`,
      filters: { sportName: ["Football"] },
    }),
  ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
  expect(listStudentResultPageForTenant).not.toHaveBeenCalled();

  await expect(
    service.listStudentResultPage({
      trustedContext,
      requestedTenantId: tenantAId,
      cursor: `${resultId}.3`,
      filters: { sportName: " Football " },
    }),
  ).resolves.toMatchObject({
    outcome: "READY",
    nextCursor: `${resultId}.3`,
  });
  expect(listStudentResultPageForTenant).toHaveBeenCalledWith(
    tenantAId,
    {
      sportName: "Football",
      competitionName: undefined,
      teamName: undefined,
      fixtureId: undefined,
      limit: 50,
    },
    { resultId, version: 3 },
  );
}

async function resultsStudentPagePersistenceProbe(): Promise<void> {
  const expressions: unknown[] = [];
  const limits: number[] = [];
  const query = {
    from: () => query,
    innerJoin: () => query,
    leftJoin: () => query,
    where: (expression: unknown) => {
      expressions.push(expression);
      return query;
    },
    limit: async (limit: number) => {
      limits.push(limit);
      return [];
    },
  };
  const transaction = { select: () => query };
  const transactionConfigs: unknown[] = [];
  const repository = new DrizzleResultRepository({
    transaction: async (
      callback: (transaction: CampusHubDatabase) => Promise<unknown>,
      config: unknown,
    ) => {
      transactionConfigs.push(config);
      return callback(transaction as never);
    },
  } as never);
  const boundary = {
    resultId: "00000000-0000-4000-8000-000000000084",
    version: 7,
  };

  await expect(
    repository.listStudentResultPageForTenant(
      tenantAId,
      {
        sportName: "Football",
        competitionName: "Campus League",
        teamName: "Campus United",
      },
      boundary,
    ),
  ).resolves.toEqual({ ok: false, error: "INVALID_CURSOR" });
  expect(limits).toEqual([1]);
  expect(transactionConfigs).toEqual([
    { isolationLevel: "repeatable read", accessMode: "read only" },
  ]);

  const compiled = new PgDialect().sqlToQuery(expressions[0] as never);
  expect(compiled.sql).toContain('"results"."tenant_id" = $1');
  expect(compiled.sql).toContain('"results"."lifecycle" =');
  expect(compiled.sql).toContain('"sports"."name" =');
  expect(compiled.sql).toContain('"competitions"."name" =');
  expect(compiled.sql).toContain('"result_home_team"."name" =');
  expect(compiled.sql).toContain('"result_away_team"."name" =');
  expect(compiled.sql).toContain('"results"."id" =');
  expect(compiled.sql).toContain('"results"."version" =');
  expect(compiled.params).toEqual(
    expect.arrayContaining([
      tenantAId,
      "published",
      "Football",
      "Campus League",
      "Campus United",
      boundary.resultId,
      boundary.version,
    ]),
  );
}

async function eventsStudentRoutesProbe(): Promise<void> {
  const eligibleId = "00000000-0000-4000-8000-000000000031";
  const draftId = "00000000-0000-4000-8000-000000000032";
  const audienceIneligibleId = "00000000-0000-4000-8000-000000000033";
  const pastId = "00000000-0000-4000-8000-000000000034";
  const foreignId = "00000000-0000-4000-8000-000000000035";
  const missingId = "00000000-0000-4000-8000-000000000036";
  const campusAId = "00000000-0000-4000-8000-000000000041";
  const campusBId = "00000000-0000-4000-8000-000000000042";
  const now = new Date("2026-11-17T10:00:00.000Z");
  const context = {
    identitySubjectId: "synthetic-student-a",
    tenantId: tenantAId,
    membershipId: membershipAId,
    tenantStatus: "active" as const,
    membershipStatus: "verified" as const,
    assuranceLevel: "L2" as const,
  };
  const membershipFacts = {
    membershipId: membershipAId,
    tenantId: tenantAId,
    campus: { value: campusAId, provenance: "institution_verified" as const },
    residence: {
      state: "unknown" as const,
      residenceId: null,
      provenance: "optional" as const,
    },
  };
  const tenantFacts = {
    tenantId: tenantAId,
    tenantStatus: "active" as const,
    publicSurfacePermitted: false,
    onLeaveReadEnabled: false,
    alumniPublicReadEnabled: false,
  };

  function makeEventRecord(
    id: string,
    tenantId: string,
    overrides: Partial<EventRecord["event"]> = {},
  ): EventRecord {
    const audienceMode = overrides.audienceMode ?? "entire_tenant";
    return {
      event: {
        id,
        tenantId,
        version: 1,
        title: "Student event " + id,
        description: "A published campus event.",
        venue: "Main Hall",
        startsAt: new Date("2026-12-01T10:00:00.000Z"),
        endsAt: null,
        campusId: campusAId,
        organiserId: null,
        visibility: "MEMBERS",
        audienceMode,
        rsvpEnabled: false,
        lifecycle: "published",
        cancellationRetentionUntil: null,
        createdAt: now,
        updatedAt: now,
        ...overrides,
      },
      audience: audienceMode === "targeted"
        ? {
            eventId: id,
            tenantId,
            mode: "targeted",
            groups: [{
              dimension: "campus",
              provenancePolicy: "authoritative_only",
              campusIds: [campusBId],
            }],
          }
        : { eventId: id, tenantId, mode: "entire_tenant", groups: [] },
      organiser: null,
      history: [],
    };
  }

  const records = [
    makeEventRecord(eligibleId, tenantAId),
    makeEventRecord(draftId, tenantAId, { lifecycle: "draft" }),
    makeEventRecord(audienceIneligibleId, tenantAId, {
      audienceMode: "targeted",
    }),
    makeEventRecord(pastId, tenantAId, {
      startsAt: new Date("2026-11-16T10:00:00.000Z"),
      endsAt: new Date("2026-11-16T11:00:00.000Z"),
    }),
    makeEventRecord(foreignId, tenantBId),
  ];
  const listCalls: unknown[] = [];
  const lookupCalls: unknown[] = [];
  const membershipCalls: unknown[] = [];
  const reads = new ReadEventService({
    events: {
      findEventByIdForTenant: async (tenantId, eventId) => {
        lookupCalls.push({ tenantId, eventId });
        return records.find(
          (record) =>
            record.event.tenantId === tenantId &&
            record.event.id === eventId,
        ) ?? null;
      },
      listEventsForTenant: async (tenantId, options) => {
        listCalls.push({ tenantId, options });
        return records.filter((record) => record.event.tenantId === tenantId);
      },
    },
    memberships: {
      findMembershipAudienceFactsByIdForTenant: async (
        tenantId,
        membershipId,
      ) => {
        membershipCalls.push({ tenantId, membershipId });
        return tenantId === tenantAId && membershipId === membershipAId
          ? membershipFacts
          : null;
      },
    },
  });
  const viewer = { kind: "membership" as const, context };

  const collection = await reads.listEvents({
    tenantId: tenantAId,
    viewer,
    tenantFacts,
    now,
    surface: "discover",
    limit: 50,
  });
  expect(collection.outcome).toBe("OK");
  if (collection.outcome !== "OK") {
    return;
  }
  expect(collection.items.map((event) => event.id)).toEqual([eligibleId]);
  expect(listCalls).toEqual([{
    tenantId: tenantAId,
    options: { now, surface: "discover", limit: 50 },
  }]);

  const deniedIds = [foreignId, draftId, audienceIneligibleId, missingId];
  for (const eventId of deniedIds) {
    await expect(
      reads.getEventForRead({
        tenantId: tenantAId,
        eventId,
        viewer,
        tenantFacts,
        now,
      }),
    ).resolves.toEqual({ outcome: "NOT_FOUND" });
  }
  expect(lookupCalls).toEqual(
    deniedIds.map((eventId) => ({ tenantId: tenantAId, eventId })),
  );
  expect(
    membershipCalls.every(
      (call) =>
        (call as { tenantId: string; membershipId: string }).tenantId ===
          tenantAId &&
        (call as { tenantId: string; membershipId: string }).membershipId ===
          membershipAId,
    ),
  ).toBe(true);
}
async function eventPublisherDraftsProbe(): Promise<void>{
  const {readPublisherEventDrafts,savePublisherEventDraft}=await import("@/server/events/publisher-event-drafts");
  const {PostgresAuthorizedEventManagementExecutor}=await import("@/server/authorization/postgres-authorized-events");
  const headers=new Headers();
  expect(await readPublisherEventDrafts(headers,"invalid tenant")).toEqual({status:"DENIED"});
  expect(await readPublisherEventDrafts(headers,"tenant-a","invalid")).toEqual({status:"DENIED"});
  expect(await savePublisherEventDraft(headers,"invalid tenant",{kind:"create"},{})).toMatchObject({outcome:"DENIED"});
  const transaction=vi.fn(),executor=new PostgresAuthorizedEventManagementExecutor({database:{transaction},authorizer:{authorize:vi.fn()},auditEvents:{appendEventMutationInTransaction:vi.fn()}} as never);
  expect(await executor.createOrdinaryDraft({} as never,tenantAId,{tenantId:tenantBId})).toEqual({ok:false,error:"NOT_READY"});
  expect(await executor.updateOrdinaryDraft({} as never,tenantAId,membershipAId,{tenantId:tenantBId})).toEqual({ok:false,error:"NOT_READY"});
  expect(transaction).not.toHaveBeenCalled();
}

async function resultPublisherDraftsProbe(): Promise<void> {
  const { readPublisherResultDrafts, savePublisherResultDraft } = await import("@/server/sports/publisher-result-drafts");
  const headers = new Headers();
  expect(await readPublisherResultDrafts(headers, "invalid tenant", { kind: "list" })).toEqual({ status: "DENIED" });
  expect(await readPublisherResultDrafts(headers, "tenant-a", { kind: "edit", resultId: "invalid" })).toEqual({ status: "DENIED" });
  expect(await readPublisherResultDrafts(headers, "tenant-a", { kind: "list", tenantId: "foreign" })).toEqual({ status: "DENIED" });
  expect(await savePublisherResultDraft(headers, "invalid tenant", { kind: "create", fixtureId: "invalid", homeScore: 0, awayScore: 0 })).toMatchObject({ outcome: "DENIED" });
}

async function opportunityPublisherDraftsProbe(): Promise<void> {
  const { readPublisherOpportunityDrafts, savePublisherOpportunityDraft } = await import("@/server/opportunities/publisher-opportunity-drafts");
  const headers = new Headers();
  expect(await readPublisherOpportunityDrafts(headers, "invalid tenant")).toEqual({ status: "DENIED" });
  expect(await readPublisherOpportunityDrafts(headers, "tenant-a", "invalid")).toEqual({ status: "DENIED" });
  expect(await savePublisherOpportunityDraft(headers, "invalid tenant", { kind: "create" }, {})).toMatchObject({ outcome: "DENIED" });
}

async function opportunityAuthorizedDraftProbe(): Promise<void> {
  const { PostgresAuthorizedOpportunityDraftExecutor } = await import("@/server/authorization/postgres-authorized-opportunity-draft");
  const transaction = vi.fn();
  const executor = new PostgresAuthorizedOpportunityDraftExecutor({ transaction } as never);
  const tenantId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const foreign = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const request = { actor: { tenantId, membershipId: foreign, identitySubjectId: "synthetic" },
    context: { tenantStatus: "active", membershipStatus: "verified", assuranceLevel: "L2" },
    capability: "opportunity.manage", scope: { tenantId, module: "opportunity", resource: "opportunity" } } as const;
  const mfa = { identitySubjectId: "synthetic", sessionId: "synthetic-session" };
  const command = { kind: "create", draft: {} } as const;
  const denied = { outcome: "DENIED", code: "PERMISSION_DENIED" };
  expect(await executor.saveDraft(request, foreign, command, mfa)).toEqual(denied);
  expect(await executor.saveDraft({ ...request, capability: "opportunity.publish" }, tenantId, command, mfa)).toEqual(denied);
  expect(await executor.saveDraft({ ...request, scope: { ...request.scope, tenantId: foreign } }, tenantId, command, mfa)).toEqual(denied);
  expect(await executor.saveDraft(request, tenantId, command, { ...mfa, identitySubjectId: "foreign" })).toEqual(denied);
  expect(transaction).not.toHaveBeenCalled();
}

async function opportunityDraftCreateProbe(): Promise<void> {
  const { createOpportunityDraftInTransaction, prepareOpportunityDraftCreateInTransaction } = await import("@/server/repositories/opportunity-repository");
  const tenantId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const insert = vi.fn();
  const select = vi.fn();
  const transaction = { insert, select } as never;
  const draft = { type: "internship", title: "Internship", description: "Description", providerName: "Provider", eligibility: "Eligibility", deadline: new Date("2030-01-01"), applicationMethod: "Online", applicationUrl: "https://example.org/", visibility: "MEMBERS", audienceMode: "entire_tenant", audienceGroups: [] };
  expect(await prepareOpportunityDraftCreateInTransaction(transaction, "invalid", draft)).toBeNull();
  expect(await createOpportunityDraftInTransaction(transaction, "invalid", draft)).toBeNull();
  expect(await createOpportunityDraftInTransaction(transaction, tenantId, { ...draft, tenantId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" })).toBeNull();
  expect(await createOpportunityDraftInTransaction(transaction, tenantId, { ...draft, lifecycle: "published" })).toBeNull();
  expect(insert).not.toHaveBeenCalled();
  expect(select).not.toHaveBeenCalled();
}

async function opportunityDraftEditProbe(): Promise<void> {
  const { editOpportunityDraftInTransaction, prepareOpportunityDraftEditInTransaction } = await import("@/server/repositories/opportunity-repository");
  const tenantId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const opportunityId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const lock = vi.fn().mockResolvedValue([]);
  const select = vi.fn().mockReturnValue({ from: () => ({ where: () => ({ for: lock }) }) });
  const update = vi.fn(), insert = vi.fn(), remove = vi.fn();
  const transaction = { select, update, insert, delete: remove } as never;
  const draft = { type: "internship", title: "Internship", description: "Description", providerName: "Provider", eligibility: "Eligibility", deadline: new Date("2030-01-01"), applicationMethod: "Online", applicationUrl: "https://example.org/", visibility: "MEMBERS", audienceMode: "entire_tenant", audienceGroups: [] };
  expect(await prepareOpportunityDraftEditInTransaction(transaction, "invalid", opportunityId, 1, draft)).toBeNull();
  expect(await editOpportunityDraftInTransaction(transaction, "invalid", opportunityId, 1, draft)).toBeNull();
  expect(await editOpportunityDraftInTransaction(transaction, tenantId, opportunityId, 0, draft)).toBeNull();
  expect(await editOpportunityDraftInTransaction(transaction, tenantId, opportunityId, 2147483647, draft)).toBeNull();
  expect(await editOpportunityDraftInTransaction(transaction, tenantId, opportunityId, 1, { ...draft, tenantId })).toBeNull();
  expect(select).not.toHaveBeenCalled();
  expect(await editOpportunityDraftInTransaction(transaction, tenantId, opportunityId, 1, draft)).toBeNull();
  expect(lock).toHaveBeenCalledWith("update");
  expect(update).not.toHaveBeenCalled();
  expect(insert).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
}

async function opportunityVettingAppendProbe(): Promise<void> {
  const { appendOpportunityVettingInTransaction, prepareOpportunityVettingAppendInTransaction } = await import("@/server/repositories/opportunity-repository");
  const tenantId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const opportunityId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const actorMembershipId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const scope = { tenantId, opportunityId, actorMembershipId, expectedVersion: 1 };
  const facts = { tenantId, opportunityId, checkedVersion: 1, checkedUrl: "https://example.org/",
    providerIdentity: "confirmed", paymentRequirement: "none", contactDetails: "confirmed",
    awardingBody: "unknown", domainMismatch: false, redirect: false,
    prohibitedDomain: null, prohibitedCategory: null, prohibitedBehaviour: null };
  const select = vi.fn();
  const insert = vi.fn();
  const transaction = { select, insert } as never;
  expect(await prepareOpportunityVettingAppendInTransaction(transaction, scope, { ...facts, tenantId: opportunityId })).toBeNull();
  expect(await prepareOpportunityVettingAppendInTransaction(transaction, { ...scope, tenantId: opportunityId }, facts)).toBeNull();
  expect(await prepareOpportunityVettingAppendInTransaction(transaction, scope, { ...facts, actorMembershipId })).toBeNull();
  expect(await appendOpportunityVettingInTransaction(transaction, scope, { ...facts, tenantId: opportunityId })).toBeNull();
  expect(await appendOpportunityVettingInTransaction(transaction, scope, { ...facts, opportunityId: tenantId })).toBeNull();
  expect(await appendOpportunityVettingInTransaction(transaction, scope, { ...facts, checkedVersion: 2 })).toBeNull();
  expect(await appendOpportunityVettingInTransaction(transaction, scope, { ...facts, actorMembershipId })).toBeNull();
  expect(select).not.toHaveBeenCalled();
  expect(insert).not.toHaveBeenCalled();
}

async function opportunityAssessmentAuthorityProbe(): Promise<void> {
  const { PostgresAuthorizedOpportunityAssessmentExecutor } = await import("@/server/authorization/postgres-authorized-opportunity-assessment");
  const { DrizzleAuditEventRepository } = await import("@/server/repositories/audit-event-repository");
  const { StaticAuditIntegrityKeyProvider } = await import("@/domain/audit/audit-integrity-key-provider");
  const tenantId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", foreign = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const transaction = vi.fn(), select = vi.fn(), insert = vi.fn(), read = vi.fn();
  const repository = new DrizzleAuditEventRepository({database:{select} as never,keyProvider:new StaticAuditIntegrityKeyProvider(1,new Map())});
  const executor = new PostgresAuthorizedOpportunityAssessmentExecutor({transaction} as never,repository,{read});
  const request = {actor:{tenantId,membershipId:foreign,identitySubjectId:"synthetic"},context:{tenantStatus:"active",membershipStatus:"verified",assuranceLevel:"L2"},
    capability:"opportunity.publish",scope:{tenantId,module:"opportunity",resource:"opportunity"}} as const;
  const target = {opportunityId:foreign,expectedVersion:1,checkedUrl:"https://example.org/apply"};
  const mfa = {identitySubjectId:"synthetic",sessionId:"synthetic-session"};
  const denied = {outcome:"DENIED",code:"PERMISSION_DENIED"};
  expect(await executor.recordAssessment(request,foreign,target,mfa)).toEqual(denied);
  expect(await executor.recordAssessment({...request,scope:{...request.scope,tenantId:foreign}},tenantId,target,mfa)).toEqual(denied);
  expect(await executor.recordAssessment({...request,capability:"opportunity.manage"},tenantId,target,mfa)).toEqual(denied);
  expect(await executor.recordAssessment(request,tenantId,target,{...mfa,identitySubjectId:"foreign"})).toEqual(denied);
  await expect(repository.appendOpportunityAssessmentInTransaction({select,insert} as never,{tenantId:"invalid",actorMembershipId:foreign,opportunityId:foreign,checkedVersion:1,vettingRecordId:foreign})).rejects.toThrow();
  expect(transaction).not.toHaveBeenCalled();
  expect(read).not.toHaveBeenCalled();
  expect(select).not.toHaveBeenCalled();
  expect(insert).not.toHaveBeenCalled();
}

async function opportunityVettingReadCurrentProbe(): Promise<void> {
  const { readCurrentOpportunityVettingInTransaction } = await import("@/server/repositories/opportunity-repository");
  const scope = { tenantId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", opportunityId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", expectedVersion: 1 };
  const lock = vi.fn().mockResolvedValue([]);
  const select = vi.fn().mockReturnValue({ from: () => ({ where: () => ({ for: lock }) }) });
  const transaction = { select } as never;
  expect(await readCurrentOpportunityVettingInTransaction(transaction, { ...scope, tenantId: "invalid" })).toBeNull();
  expect(await readCurrentOpportunityVettingInTransaction(transaction, { ...scope, opportunityId: "invalid" })).toBeNull();
  expect(await readCurrentOpportunityVettingInTransaction(transaction, { ...scope, expectedVersion: 0 })).toBeNull();
  expect(await readCurrentOpportunityVettingInTransaction(transaction, { ...scope, expectedVersion: 2147483648 })).toBeNull();
  expect(select).not.toHaveBeenCalled();
  expect(await readCurrentOpportunityVettingInTransaction(transaction, scope)).toBeNull();
  expect(select).toHaveBeenCalledTimes(1);
  expect(lock).toHaveBeenCalledWith("update");
}

async function opportunityReadCandidateProbe(): Promise<void> {
  const { findOpportunityReadCandidate, listActiveOpportunityReadCandidates, readActiveOpportunityCandidatePage, resolveActiveOpportunityBoundary } = await import("@/server/repositories/opportunity-repository");
  const tenant = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const select = vi.fn();
  const database = { select } as never;
  expect(await findOpportunityReadCandidate(database, "invalid", tenant)).toBeNull();
  expect(await findOpportunityReadCandidate(database, tenant, "invalid")).toBeNull();
  expect(await resolveActiveOpportunityBoundary(database,"invalid",tenant,1)).toBeNull();
  expect(await resolveActiveOpportunityBoundary(database,tenant,"invalid",1)).toBeNull();
  expect(await resolveActiveOpportunityBoundary(database,tenant,tenant,0)).toBeNull();
  expect(await listActiveOpportunityReadCandidates(database, "invalid", 10)).toEqual([]);
  for (const limit of [0, 51, 1.5, NaN]) expect(await listActiveOpportunityReadCandidates(database, tenant, limit)).toEqual([]);
  for (const cursor of [
    { tenantId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", id: tenant, deadline: "2030-01-01T00:00:00.000000Z" },
    { tenantId: tenant, id: tenant, deadline: "2030-02-30T00:00:00.000000Z" },
    { tenantId: tenant, id: "invalid", deadline: "2030-01-01T00:00:00.000000Z" },
  ]) expect(await readActiveOpportunityCandidatePage(database, tenant, 1, cursor)).toEqual({ records: [], next: null });
  expect(select).not.toHaveBeenCalled();
  const id="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",deadline="2030-01-01T00:00:00.000001Z",where=vi.fn();
  const rows=vi.fn(async()=>[{id,deadline}]);const scoped={select:()=>({from:()=>({where:(value:unknown)=>{where(value);return {limit:rows};}})})} as never;
  expect(await resolveActiveOpportunityBoundary(scoped,tenant,id,3)).toEqual({tenantId:tenant,id,deadline});
  const query=new PgDialect().sqlToQuery(where.mock.calls[0]![0] as never);
  expect(query.params).toEqual([tenant,id,3,"published"]);expect(query.sql).toContain("statement_timestamp()");
  expect(rows).toHaveBeenCalledWith(1);
}

async function opportunityAuthorizedReadProbe(): Promise<void> {
  const { readOpportunityDetail, readActiveOpportunityCollection } = await import("@/application/opportunities/read-opportunity");
  const tenantId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const otherTenant = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const findCandidate = vi.fn();
  const findMembershipAudienceFacts = vi.fn();
  const result = await readOpportunityDetail({
    tenantId, opportunityId: tenantId, viewer: { kind: "anonymous", tenantId: otherTenant },
    tenantFacts: { tenantId, tenantStatus: "active", publicSurfacePermitted: true, onLeaveReadEnabled: false, alumniPublicReadEnabled: false },
  }, { findCandidate, findMembershipAudienceFacts });
  expect(result).toEqual({ outcome: "NOT_FOUND" });
  expect(findCandidate).not.toHaveBeenCalled();
  expect(findMembershipAudienceFacts).not.toHaveBeenCalled();
  const readPage = vi.fn();
  expect(await readActiveOpportunityCollection({
    tenantId, viewer: { kind: "anonymous", tenantId: otherTenant },
    tenantFacts: { tenantId, tenantStatus: "active", publicSurfacePermitted: true, onLeaveReadEnabled: false, alumniPublicReadEnabled: false },
  }, { readPage, findMembershipAudienceFacts })).toEqual({ outcome: "NOT_FOUND" });
  expect(readPage).not.toHaveBeenCalled();
}

async function opportunityStudentReadProbe(): Promise<void> {
  const { readStudentOpportunities } = await import("@/server/opportunities/read-student-opportunities");
  const resolveContext = vi.fn().mockResolvedValue({ status: "DENIED" });
  const createReaders = vi.fn();
  expect(await readStudentOpportunities({ expectedTenantSlug: "foreign-campus" }, { resolveContext, createReaders })).toEqual({ status: "DENIED" });
  expect(createReaders).not.toHaveBeenCalled();
}

function opportunityPersistenceProbe(): void {
  expectTenantOwnedTable(opportunities);
  expectTenantCompositeIdentity(opportunities);
  for (const table of [opportunityAudienceCriteria, opportunityVettingRecords]) {
    expectTenantOwnedTable(table);
    expectForeignKey(table, ["tenant_id", "opportunity_id"], ["tenant_id", "id"]);
  }
  for (const target of ["campus_id", "academic_division_id", "programme_id", "residence_id"]) {
    expectForeignKey(opportunityAudienceCriteria, ["tenant_id", target], ["tenant_id", "id"]);
  }
  expectForeignKey(opportunityVettingRecords, ["tenant_id", "actor_membership_id"], ["tenant_id", "id"]);
}

function eventPersistenceProbe(): void {
  expectTenantOwnedTable(events);
  expectTenantCompositeIdentity(events);
  expectForeignKey(events, ["tenant_id", "campus_id"], ["tenant_id", "id"]);
  expectForeignKey(events, ["tenant_id", "organiser_id"], ["tenant_id", "id"]);
  expectTenantOwnedTable(eventLifecycleHistory);
  const historyConfig = getTableConfig(eventLifecycleHistory as never);
  const historyUniqueConstraintNames = historyConfig.uniqueConstraints.map(
    (constraint) => constraint.name,
  );
  expect(historyUniqueConstraintNames).toContain(
    "event_lifecycle_history_tenant_event_sequence_unique",
  );
  expect(historyUniqueConstraintNames).toContain(
    "event_lifecycle_history_tenant_event_version_unique",
  );
  expectForeignKey(eventLifecycleHistory, ["tenant_id", "event_id"], ["tenant_id", "id"]);
}

function eventAudiencePersistenceProbe(): void {
  expectTenantOwnedTable(eventAudienceCriteria);
  expectForeignKey(
    eventAudienceCriteria,
    ["tenant_id", "event_id"],
    ["tenant_id", "id"],
  );
  expectForeignKey(
    eventAudienceCriteria,
    ["tenant_id", "campus_id"],
    ["tenant_id", "id"],
  );
}

function eventModuleStatePersistenceProbe(): void {
  expectTenantOwnedTable(tenantModuleStates);
  expectTenantCompositeIdentity(tenantModuleStates);
  const config = getTableConfig(tenantModuleStates as never);
  expect(config.indexes.map((index) => index.config.name)).toContain(
    "tenant_module_states_tenant_module_unique",
  );
}

function eventRsvpPersistenceProbe(): void {
  for (const table of [eventRsvps, eventRsvpIdempotency]) {
    expectTenantOwnedTable(table);
    expectTenantCompositeIdentity(table);
    expectForeignKey(table, ["tenant_id", "event_id"], ["tenant_id", "id"]);
    expectForeignKey(table, ["tenant_id", "membership_id"], ["tenant_id", "id"]);
  }
}

function xpPersistenceProbe(): void {
  expectTenantOwnedTable(xpLedgerEntries);
  expectTenantOwnedTable(xpSourceClaims);
  expectTenantOwnedTable(xpEventRsvpSourceClaims);
  expectTenantCompositeIdentity(xpLedgerEntries);
  expectTenantCompositeIdentity(xpSourceClaims);
  expectTenantCompositeIdentity(xpEventRsvpSourceClaims);
  expectForeignKey(xpLedgerEntries, ["tenant_id", "membership_id"], ["tenant_id", "id"]);
  expectForeignKey(xpLedgerEntries, ["tenant_id", "actor_membership_id"], ["tenant_id", "id"]);
  expectForeignKey(xpLedgerEntries, ["tenant_id", "membership_id", "source_entry_id"], ["tenant_id", "membership_id", "id"]);
  expectForeignKey(xpSourceClaims, ["tenant_id", "membership_id"], ["tenant_id", "id"]);
  expectForeignKey(xpEventRsvpSourceClaims, ["tenant_id", "source_claim_id"], ["tenant_id", "id"]);
  expectForeignKey(xpEventRsvpSourceClaims, ["tenant_id", "event_id"], ["tenant_id", "id"]);
  expect(getTableConfig(xpLedgerEntries).uniqueConstraints.map((constraint) => constraint.name)).toContain(
    "xp_ledger_entries_reciprocal_unique",
  );
  expect(getTableConfig(xpLedgerEntries).uniqueConstraints.map((constraint) => constraint.name)).toContain(
    "xp_ledger_entries_tenant_adjustment_intent_unique",
  );
  expect(getTableConfig(xpSourceClaims).uniqueConstraints.map((constraint) => constraint.name)).toContain(
    "xp_source_claims_conceptual_source_unique",
  );
}

async function sponsorshipAuditAppendScopeProbe(): Promise<void> {
  const { DrizzleAuditEventRepository } = await import("@/server/repositories/audit-event-repository");
  const { StaticAuditIntegrityKeyProvider } = await import("@/domain/audit/audit-integrity-key-provider");
  const scoped={tenantId:tenantAId,actorMembershipId:membershipAId,resourceId:"00000000-0000-4000-8000-0000000000a9",
    resourceType:"sponsor",resourceVersion:1,eventType:"sponsor.created",occurredAt:"2026-12-25T12:00:00.000Z",
    eventFacts:{action:"created",version:1}} as const;
  const select=vi.fn(()=>({from:()=>({where:()=>({limit:async()=>[{id:membershipAId,tenantId:tenantBId,lifecycle:"verified"}]})})}));
  const insert=vi.fn(),repo=new DrizzleAuditEventRepository({database:{select} as never,keyProvider:new StaticAuditIntegrityKeyProvider(1,new Map())});
  await expect(repo.appendSponsorshipMutationInTransaction({select,insert} as never,{...scoped,tenantId:"invalid"})).rejects.toThrow();
  await expect(repo.appendSponsorshipMutationInTransaction({select,insert} as never,{...scoped,resourceType:"placement"})).rejects.toThrow();
  expect(select).not.toHaveBeenCalled();
  await expect(repo.appendSponsorshipMutationInTransaction({select,insert} as never,scoped)).rejects.toThrow("actor mismatch");
  expect(select).toHaveBeenCalledTimes(1);
  expect(insert).not.toHaveBeenCalled();
}

async function sponsorshipRepositoryScopeProbe(): Promise<void> {
  const transaction=vi.fn(async()=>{throw Error("unexpected transaction")});
  const database={transaction} as unknown as Pick<CampusHubDatabase,"transaction">;
  const ports:SyntheticSponsorshipPorts={readAuthority:vi.fn(),readSavePolicy:vi.fn(),appendAudit:vi.fn()};
  const context:TrustedRequestContext={tenantId:tenantAId,membershipId:membershipAId,identitySubjectId:"synthetic-scoped-actor",
    tenantStatus:"active",membershipStatus:"verified",assuranceLevel:"L2"};
  const sponsorId="00000000-0000-4000-8000-0000000000a9";
  const draft={title:"Synthetic",creativeRef:sponsorId,ctaLabel:"See offer",destinationUrl:"https://example.invalid",
    audience:{kind:"university"},startsAt:"2026-12-25T09:00:00.000Z",endsAt:"2026-12-26T09:00:00.000Z"};
  const invalidScope={...context,identitySubjectId:""};
  for(const invoke of [
    ()=>createSponsor(database,invalidScope,{name:"Synthetic",category:"cinema"},ports),
    ()=>changeSponsor(database,invalidScope,{sponsorId,expectedVersion:1,name:"Synthetic",category:"cinema"},ports),
    ()=>createSponsorPlacementDraft(database,invalidScope,{sponsorId,...draft},ports),
    ()=>changeSponsorPlacementDraft(database,invalidScope,{placementId:sponsorId,expectedVersion:1,...draft},ports),
    ()=>approveSponsorPlacementDraft(database,invalidScope,{placementId:sponsorId,expectedVersion:1,affirmed:true,confirmedPolicyVersion:"synthetic"},{...ports,readApprovePolicy:vi.fn()}),
    ()=>suspendSponsorPlacement(database,invalidScope,{placementId:sponsorId,expectedVersion:2},ports),
  ])expect(await invoke()).toEqual({kind:"DENIED"});
  await expect(createSponsor(database,context,{name:"Synthetic",category:"cinema",tenantId:tenantBId},ports)).resolves.toEqual({kind:"INVALID_INPUT"});
  await expect(createSponsorPlacementDraft(database,context,{sponsorId,...draft,tenantId:tenantBId},ports)).resolves.toEqual({kind:"INVALID_INPUT"});
  await expect(changeSponsorPlacementDraft(database,context,{placementId:sponsorId,expectedVersion:1,...draft,identitySubjectId:"forged"},ports)).resolves.toEqual({kind:"INVALID_INPUT"});
  await expect(approveSponsorPlacementDraft(database,context,{placementId:sponsorId,expectedVersion:1,affirmed:true,confirmedPolicyVersion:"synthetic",tenantId:tenantBId},{...ports,readApprovePolicy:vi.fn()})).resolves.toEqual({kind:"INVALID_INPUT"});
  await expect(suspendSponsorPlacement(database,context,{placementId:sponsorId,expectedVersion:2,identitySubjectId:"forged"},ports)).resolves.toEqual({kind:"INVALID_INPUT"});
  expect(transaction).not.toHaveBeenCalled();
  expect(ports.readAuthority).not.toHaveBeenCalled();expect(ports.readSavePolicy).not.toHaveBeenCalled();expect(ports.appendAudit).not.toHaveBeenCalled();
}
function sponsorshipPersistenceProbe(): void {
  // This is structural A2 evidence, not a raw-SQL Tenant access guarantee,
  // current Sponsor/asset policy, actual role, or publisher authorization.
  const belongs = (table: unknown, local: string[], foreign: string[], referenced: string) => {
    expect(getTableConfig(table as never).foreignKeys.some(fk => {
      const ref = fk.reference();
      return getTableConfig(ref.foreignTable).name === referenced &&
        ref.columns.map(column => column.name).join(",") === local.join(",") &&
        ref.foreignColumns.map(column => column.name).join(",") === foreign.join(",") &&
        fk.onDelete === "restrict" && fk.onUpdate === "restrict";
    })).toBe(true);
  };
  for (const model of [sponsors,sponsorPlacements]) {
    const config=getTableConfig(model);
    expect(config.columns.find(column=>column.name==="tenant_id")?.notNull).toBe(true);
    expect(config.uniqueConstraints.some(constraint=>
      constraint.columns.map(column=>column.name).join(",")==="tenant_id,id")).toBe(true);
    belongs(model,["tenant_id"],["id"],"tenants");
    expect(config.columns.map(column=>column.name).some(name=>
      /^(global_user_id|user_id|auth_user_id|identity_subject_id|membership_id|contact|notes|views|clicks)$/.test(name))).toBe(false);
  }
  belongs(sponsorPlacements,["tenant_id","sponsor_id"],["tenant_id","id"],"sponsors");
  belongs(sponsorPlacements,["tenant_id","campus_id"],["tenant_id","id"],"campuses");
  for (const actor of ["creator_membership_id","approved_by_membership_id","suspended_by_membership_id"]) {
    belongs(sponsorPlacements,["tenant_id",actor],["tenant_id","id"],"memberships");
  }
  const placement=getTableConfig(sponsorPlacements);
  expect(placement.columns.find(column=>column.name==="campus_id")?.notNull).toBe(false);
  expect(placement.columns.find(column=>column.name==="creative_ref")?.notNull).toBe(true);
  expect(placement.foreignKeys.some(fk=>fk.reference().columns.some(column=>column.name==="creative_ref"))).toBe(false);
  expect(placement.checks.map(check=>check.name)).toEqual(expect.arrayContaining([
    "sponsor_placements_scope_shape","sponsor_placements_approval_shape","sponsor_placements_suspension_shape",
  ]));
  const ddl=readFileSync(new URL("../drizzle/0029_sponsorship_persistence_review_candidate.sql",import.meta.url),"utf8").replace(/\r\n/g,"\n");
  const reviewed=readFileSync(new URL("../docs/architecture/sponsorship-persistence-v14/sponsorship.review.sql",import.meta.url),"utf8").replace(/\r\n/g,"\n");
  expect(ddl.replace(/^--> statement-breakpoint\n/gm,"")).toBe(reviewed);
  // Drizzle cannot model the reviewed SQL-only transition/removal guards.
  for (const checkText of [
    "BEFORE INSERT OR UPDATE ON public.sponsors",
    "BEFORE INSERT OR UPDATE ON public.sponsor_placements",
    "NEW.approval_policy_checked_at<OLD.updated_at",
    "NEW.updated_at IS DISTINCT FROM NEW.approved_at",
    "NEW.updated_at IS DISTINCT FROM NEW.suspended_at",
    "BEFORE DELETE ON public.sponsors",
    "BEFORE DELETE ON public.sponsor_placements",
    "BEFORE TRUNCATE ON public.sponsors",
    "BEFORE TRUNCATE ON public.sponsor_placements",
  ]) expect(ddl).toContain(checkText);
}
function quizPersistenceProbe(): void {
  const models = [
    [quizEditions, ["tenant_id", "id"]],
    [quizSnapshots, ["tenant_id", "edition_id", "id"]],
    [quizSnapshotItems, ["tenant_id", "edition_id", "snapshot_id", "slot"]],
    [quizAttempts, ["tenant_id", "membership_id", "id"]],
    [quizAttemptGenerations, ["tenant_id", "membership_id", "source_id", "generation"]],
    [quizCompletionSources, ["tenant_id", "membership_id", "source_id"]],
    [quizRetryReceipts, ["tenant_id", "membership_id", "source_id", "generation"]],
  ] as const;
  for (const [table, primary] of models) {
    const config = getTableConfig(table as never);
    expect(config.columns.some(column => column.name === "tenant_id" && column.notNull)).toBe(true);
    expect(config.primaryKeys).toHaveLength(1);
    expect(config.primaryKeys[0]?.columns.map(column => column.name)).toEqual(primary);
    const columns = config.columns.map(column => column.name);
    expect(columns).not.toContain("identity_subject_id");
    expect(columns).not.toContain("user_id");
    expect(columns).not.toContain("selected_option");
    expect(columns).not.toContain("answers");
    if (table !== quizRetryReceipts) {
      expect(columns).not.toContain("receipt_key");
      expect(columns).not.toContain("receipt_key_id");
      expect(columns).not.toContain("intent_mac");
    }
  }
  const scopedFk = (table: unknown, local: readonly string[], foreign: readonly string[]) => {
    const config = getTableConfig(table as never);
    expect(config.foreignKeys.some(fk => {
      const reference = fk.reference();
      return reference.columns.map(column => column.name).join(",") === local.join(",") &&
        reference.foreignColumns.map(column => column.name).join(",") === foreign.join(",") &&
        fk.onDelete === "no action" && fk.onUpdate === "no action";
    })).toBe(true);
  };
  scopedFk(quizEditions, ["tenant_id"], ["id"]);
  scopedFk(quizSnapshots, ["tenant_id", "edition_id"], ["tenant_id", "id"]);
  scopedFk(quizSnapshotItems, ["tenant_id", "edition_id", "snapshot_id"], ["tenant_id", "edition_id", "id"]);
  scopedFk(quizAttempts, ["tenant_id", "membership_id"], ["tenant_id", "id"]);
  scopedFk(quizAttempts, ["tenant_id", "edition_id", "edition_day"], ["tenant_id", "id", "local_day"]);
  scopedFk(quizAttemptGenerations, ["tenant_id", "membership_id", "source_id", "edition_id"], ["tenant_id", "membership_id", "id", "edition_id"]);
  scopedFk(quizAttemptGenerations, ["tenant_id", "edition_id", "snapshot_id", "snapshot_revision"], ["tenant_id", "edition_id", "id", "revision"]);
  scopedFk(quizRetryReceipts, ["tenant_id", "membership_id", "source_id", "generation", "completed_version", "accepted_at"], ["tenant_id", "membership_id", "source_id", "generation", "completed_version", "accepted_at"]);
  const uniqueColumns = (table: unknown, columns: readonly string[]) => {
    expect(getTableConfig(table as never).uniqueConstraints.some(constraint =>
      constraint.columns.map(column => column.name).join(",") === columns.join(","))).toBe(true);
  };
  uniqueColumns(quizEditions, ["tenant_id", "local_day"]);
  uniqueColumns(quizSnapshots, ["tenant_id", "edition_id", "revision"]);
  uniqueColumns(quizAttempts, ["tenant_id", "membership_id", "edition_day"]);
  uniqueColumns(quizAttemptGenerations, ["tenant_id", "membership_id", "source_id", "generation", "completed_version", "accepted_at"]);
  uniqueColumns(quizCompletionSources, ["tenant_id", "claim_id"]);
  uniqueColumns(quizCompletionSources, ["tenant_id", "ledger_id"]);
  const receipt = getTableConfig(quizRetryReceipts);
  expect(receipt.columns.map(column => column.name)).toEqual([
    "tenant_id", "membership_id", "source_id", "generation", "completed_version",
    "accepted_at", "expires_at", "receipt_key", "receipt_key_id", "intent_mac",
  ]);
  expect(getTableConfig(quizCompletionSources).columns.find(column => column.name === "source_kind")?.hasDefault).toBe(false);

  // The installed Drizzle metadata cannot express these deferred circular/
  // reciprocal links. Require their exact custom SQL, and the separately
  // recorded actual PostgreSQL catalog/negative proof for runtime review.
  const ddl = readFileSync(new URL("../drizzle/0028_quiz_persistence_review_candidate.sql", import.meta.url), "utf8")
    .replace(/\s+/g, "");
  for (const deferred of [
    "FOREIGN KEY(tenant_id,id,current_snapshot_id,current_snapshot_revision) REFERENCES public.quiz_snapshots(tenant_id,edition_id,id,revision) DEFERRABLE INITIALLY DEFERRED",
    "FOREIGN KEY(tenant_id,membership_id,id,edition_id,current_generation) REFERENCES public.quiz_attempt_generations(tenant_id,membership_id,source_id,edition_id,generation) DEFERRABLE INITIALLY DEFERRED",
    "FOREIGN KEY(tenant_id,membership_id,source_id,generation,completed_version) REFERENCES public.quiz_attempt_generations(tenant_id,membership_id,source_id,generation,completed_version) DEFERRABLE INITIALLY DEFERRED",
    "FOREIGN KEY(tenant_id,claim_id,membership_id,ledger_id,entry_type,rule_id,rule_version,source_kind,source_id,source_occurrence) REFERENCES public.xp_source_claims(tenant_id,id,membership_id,canonical_ledger_entry_id,expected_entry_type,rule_id,rule_version,source_kind,source_reference_id,source_occurrence) DEFERRABLE INITIALLY DEFERRED",
  ]) expect(ddl).toContain(deferred.replace(/\s+/g, ""));
  for (const table of models.map(([model]) => getTableConfig(model as never).name)) {
    expect(ddl).toContain((`BEFORE TRUNCATE ON public.${table} FOR EACH STATEMENT`).replace(/\s+/g, ""));
  }
  expect(getTableConfig(xpSourceClaims).checks.map(check => check.name)).toContain("quiz_claim_kind_shape");
  expect(getTableConfig(xpLedgerEntries).checks.map(check => check.name)).toContain("quiz_ledger_kind_shape");
}

async function playLocalScopeProbe(): Promise<void> {
  const {readPlayWorkspace,startPlayQuiz,finalizePlayQuiz}=await import("@/server/play/play-workspace");
  const {readPlaySessionGuard}=await import("@/server/play/play-session-guard");
  const {readPlayFixtureEvidence}=await import("@/server/play/play-fixture-evidence");
  const header=new Headers();
  const binding={slug:"tenant-a",identitySubjectId:"test-subject",membershipId:membershipAId};
  expect(await readPlayWorkspace(header,"invalid tenant")).toBeNull();
  expect(await startPlayQuiz(header,"tenant-b",binding,"today")).toEqual({outcome:{kind:"DENIED"},summary:null});
  expect(await startPlayQuiz(header,"tenant-a",binding,"invalid")).toEqual({outcome:{kind:"DENIED"},summary:null});
  expect(await finalizePlayQuiz(header,"tenant-b",binding,"00000000-0000-4000-8000-0000000000a9",{})).toEqual({outcome:{kind:"DENIED"},summary:null});
  expect(await finalizePlayQuiz(header,"tenant-a",binding,"not-uuid",{})).toEqual({outcome:{kind:"DENIED"},summary:null});
  expect(await readPlaySessionGuard(header)).toBeNull();
  expect(readPlayFixtureEvidence()).toBeNull();
}

async function quizRepositoryOwnScopeProbe(): Promise<void> {
  const context: TrustedRequestContext = {
    tenantId: tenantAId, membershipId: membershipAId, identitySubjectId: "signed-subject-a",
    tenantStatus: "active", membershipStatus: "verified", assuranceLevel: "L1",
  };
  const editionId = "00000000-0000-4000-8000-0000000000a9";
  const calls: Array<{table:unknown;where:unknown}> = [];
  const dialect = new PgDialect();
  const evidence = {confirmSnapshot:vi.fn(),snapshotKey:vi.fn(),receiptKey:vi.fn()};
  const tx = {
    select: vi.fn(() => {
      const entry: {table:unknown;where:unknown} = {table:null,where:null};
      const chain = {
        from: (table:unknown) => {entry.table=table;calls.push(entry);return chain;},
        where: (predicate:unknown) => {entry.where=predicate;return chain;},
        limit: () => chain,
        for: async () => entry.table===tenants? [{id:tenantAId,status:"active",timezone:"Africa/Kampala"}]
          :entry.table===tenantModuleStates? [{tenantId:tenantAId,module:"quiz",enabled:true,version:1}]
          :[], // current exact subject/Membership did not match
      };
      return chain;
    }),
  };
  const database={transaction:async (operation:(value:unknown)=>Promise<unknown>)=>operation(tx)} as unknown as CampusHubDatabase;
  for (const run of [
    ()=>startOrResumeOwnQuiz(database,context,editionId,evidence),
    ()=>finalizeOwnQuiz(database,context,editionId,{},evidence),
    ()=>readOwnQuizResultProjection(database,context,editionId),
  ]) {
    calls.length=0;
    await expect(run()).resolves.toEqual({kind:"DENIED"});
    expect(calls.map(call=>call.table)).toEqual([tenants,tenantModuleStates,memberships]);
    const membership=dialect.sqlToQuery(calls[2]!.where as never);
    expect(membership.params).toEqual([tenantAId,membershipAId,context.identitySubjectId]);
    expect(membership.sql).toContain("identity_subject_id");
  }
  expect(evidence.confirmSnapshot).not.toHaveBeenCalled();
  expect(evidence.snapshotKey).not.toHaveBeenCalled();
  expect(evidence.receiptKey).not.toHaveBeenCalled();
  calls.length=0;
  await expect(startOrResumeOwnQuiz(database,{...context,identitySubjectId:""},editionId,evidence)).resolves.toEqual({kind:"DENIED"});
  expect(calls).toHaveLength(0);
}

async function ownXpSummaryScopeProbe(): Promise<void> {
  const context: TrustedRequestContext = {
    tenantId: tenantAId, membershipId: membershipAId, identitySubjectId: "signed-subject-a",
    tenantStatus: "active", membershipStatus: "verified", assuranceLevel: "L1",
  };
  const calls: Array<{table:unknown;where:unknown}> = [], statements: unknown[]=[];
  const dialect = new PgDialect();
  let own=false;
  const tx={
    select:vi.fn(()=>{
      const entry:{table:unknown;where:unknown}={table:null,where:null};
      const chain={
        from:(table:unknown)=>{entry.table=table;calls.push(entry);return chain;},
        where:(predicate:unknown)=>{entry.where=predicate;return chain;},
        limit:()=>chain,
        for:async()=>entry.table===tenants?[{id:tenantAId,status:"active",timezone:"Africa/Kampala"}]:
          entry.table===memberships&&own?[{id:membershipAId,tenantId:tenantAId,identitySubjectId:context.identitySubjectId,
            lifecycle:"verified",assuranceLevel:"L1"}]:[],
      };
      return chain;
    }),
    execute:async(statement:unknown)=>{
      statements.push(statement);
      return {rows:[{tenantDay:"2026-12-25",totalXp:"0",awardedToday:"0",invalidCount:"0",cappedAwardToday:false,eventXp:"0",quizXp:"0",recent:[]}]};
    },
  };
  const database={transaction:async(operation:(value:unknown)=>Promise<unknown>)=>operation(tx)} as unknown as CampusHubDatabase;
  await expect(readOwnXpSummary(database,context)).resolves.toEqual({kind:"DENIED"});
  expect(calls.map(c=>c.table)).toEqual([tenants,memberships]);
  expect(dialect.sqlToQuery(calls[1]!.where as never).params).toEqual([tenantAId,membershipAId,context.identitySubjectId]);
  expect(statements).toHaveLength(0);
  calls.length=0;own=true;
  await expect(readOwnXpSummary(database,context)).resolves.toMatchObject({kind:"OWN_XP_SUMMARY",summary:{totalXp:0,awardedToday:0,recent:[],achievements:{eventXp:false,quizXp:false}}});
  expect(calls.map(c=>c.table)).toEqual([tenants,memberships]);
  expect(statements).toHaveLength(1);
  const query=dialect.sqlToQuery(statements[0] as never);
  expect(query.params.slice(0,3)).toEqual(["Africa/Kampala",tenantAId,membershipAId]);
  expect(query.params).not.toContain(context.identitySubjectId);
  expect(query.sql).toContain("tenant_id=");
  expect(query.sql).toContain("membership_id=");
  expect(query.sql).toContain("clock_timestamp()");
  expect(query.sql).toContain('as "eventXp"');expect(query.sql).toContain('as "quizXp"');
  expect(query.sql).not.toMatch(/request_idempotency_key_digest|source_reference_id|actor_membership_id|reason_text|source_claim_id|quiz_retry_receipts/);
  calls.length=0;statements.length=0;
  await expect(readOwnXpSummary(database,{...context,identitySubjectId:""})).resolves.toEqual({kind:"DENIED"});
  expect(calls).toHaveLength(0);expect(statements).toHaveLength(0);
}


async function ownReadOnlyXpSummaryScopeProbe():Promise<void>{
 const context:TrustedRequestContext={tenantId:tenantAId,membershipId:membershipAId,identitySubjectId:"signed-subject-a",tenantStatus:"active",membershipStatus:"verified",assuranceLevel:"L1"};
 const dialect=new PgDialect(),statements:unknown[]=[];
 let rows:Record<string,unknown>[]=[];
 const database={execute:async(statement:unknown)=>{statements.push(statement);return {rows}}} as unknown as CampusHubDatabase;
 await expect(readOwnXpSummaryReadOnly(database,{...context,membershipStatus:"on_leave"})).resolves.toEqual({kind:"DENIED"});
 await expect(readOwnXpSummaryReadOnly(database,{...context,identitySubjectId:""})).resolves.toEqual({kind:"DENIED"});
 expect(statements).toHaveLength(0);
 await expect(readOwnXpSummaryReadOnly(database,context)).resolves.toEqual({kind:"DENIED"});
 expect(statements).toHaveLength(1);const compiled=dialect.sqlToQuery(statements[0] as never);
 expect(compiled.params).toContain(tenantAId);expect(compiled.params).toContain(membershipAId);expect(compiled.params).toContain(context.identitySubjectId);
 expect(compiled.sql).toContain("current_member as materialized");expect(compiled.sql).toContain("xp_ledger_entries");expect(compiled.sql).toContain("clock_timestamp()");expect(compiled.sql).not.toMatch(/for share|for update|insert into|update xp|delete from/i);
 expect(compiled.sql).not.toMatch(/request_idempotency_key_digest|source_reference_id|actor_membership_id|reason_text|source_claim_id|quiz_retry_receipts/);
 rows=[{tenantDay:"2026-12-25",totalXp:"0",awardedToday:"0",invalidCount:"0",cappedAwardToday:false,eventXp:"0",quizXp:"0",recent:[]}];
 await expect(readOwnXpSummaryReadOnly(database,context)).resolves.toMatchObject({kind:"OWN_XP_SUMMARY",summary:{totalXp:0,achievements:{eventXp:false,quizXp:false}}});
 rows=[{...rows[0],totalXp:"5",eventXp:"5",awardedToday:"5"}];
 await expect(readOwnXpSummaryReadOnly(database,context)).resolves.toMatchObject({kind:"OWN_XP_SUMMARY",summary:{totalXp:5,achievements:{eventXp:true,quizXp:false}}});
 rows=[{...rows[0],invalidCount:"1"}];await expect(readOwnXpSummaryReadOnly(database,context)).resolves.toEqual({kind:"UNAVAILABLE"});
 rows=[];await expect(readOwnXpSummaryReadOnly(database,{...context,tenantId:tenantBId,membershipId:membershipBId})).resolves.toEqual({kind:"DENIED"});
 const last=dialect.sqlToQuery(statements.at(-1) as never);expect(last.params).toContain(tenantBId);expect(last.params).toContain(membershipBId);expect(last.params).not.toContain(tenantAId);
}
async function quizCommonCapLockProbe(): Promise<void> {
  const statements:unknown[]=[];
  const transaction={execute:async (statement:unknown)=>{statements.push(statement);return {rows:[]};}} as unknown as Parameters<typeof lockTenantMembershipXpDayInTransaction>[0];
  const dialect=new PgDialect(),day="2026-12-25";
  await lockTenantMembershipXpDayInTransaction(transaction,tenantAId,membershipAId,day);
  await lockTenantMembershipXpDayInTransaction(transaction,tenantBId,membershipBId,day);
  const [a,b]=statements.map(statement=>dialect.sqlToQuery(statement as never));
  expect(a!.sql).toContain("pg_advisory_xact_lock(hashtextextended(");
  expect(a!.params).toEqual([tenantAId+":"+membershipAId+":"+day]);
  expect(b!.params).toEqual([tenantBId+":"+membershipBId+":"+day]);
  expect(a!.params).not.toEqual(b!.params);
}

async function eventRsvpServiceProbe(): Promise<void> {
  let called = false;
  const service = new EventRsvpService({
    rsvps: {
      changeParticipation: async () => {
        called = true;
        return { ok: true as const, value: { outcome: "CHANGED" as const, state: "going" as const, participationVersion: 1, changed: true } };
      },
      findOwnParticipation: async () => ({ ok: true as const, state: null, participationVersion: 0 }),
      getAggregateCounts: async () => ({ ok: true as const, goingCount: 0, interestedCount: 0 }),
    },
  });
  await expect(service.changeParticipation({
    trustedContext: {
      identitySubjectId: "rsvp-probe",
      tenantId: tenantAId,
      membershipId: membershipAId,
      tenantStatus: "active",
      membershipStatus: "verified",
      assuranceLevel: "L2",
    },
    participation: { eventId: "not-a-uuid", requestedState: "going", expectedParticipationVersion: 0, idempotencyKey: "probe" },
  })).resolves.toEqual({ ok: false, error: "INVALID_INPUT" });
  expect(called).toBe(false);
}

async function studentEventRsvpActionProbe(): Promise<void> {
  vi.resetModules();
  let persistenceCalled = false;
  vi.doMock("@/server/context/student-home-context", () => ({
    resolveStudentHomeContext: async () => ({ status: "DENIED" }),
  }));
  vi.doMock("@/server/events/create-event-rsvp-services", () => ({
    createEventRsvpServices: () => ({
      participation: {
        changeParticipation: async () => {
          persistenceCalled = true;
          return { ok: true, value: {} };
        },
      },
    }),
  }));
  vi.doMock("next/cache", () => ({ revalidatePath: vi.fn() }));
  vi.doMock("next/navigation", () => ({ redirect: vi.fn() }));

  try {
    const { changeStudentEventParticipationAction } = await import(
      "@/server/events/student-rsvp-action"
    );
    const formData = new FormData();
    formData.set("eventId", "00000000-0000-4000-8000-000000000011");
    formData.set("requestedState", "going");
    formData.set("expectedParticipationVersion", "0");
    formData.set("idempotencyKey", "00000000-0000-4000-8000-000000000012");

    await expect(
      changeStudentEventParticipationAction({ status: "idle" }, formData),
    ).resolves.toMatchObject({ status: "refresh" });
    expect(persistenceCalled).toBe(false);
  } finally {
    vi.doUnmock("@/server/context/student-home-context");
    vi.doUnmock("@/server/events/create-event-rsvp-services");
    vi.doUnmock("next/cache");
    vi.doUnmock("next/navigation");
    vi.resetModules();
  }
}

function eventRsvpLifecycleProbe(): void {
  const base = {
    tenantStatus: "active",
    moduleEnabled: true,
    moduleVersion: 1,
    event: {
      tenantId: tenantAId,
      lifecycle: "postponed" as const,
      startsAt: new Date("2026-02-01T00:00:00.000Z"),
      endsAt: null,
      rsvpEnabled: true,
      audienceMode: "entire_tenant" as const,
      visibility: "MEMBERS" as const,
      cancellationRetentionUntil: null,
    },
    membershipLifecycle: "verified",
    membershipBindingValid: true,
    assuranceLevel: "L2",
    audience: { eventId: "00000000-0000-4000-8000-000000000021", tenantId: tenantAId, mode: "entire_tenant", groups: [] },
    membershipFacts: null,
    now: new Date("2026-01-15T12:00:00.000Z"),
  };
  expect(evaluateEventParticipation(base)).toEqual({ allowed: false, code: "RESOURCE_NOT_ACTIVE" });
  expect(evaluateEventParticipation({ ...base, event: { ...base.event, lifecycle: "cancelled", cancellationRetentionUntil: new Date("2026-02-02T00:00:00.000Z") } })).toEqual({ allowed: false, code: "INVALID_STATE" });
}

async function eventManagementProbe(): Promise<void> {
  let gatewayCalled = false;
  const service = new EventManagementService({
    capabilityAuthorizer: { authorize: async () => ({ allowed: true }) },
    gateway: {
      createEvent: async () => {
        gatewayCalled = true;
        return { ok: false as const, error: "PERSISTENCE_FAILED" as const };
      },
      updateEvent: async () => ({ ok: false as const, error: "PERSISTENCE_FAILED" as const }),
      publishEvent: async () => ({ ok: false as const, error: "PERSISTENCE_FAILED" as const }),
      postponeEvent: async () => ({ ok: false as const, error: "PERSISTENCE_FAILED" as const }),
      republishEvent: async () => ({ ok: false as const, error: "PERSISTENCE_FAILED" as const }),
      cancelEvent: async () => ({ ok: false as const, error: "PERSISTENCE_FAILED" as const }),
    },
  });
  await expect(
    service.createEvent({
      trustedContext: {
        identitySubjectId: "event-probe",
        tenantId: tenantAId,
        membershipId: membershipAId,
        tenantStatus: "active",
        membershipStatus: "verified",
        assuranceLevel: "L2",
      },
      requestedTenantId: tenantBId,
      event: {},
    }, { identitySubjectId: "event-probe", sessionId: "synthetic-provider-session" }),
  ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
  expect(gatewayCalled).toBe(false);
}

async function eventAuthorizationProbe(): Promise<void> {
  const executor = new PostgresAuthorizedEventManagementExecutor({
    database: {} as never,
    authorizer: {} as never,
    auditEvents: {} as never,
  });
  await expect(
    executor.publishEvent(
      {
        actor: { identitySubjectId: "event-probe", tenantId: tenantAId, membershipId: membershipAId },
        context: { tenantStatus: "active", membershipStatus: "verified", assuranceLevel: "L2" },
        capability: "publication.create" as never,
        scope: { tenantId: tenantAId, module: "event", resource: "event" },
        mfaSessionReference: { identitySubjectId: "event-probe", sessionId: "synthetic-provider-session" },
      },
      tenantAId,
      publicationId,
      { expectedVersion: 1 },
    ),
  ).resolves.toEqual({ ok: false, error: "PERMISSION_DENIED" });
  await expect(executor.publishEvent({
    actor: { identitySubjectId: "event-probe", tenantId: tenantAId, membershipId: membershipAId },
    context: { tenantStatus: "active", membershipStatus: "verified", assuranceLevel: "L2" },
    capability: "event.manage",
    scope: { tenantId: tenantAId, module: "event", resource: "event" },
  } as never, tenantAId, publicationId, { expectedVersion: 1 })).resolves.toEqual({ ok: false, error: "PERMISSION_DENIED" });
}

function organiserPersistenceProbe(): void {
  expectTenantOwnedTable(organisers);
  expectTenantCompositeIdentity(organisers);
}

async function organiserReadIsolationProbe(): Promise<void> {
  const observedTenantIds: string[] = [];
  const service = new OrganiserManagementService({
    capabilityAuthorizer: {
      authorize: async (request) => ({
        allowed: request.scope.tenantId === tenantAId,
      }),
    },
    gateway: {
      createOrganiser: async () => ({ ok: false as const, error: "PERSISTENCE_FAILED" as const }),
      updateOrganiser: async () => ({ ok: false as const, error: "PERSISTENCE_FAILED" as const }),
    },
    organisers: {
      listOrganisersForTenant: async (tenantId) => {
        observedTenantIds.push(tenantId);
        return [];
      },
    },
  });
  const trustedContext = {
    identitySubjectId: "organiser-read-probe",
    tenantId: tenantAId,
    membershipId: membershipAId,
    tenantStatus: "active" as const,
    membershipStatus: "verified" as const,
    assuranceLevel: "L2" as const,
  };
  await expect(
    service.listOrganisers({ trustedContext, requestedTenantId: tenantBId, limit: 1 }),
  ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
  await expect(
    service.listOrganisers({ trustedContext, requestedTenantId: tenantAId, limit: 1 }),
  ).resolves.toEqual({ outcome: "LISTED", organisers: [] });
  expect(observedTenantIds).toEqual([tenantAId]);
}

async function organiserManagementProbe(): Promise<void> {
  let gatewayCalled = false;
  const service = new OrganiserManagementService({
    capabilityAuthorizer: { authorize: async () => ({ allowed: true }) },
    gateway: {
      createOrganiser: async () => {
        gatewayCalled = true;
        return { ok: false as const, error: "PERSISTENCE_FAILED" as const };
      },
      updateOrganiser: async () => ({ ok: false as const, error: "PERSISTENCE_FAILED" as const }),
    },
    organisers: { listOrganisersForTenant: async () => [] },
  });
  await expect(
    service.createOrganiser({
      trustedContext: {
        identitySubjectId: "organiser-probe",
        tenantId: tenantAId,
        membershipId: membershipAId,
        tenantStatus: "active",
        membershipStatus: "verified",
        assuranceLevel: "L2",
      },
      requestedTenantId: tenantBId,
      organiser: { name: "wrong tenant" },
    }),
  ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
  expect(gatewayCalled).toBe(false);
}

async function organiserAuthorizationProbe(): Promise<void> {
  const executor = new PostgresAuthorizedOrganiserManagementExecutor({
    database: {} as never,
    auditEvents: {} as never,
  });
  await expect(
    executor.updateOrganiser(
      {
        actor: { identitySubjectId: "organiser-probe", tenantId: tenantAId, membershipId: membershipAId },
        context: { tenantStatus: "active", membershipStatus: "verified", assuranceLevel: "L2" },
        capability: "publication.create" as never,
        scope: { tenantId: tenantAId, module: "tenant", resource: "organiser" },
      },
      tenantAId,
      publicationId,
      { expectedVersion: 1, name: "invalid capability" },
    ),
  ).resolves.toEqual({ ok: false, error: "PERMISSION_DENIED" });
}

export type TenantIsolationProbe = () => void | Promise<void>;

export const tenantIsolationProbeRegistry: Readonly<
  Record<string, TenantIsolationProbe>
> = {
  "tenant.root.contract": () => {
    expect(getTableConfig(tenants).name).toBe("tenants");
  },
  "membership.persistence": membershipPersistenceProbe,
  "membership.context": membershipContextProbe,
  "auth.student-context": authStudentContextProbe,
  "auth.own-university-choices": ownUniversityChoicesProbe,
  "auth.local-invitation": async () => {
    const local = await import("@/server/auth/local-university-join");
    expect(local.localUniversityJoinFixture({ NODE_ENV: "production", CAMPUSHUB_LOCAL_L1_JOIN: "1" })).toBeNull();
    const { POST } = await import("@/app/api/local/university-join/route");
    const request = (body: unknown) => new Request("http://127.0.0.1:41111/api/local/university-join", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const response = await POST(request({ action: "confirm", proof: "e".repeat(48) }));
    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(await local.readLocalUniversityJoinInput(request({
      action: "confirm", proof: "e".repeat(48), tenant: "foreign-university",
    }))).toBeNull();
    expect(await local.readLocalUniversityJoinInput(request({
      action: "preview", code: "CAMPUS-" + "A".repeat(24), assurance: "L3",
    }))).toBeNull();
  },
  "opportunity.local-save": async () => {
    const { localSaveFixture } = await import("@/server/opportunities/local-save-fixture");
    expect(localSaveFixture({ NODE_ENV: "production", CAMPUSHUB_LOCAL_SAVE: "1" })).toBeNull();
    expect(localSaveFixture({ NODE_ENV: "development", CAMPUSHUB_LOCAL_SAVE: "1" })).toBeNull();
    const { makeLocalSaveProof, verifyLocalSaveProof } = await import("@/domain/opportunities/local-save-intent");
    const key = "a".repeat(64);
    const intent = {subject:"subject",session:"session",tenantId:"tenant",membershipId:"member",opportunityId:"resource",resourceVersion:1,revision:0,desiredSaved:true};
    const proof = makeLocalSaveProof(key,intent);
    expect(verifyLocalSaveProof(key,intent,proof)).toBe(true);
    for (const changed of [{subject:"other"}, {tenantId:"foreign"}, {session:"new"}, {membershipId:"rejoined"}, {opportunityId:"foreign"}, {resourceVersion:2}, {revision:1}, {desiredSaved:false}]) {
      expect(verifyLocalSaveProof(key,{...intent,...changed},proof)).toBe(false);
    }
    const { POST } = await import("@/app/api/local/opportunity-save/route");
    const response=await POST(new Request("http://127.0.0.1:41111/api/local/opportunity-save",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"}));
    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
  },
  "opportunity.local-hosted-home-preview": async () => {
    const {readHostedOpportunityHomePreview}=await import("@/server/opportunities/read-student-opportunities");
    const load=vi.fn();
    const request={context:{tenantId:"foreign-campus",membershipId:"foreign-member",identitySubjectId:"fixture-user",tenantStatus:"active",membershipStatus:"verified",assuranceLevel:"L2"},tenantFacts:{tenantId:"other-campus",tenantStatus:"active",publicSurfacePermitted:false,onLeaveReadEnabled:false,alumniPublicReadEnabled:false},tenantDisplayName:"Fictional",tenantTimezone:"Africa/Kampala"} as const;
    expect(await readHostedOpportunityHomePreview(request,load)).toBeNull();
    expect(load).not.toHaveBeenCalled();
  },
  "opportunity.local-hosted-read": async () => {
    const { localHostedOpportunityOrigin } = await import("@/server/opportunities/local-hosted-opportunity-mode");
    expect(localHostedOpportunityOrigin({ NODE_ENV: "production", CAMPUSHUB_HOSTED_TEST_MODE: "remote-proof" })).toBeNull();
    expect(localHostedOpportunityOrigin({ NODE_ENV: "production", CAMPUSHUB_HOSTED_TEST_MODE: "local-learner-proof" })).toBeNull();
    const { POST } = await import("@/app/api/local/opportunity-read/route");
    const response = await POST(new Request("https://127.0.0.1:34699/api/local/opportunity-read", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tenant: "fictional-campus", type: null, keyword: "foundation", afterId: null }),
    }));
    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toContain("no-store");
  },
  "membership.identity-tenant": membershipContextProbe,
  "membership.id-tenant": membershipIdProbe,
  "membership.audience-facts": membershipAudienceFactsProbe,
  "publication.persistence": () => {
    expectTenantOwnedTable(publications);
    expectTenantCompositeIdentity(publications);
  },
  "audit.persistence": auditPersistenceProbe,
  "publication-audience-criteria.persistence":
    publicationAudienceCriteriaPersistenceProbe,
  "campus.persistence": () => {
    expectTenantOwnedTable(campuses);
    expectTenantCompositeIdentity(campuses);
  },
  "academic-division.persistence": () => {
    expectTenantOwnedTable(academicDivisions);
    expectTenantCompositeIdentity(academicDivisions);
    expectForeignKey(
      academicDivisions,
      ["tenant_id", "parent_academic_division_id"],
      ["tenant_id", "id"],
    );
    expectForeignKey(
      academicDivisions,
      ["tenant_id", "merged_into_academic_division_id"],
      ["tenant_id", "id"],
    );
  },
  "programme.persistence": () => {
    expectTenantOwnedTable(programmes);
    expectTenantCompositeIdentity(programmes);
    expectForeignKey(
      programmes,
      ["tenant_id", "academic_division_id"],
      ["tenant_id", "id"],
    );
    expectForeignKey(
      programmes,
      ["tenant_id", "merged_into_programme_id"],
      ["tenant_id", "id"],
    );
  },
  "residence.persistence": () => {
    expectTenantOwnedTable(residences);
    expectTenantCompositeIdentity(residences);
  },
  "tenant-academic-year-config.persistence": () => {
    expectTenantOwnedTable(tenantAcademicYearConfig);
    const config = getTableConfig(tenantAcademicYearConfig);
    expect(
      config.columns.find((column) => column.name === "tenant_id")?.primary,
    ).toBe(true);
    expectForeignKey(tenantAcademicYearConfig, ["tenant_id"], ["id"]);
  },
  "guild-term.persistence": () => {
    expectTenantOwnedTable(guildTerms);
    expectTenantCompositeIdentity(guildTerms);
  },
  "role-grant.persistence": () => {
    expect(getTableConfig(roleGrants).checks.map((constraint) => constraint.name)).toContain("role_grants_sponsorship_scope");
    expectTenantOwnedTable(roleGrants);
    expectTenantCompositeIdentity(roleGrants);
    expectForeignKey(
      roleGrants,
      ["tenant_id", "guild_term_id"],
      ["tenant_id", "id"],
    );
    expectForeignKey(
      roleGrants,
      ["tenant_id", "membership_id"],
      ["tenant_id", "id"],
    );
  },
  "guild-term.active": guildTermActiveProbe,
  "role-grant.capability": roleGrantCapabilityProbe,
  "capability.authorization": capabilityAuthorizationProbe,
  "sports.authorization": sportsAuthorizationProbe,
  "publication.direct": publicationDirectProbe,
  "publication.audience-resolver": publicationAudienceResolverProbe,
  "publication.collection": publicationCollectionProbe,
  "home.collection": homeCollectionProbe,
  "home.detail": homeDetailProbe,
  "publication.create": publicationCreateProbe,
  "publication.edit": publicationEditProbe,
  "publication.retract": publicationRetractionProbe,
  "publication.publish": publicationPublishProbe,
  "sports.management": sportsManagementProbe,
  "fixtures.authorization": sportsAuthorizationProbe,
  "fixtures.management": fixturesManagementProbe,
  "fixtures.student-read": fixturesStudentReadProbe,
  "fixtures.student-page.service": fixturesStudentPageServiceProbe,
  "fixtures.student-page.persistence": fixturesStudentPagePersistenceProbe,
  "results.authorization": resultsAuthorizationProbe,
  "results.prepared-draft": resultPreparedDraftProbe,
  "results.authorized-prepared-draft": resultPreparedDraftAuthorityProbe,
  "results.publisher-drafts": resultPublisherDraftsProbe,
  "results.management": resultsManagementProbe,
  "results.history-page.service": resultsHistoryPageServiceProbe,
  "results.history-page.persistence": resultsHistoryPagePersistenceProbe,
  "results.student-page.service": resultsStudentPageServiceProbe,
  "results.student-page.persistence": resultsStudentPagePersistenceProbe,
  "results.student-read": resultsStudentReadProbe,
  "sports.persistence": () => {
    expectTenantOwnedTable(sports);
    expectTenantCompositeIdentity(sports);
    expectTenantOwnedTable(competitions);
    expectTenantCompositeIdentity(competitions);
    expectForeignKey(
      competitions,
      ["tenant_id", "sport_id"],
      ["tenant_id", "id"],
    );
    expectForeignKey(
      competitions,
      ["tenant_id", "campus_id"],
      ["tenant_id", "id"],
    );
    expectTenantOwnedTable(teams);
    expectTenantCompositeIdentity(teams);
    expectForeignKey(teams, ["tenant_id", "sport_id"], ["tenant_id", "id"]);
  },
  "competition.persistence": () => {
    expectTenantOwnedTable(competitions);
    expectTenantCompositeIdentity(competitions);
    expectForeignKey(
      competitions,
      ["tenant_id", "sport_id"],
      ["tenant_id", "id"],
    );
    expectForeignKey(
      competitions,
      ["tenant_id", "campus_id"],
      ["tenant_id", "id"],
    );
  },
  "team.persistence": () => {
    expectTenantOwnedTable(teams);
    expectTenantCompositeIdentity(teams);
    expectForeignKey(teams, ["tenant_id", "sport_id"], ["tenant_id", "id"]);
  },
  "fixtures.persistence": () => {
    expectTenantOwnedTable(fixtures);
    expectTenantCompositeIdentity(fixtures);
    expectForeignKey(
      fixtures,
      ["tenant_id", "competition_id"],
      ["tenant_id", "id"],
    );
    expectForeignKey(
      fixtures,
      ["tenant_id", "home_team_id"],
      ["tenant_id", "id"],
    );
    expectForeignKey(
      fixtures,
      ["tenant_id", "away_team_id"],
      ["tenant_id", "id"],
    );
    expectForeignKey(
      fixtures,
      ["tenant_id", "campus_id"],
      ["tenant_id", "id"],
    );
  },
  "results.persistence": () => {
    expectTenantOwnedTable(results);
    expectTenantCompositeIdentity(results);
    expectForeignKey(
      results,
      ["tenant_id", "fixture_id"],
      ["tenant_id", "id"],
    );
  },
  "result-revisions.persistence": () => {
    expectTenantOwnedTable(resultRevisions);
    expectTenantCompositeIdentity(resultRevisions);
    expectForeignKey(
      resultRevisions,
      ["tenant_id", "result_id"],
      ["tenant_id", "id"],
    );
    expectForeignKey(
      resultRevisions,
      ["tenant_id", "actor_membership_id"],
      ["tenant_id", "id"],
    );
  },
  "opportunity.publisher-drafts": opportunityPublisherDraftsProbe,
  "events.publisher-drafts": eventPublisherDraftsProbe,
  "opportunity.authorized-draft": opportunityAuthorizedDraftProbe,
  "opportunity.draft-create": opportunityDraftCreateProbe,
  "opportunity.draft-edit": opportunityDraftEditProbe,
  "opportunity.vetting-append": opportunityVettingAppendProbe,
  "opportunity.assessment-authority": opportunityAssessmentAuthorityProbe,
  "opportunity.vetting-read-current": opportunityVettingReadCurrentProbe,
  "opportunity.read-candidate": opportunityReadCandidateProbe,
  "opportunity.authorized-read": opportunityAuthorizedReadProbe,
  "opportunity.student-read": opportunityStudentReadProbe,
  "opportunities.persistence": opportunityPersistenceProbe,
  "events.persistence": eventPersistenceProbe,
  "event-module-state.persistence": eventModuleStatePersistenceProbe,
  "event-rsvp.persistence": eventRsvpPersistenceProbe,
  "event-rsvp-idempotency.persistence": eventRsvpPersistenceProbe,
  "event-rsvp.direct": eventRsvpPersistenceProbe,
  "event-rsvp.service": eventRsvpServiceProbe,
  "event-rsvp.lifecycle": eventRsvpLifecycleProbe,
  "events.student-rsvp-action": studentEventRsvpActionProbe,
  "xp-ledger.persistence": xpPersistenceProbe,
  "xp-source-claims.persistence": xpPersistenceProbe,
  "xp-event-rsvp-source.persistence": xpPersistenceProbe,
  "quiz-editions.persistence": quizPersistenceProbe,
  "quiz-snapshots.persistence": quizPersistenceProbe,
  "quiz-snapshot-items.persistence": quizPersistenceProbe,
  "quiz-attempts.persistence": quizPersistenceProbe,
  "quiz-attempt-generations.persistence": quizPersistenceProbe,
  "quiz-completion-sources.persistence": quizPersistenceProbe,
  "quiz-retry-receipts.persistence": quizPersistenceProbe,
  "sponsors.persistence": sponsorshipPersistenceProbe,
  "sponsor-placements.persistence": sponsorshipPersistenceProbe,
  "sponsorship.local-mount": async () => {
    const { localSponsorFixture } = await import("@/server/sponsorship/local-sponsor-fixture");
    expect(localSponsorFixture({NODE_ENV:"production",CAMPUSHUB_LOCAL_SPONSOR:"1"})).toBeNull();
    expect(localSponsorFixture({NODE_ENV:"development",CAMPUSHUB_LOCAL_SPONSOR:"1"})).toBeNull();
    const { POST } = await import("@/app/api/local/sponsorship/route");
    const r=await POST(new Request("http://127.0.0.1:41111/api/local/sponsorship",{method:"POST",headers:{"Content-Type":"application/json"},body:"{}"}));
    expect(r.status).toBe(404);expect(r.headers.get("Cache-Control")).toContain("no-store");
  },
  "sponsorship.repository-scope": sponsorshipRepositoryScopeProbe,
  "sponsorship.audit-append-scope": sponsorshipAuditAppendScopeProbe,
  "play.local-scope": playLocalScopeProbe,
  "quiz.repository-own-scope": quizRepositoryOwnScopeProbe,
  "xp.own-summary-scope": ownXpSummaryScopeProbe,
  "xp.own-read-only-summary-scope": ownReadOnlyXpSummaryScopeProbe,
  "quiz.cap-lock": quizCommonCapLockProbe,
  "event-audience.persistence": eventAudiencePersistenceProbe,
  "events.student-routes": eventsStudentRoutesProbe,
  "events.direct": eventPersistenceProbe,
  "events.collection": eventPersistenceProbe,
  "events.home": eventPersistenceProbe,
  "events.discover": eventPersistenceProbe,
  "events.management": eventManagementProbe,
  "events.authorization": eventAuthorizationProbe,
  "organisers.persistence": organiserPersistenceProbe,
  "organisers.direct": organiserReadIsolationProbe,
  "organisers.collection": organiserReadIsolationProbe,
  "organisers.management": organiserManagementProbe,
  "organisers.authorization": organiserAuthorizationProbe,
  "publication.audience-definition": publicationAudienceDefinitionProbe,
  "publication.audience-definition-batch":
    publicationAudienceDefinitionBatchProbe,
  "publication.audience-batch-resolver": publicationAudienceBatchResolverProbe,
  "publication.audience-replacement": publicationAudienceReplacementProbe,
  "publication.audience-target-validity": publicationAudienceTargetValidityProbe,
  "publication.audience-count": publicationAudienceCountProbe,
  "publication.audience-atomic": publicationAudienceAtomicProbe,
  "publication.audience-readiness": publicationAudienceReadinessProbe,
  "publication.audience-confirmation": publicationAudienceConfirmationProbe,
};
