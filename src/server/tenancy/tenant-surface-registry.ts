import "server-only";

export const TENANT_SURFACE_CATEGORIES = [
  "model",
  "repository",
  "application_service",
  "route",
  "job",
  "export",
  "search_index",
  "cache",
  "media",
  "notification",
  "analytics",
  "backup",
  "infrastructure",
  "migration",
] as const;

export type TenantSurfaceCategory =
  (typeof TENANT_SURFACE_CATEGORIES)[number];

export const TENANT_SCOPE_CLASSIFICATIONS = [
  "TENANT_ROOT",
  "TENANT_SCOPED",
  "GLOBAL_NON_TENANT",
  "ACCOUNT_SELF_MEMBERSHIP_DISCOVERY",
  "FUTURE_NOT_IMPLEMENTED",
] as const;

export type TenantScopeClassification =
  (typeof TENANT_SCOPE_CLASSIFICATIONS)[number];

type ImplementedTenantScopeClassification = Exclude<
  TenantScopeClassification,
  "FUTURE_NOT_IMPLEMENTED"
>;

/**
 * Legal ownership semantics for an implemented surface. FUTURE_NOT_IMPLEMENTED
 * is a temporal declaration handled separately: it is legal only while its
 * implementation path is absent from the repository.
 */
export const TENANT_SCOPE_MATRIX = {
  model: ["TENANT_ROOT", "TENANT_SCOPED", "GLOBAL_NON_TENANT"],
  repository: ["TENANT_ROOT", "TENANT_SCOPED"],
  application_service: ["TENANT_SCOPED", "GLOBAL_NON_TENANT", "ACCOUNT_SELF_MEMBERSHIP_DISCOVERY"],
  route: ["TENANT_SCOPED", "GLOBAL_NON_TENANT", "ACCOUNT_SELF_MEMBERSHIP_DISCOVERY"],
  job: ["TENANT_SCOPED", "GLOBAL_NON_TENANT"],
  export: ["TENANT_SCOPED", "GLOBAL_NON_TENANT"],
  search_index: ["TENANT_SCOPED", "GLOBAL_NON_TENANT"],
  cache: ["TENANT_SCOPED", "GLOBAL_NON_TENANT"],
  media: ["TENANT_SCOPED", "GLOBAL_NON_TENANT"],
  notification: ["TENANT_SCOPED", "GLOBAL_NON_TENANT"],
  analytics: ["TENANT_SCOPED", "GLOBAL_NON_TENANT"],
  backup: ["GLOBAL_NON_TENANT"],
  infrastructure: ["GLOBAL_NON_TENANT"],
  migration: ["GLOBAL_NON_TENANT"],
} as const satisfies Readonly<
  Record<
    TenantSurfaceCategory,
    readonly ImplementedTenantScopeClassification[]
  >
>;

/**
 * A global classification is a reviewed exception, not a free-form escape
 * hatch. New global surfaces must be independently reviewed and added here.
 */
export const APPROVED_GLOBAL_NON_TENANT_SURFACE_IDS = [
  "global.health.route",
  "global.health.service",
  "global.database.client",
  "global.schema.barrel",
  "global.env.reader",
  "global.event-engineering-workspace",
  "play.local-workspace",
  "global.env.schema",
  "global.tenancy.registry",
  "global.migrations",
  "fixtures.services.factory",
  "fixtures.services.factory-list",
  "fixtures.services.factory-management",
  "results.publisher-local-engineering-guard",
  "event.services.factory",
  "event.rsvp.services.factory",
  "organiser.services.factory",
  "auth.persistence.users",
  "auth.persistence.sessions",
  "auth.persistence.accounts",
  "auth.persistence.verifications",
  "auth.persistence.two-factors",
  "global.hosted-proof.contract",
  "global.hosted-proof.database",
  "global.hosted-proof.auth",
  "global.remote-hosted.contract",
  "global.remote-hosted.pool",
  "global.remote-hosted.build",
  "global.hosted-proof.selector",
  "global.remote-hosted.database",
  "global.remote-learner.database",
  "global.remote-learner-v4.database",
  "global.local-learner-v4.database",
  "global.learner-v4.owner-anchor-query",
  "global.remote-learner.exact-rows",
  "global.remote-hosted.auth",
  "global.auth.provider",
  "global.auth.mfa-session",
  "global.auth.mfa-session-lock",
  "global.auth.route",
  "global.auth.local-mfa-fixture",
  "global.auth.local-mfa-serial",
  "global.auth.local-mfa-latch",
  "global.auth.local-account-security-read",
  "global.auth.local-account-security-mutate",
  "global.auth.local-account-security-page",
  "global.auth.sign-out",
] as const;

export type ApprovedGlobalNonTenantSurfaceId =
  (typeof APPROVED_GLOBAL_NON_TENANT_SURFACE_IDS)[number];

export const APPROVED_GLOBAL_NON_TENANT_CONTRACTS = {
  "global.health.route": {
    category: "route",
    implementationPath: "src/app/api/health/route.ts",
    operation: "GET",
  },
  "global.health.service": {
    category: "application_service",
    implementationPath: "src/application/system/get-health.ts",
    operation: "getHealth",
  },
  "global.database.client": {
    category: "infrastructure",
    implementationPath: "src/server/db/client.ts",
  },
  "global.schema.barrel": {
    category: "infrastructure",
    implementationPath: "src/server/db/schema/index.ts",
  },
  "global.env.reader": {
    category: "infrastructure",
    implementationPath: "src/server/config/env.ts",
    operation: "getServerEnv",
  },
  "global.env.schema": {
    category: "infrastructure",
    implementationPath: "src/server/config/env-schema.ts",
    operation: "parseServerEnv",
  },
  "global.tenancy.registry": {
    category: "infrastructure",
    implementationPath: "src/server/tenancy/tenant-surface-registry.ts",
    operation: "validateTenantSurfaceRegistry",
  },
  "play.local-workspace": {
    category: "infrastructure",
    implementationPath: "src/server/play/play-engineering-workspace.ts",
    operation: "isIsolatedPlayEngineeringWorkspace",
  },
  "global.event-engineering-workspace": {
    category: "infrastructure",
    implementationPath: "src/server/events/event-engineering-workspace.ts",
    operation: "isIsolatedEventEngineeringWorkspace",
  },
  "global.migrations": {
    category: "migration",
    implementationPath: "drizzle/0031_quiz_source_isolation_review_candidate.sql",
  },
  "fixtures.services.factory": {
    category: "infrastructure",
    implementationPath: "src/server/sports/create-fixture-services.ts",
  },
  "fixtures.services.factory-list": {
    category: "infrastructure",
    implementationPath: "src/server/sports/create-fixture-services.ts",
    operation: "createListFixturesService",
  },
  "fixtures.services.factory-management": {
    category: "infrastructure",
    implementationPath: "src/server/sports/create-fixture-services.ts",
    operation: "createFixtureManagementService",
  },
  "results.publisher-local-engineering-guard": {
    category: "infrastructure",
    implementationPath: "src/server/sports/result-draft-engineering-workspace.ts",
    operation: "isSportsDraftEngineeringWorkspace",
  },
  "event.services.factory": {
    category: "infrastructure",
    implementationPath: "src/server/events/create-event-services.ts",
    operation: "createEventServices",
  },
  "event.rsvp.services.factory": {
    category: "infrastructure",
    implementationPath: "src/server/events/create-event-rsvp-services.ts",
    operation: "createEventRsvpServices",
  },
  "auth.persistence.users": {
    category: "model",
    implementationPath: "src/server/db/schema/auth.ts",
  },
  "auth.persistence.sessions": {
    category: "model",
    implementationPath: "src/server/db/schema/auth.ts",
  },
  "auth.persistence.accounts": {
    category: "model",
    implementationPath: "src/server/db/schema/auth.ts",
  },
  "auth.persistence.verifications": {
    category: "model",
    implementationPath: "src/server/db/schema/auth.ts",
  },
  "auth.persistence.two-factors": {
    category: "model",
    implementationPath: "src/server/db/schema/auth.ts",
  },
  "global.hosted-proof.contract": {
    category: "infrastructure",
    implementationPath: "src/server/config/local-hosted-proof-contract.ts",
    operation: "readLocalHostedTestContract",
  },
  "global.hosted-proof.database": {
    category: "infrastructure",
    implementationPath: "src/server/auth/local-hosted-proof-database.ts",
    operation: "verifyLocalHostedTestDatabase",
  },
  "global.hosted-proof.auth": {
    category: "infrastructure",
    implementationPath: "src/server/auth/auth.ts",
    operation: "getLocalHostedStudentAuth",
  },
  "global.remote-hosted.contract": {
    category: "infrastructure",
    implementationPath: "src/server/config/remote-hosted-proof-contract.ts",
    operation: "readRemoteHostedTestContract",
  },
  "global.remote-hosted.pool": {
    category: "infrastructure",
    implementationPath: "src/server/config/remote-hosted-proof-contract.ts",
    operation: "readRemoteHostedPoolConfig",
  },
  "global.remote-hosted.build": {
    category: "infrastructure",
    implementationPath: "src/server/config/remote-hosted-build-identity.ts",
    operation: "reviewedRemoteHostedBuild",
  },
  "global.hosted-proof.selector": {
    category: "infrastructure",
    implementationPath: "src/server/config/hosted-read-proof-contract.ts",
    operation: "readHostedStudentProofContract",
  },
  "global.remote-hosted.database": {
    category: "infrastructure",
    implementationPath: "src/server/auth/remote-hosted-proof-database.ts",
    operation: "verifyRemoteHostedTestDatabase",
  },
  "global.remote-learner.database": {
    category: "infrastructure",
    implementationPath: "src/server/auth/remote-learner-proof-database.ts",
    operation: "verifyRemoteLearnerDatabase",
  },
  "global.remote-learner-v4.database": {
    category: "infrastructure",
    implementationPath: "src/server/auth/remote-learner-v4-database.ts",
    operation: "verifyRemoteLearnerV4Database",
  },
  "global.local-learner-v4.database": {
    category: "infrastructure",
    implementationPath: "src/server/auth/remote-learner-v4-database.ts",
    operation: "verifyLocalLearnerV4Database",
  },
  "global.learner-v4.owner-anchor-query": {
    category: "infrastructure",
    implementationPath: "src/server/auth/remote-learner-v4-database.ts",
    operation: "v4OwnerAnchorQuery",
  },
  "global.remote-learner.exact-rows": {
    category: "infrastructure",
    implementationPath: "src/server/auth/remote-learner-exact-rows.ts",
    operation: "verifyRemoteLearnerExactRows",
  },
  "global.remote-hosted.auth": {
    category: "infrastructure",
    implementationPath: "src/server/auth/auth.ts",
    operation: "getRemoteHostedStudentAuth",
  },
  "global.auth.provider": {
    category: "infrastructure",
    implementationPath: "src/server/auth/auth.ts",
    operation: "getAuth",
  },
  "global.auth.mfa-session": {
    category: "infrastructure",
    implementationPath: "src/server/auth/auth.ts",
    operation: "readCurrentMfaSession",
  },
  "global.auth.mfa-session-lock": {
    category: "infrastructure",
    implementationPath: "src/server/auth/auth.ts",
    operation: "lockCurrentMfaSessionInTransaction",
  },
  "global.auth.route": {
    category: "route",
    implementationPath: "src/app/api/auth/[...all]/route.ts",
    operation: "POST",
  },
  "global.auth.local-mfa-fixture": {
    category: "application_service",
    implementationPath: "src/server/auth/local-mfa-fixture.ts",
    operation: "localMfaFixture",
  },
  "global.auth.local-mfa-serial": {
    category: "application_service",
    implementationPath: "src/server/auth/local-mfa-fixture.ts",
    operation: "serializeLocalMfa",
  },
  "global.auth.local-mfa-latch": {
    category: "application_service",
    implementationPath: "src/server/auth/local-mfa-fixture.ts",
    operation: "latchLocalMfaUnavailable",
  },
  "global.auth.local-account-security-read": {
    category: "route",
    implementationPath: "src/app/api/local/account-security/route.ts",
    operation: "GET",
  },
  "global.auth.local-account-security-mutate": {
    category: "route",
    implementationPath: "src/app/api/local/account-security/route.ts",
    operation: "POST",
  },
  "global.auth.local-account-security-page": {
    category: "route",
    implementationPath: "src/app/(auth)/account-security/page.tsx",
    operation: "default",
  },
  "global.auth.sign-out": {
    category: "application_service",
    implementationPath: "src/server/auth/actions.ts",
    operation: "signOutAction",
  },
  "organiser.services.factory": {
    category: "infrastructure",
    implementationPath: "src/server/organisers/create-organiser-services.ts",
    operation: "createOrganiserServices",
  },
} as const satisfies Readonly<
  Record<
    ApprovedGlobalNonTenantSurfaceId,
    Readonly<{
      category: TenantSurfaceCategory;
      implementationPath: string;
      operation?: string;
    }>
  >
>;

/**
 * These are reviewed non-callable export contracts. They allow the AST gate
 * to recognize infrastructure/schema values produced by known factories
 * without granting a free-form exemption to a new export.
 */
export const REVIEWED_NON_CALLABLE_EXPORT_CONTRACTS = [
  {
    implementationPath: "src/server/db/client.ts",
    exportName: "db",
    expectedAstForm: "PropertyAccessExpression",
  },
  {
    implementationPath: "src/server/db/client.ts",
    exportName: "pool",
    expectedAstForm: "PropertyAccessExpression",
  },
  {
    implementationPath: "src/server/db/schema/tenant.ts",
    exportName: "tenantLifecycleEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/tenant.ts",
    exportName: "tenants",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/tenant.ts",
    exportName: "tenantModuleScopeEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/tenant.ts",
    exportName: "tenantModuleStates",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/organization.ts",
    exportName: "campusLifecycleEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/organization.ts",
    exportName: "academicDivisionLifecycleEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/organization.ts",
    exportName: "programmeLifecycleEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/organization.ts",
    exportName: "residenceLifecycleEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/organization.ts",
    exportName: "campuses",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/organization.ts",
    exportName: "academicDivisions",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/organization.ts",
    exportName: "programmes",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/organization.ts",
    exportName: "residences",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/organization.ts",
    exportName: "tenantAcademicYearConfig",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/membership.ts",
    exportName: "membershipAssuranceLevelEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/membership.ts",
    exportName: "membershipLifecycleEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/membership.ts",
    exportName: "profileFieldProvenanceEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/membership.ts",
    exportName: "membershipResidenceStateEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/membership.ts",
    exportName: "memberships",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/governance.ts",
    exportName: "guildTermStatusEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/governance.ts",
    exportName: "roleGrantRoleEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/governance.ts",
    exportName: "roleGrantCapabilityEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/governance.ts",
    exportName: "roleGrantModuleScopeEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/governance.ts",
    exportName: "guildTerms",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/governance.ts",
    exportName: "roleGrants",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/publication.ts",
    exportName: "publicationTypeEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/publication.ts",
    exportName: "publicationPriorityEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/publication.ts",
    exportName: "publicationLifecycleEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/publication.ts",
    exportName: "publicationVisibilityEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/publication.ts",
    exportName: "publicationAudienceModeEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/publication.ts",
    exportName: "publicationAudienceDimensionEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/publication.ts",
    exportName: "publicationAudienceProvenancePolicyEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/publication.ts",
    exportName: "publicationAudienceResidenceTargetEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/publication.ts",
    exportName: "publications",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/publication.ts",
    exportName: "publicationAudienceCriteria",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/audit.ts",
    exportName: "auditEvents",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/sports.ts",
    exportName: "sportLifecycleEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/sports.ts",
    exportName: "competitionTableModeEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/sports.ts",
    exportName: "sports",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/sports.ts",
    exportName: "competitions",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/sports.ts",
    exportName: "teams",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/sports.ts",
    exportName: "fixtureStateEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/sports.ts",
    exportName: "fixtures",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/sports.ts",
    exportName: "resultLifecycleEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/sports.ts",
    exportName: "results",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/sports.ts",
    exportName: "resultRevisions",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/opportunities.ts",
    exportName: "opportunityTypeEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/opportunities.ts",
    exportName: "opportunityLifecycleEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/opportunities.ts",
    exportName: "opportunities",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/opportunities.ts",
    exportName: "opportunityAudienceCriteria",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/opportunities.ts",
    exportName: "opportunityVettingRecords",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/events.ts",
    exportName: "eventLifecycleEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/events.ts",
    exportName: "events",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/events.ts",
    exportName: "eventAudienceCriteria",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/events.ts",
    exportName: "eventLifecycleHistory",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/events.ts",
    exportName: "eventRsvpStateEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/events.ts",
    exportName: "eventRsvpOperationFamilyEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/events.ts",
    exportName: "eventRsvpOutcomeEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/events.ts",
    exportName: "eventRsvps",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/events.ts",
    exportName: "eventRsvpIdempotency",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/xp.ts",
    exportName: "xpLedgerEntryTypeEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/xp.ts",
    exportName: "xpSourceKindEnum",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/xp.ts",
    exportName: "xpLedgerEntries",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/xp.ts",
    exportName: "xpSourceClaims",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/xp.ts",
    exportName: "xpEventRsvpSourceClaims",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/quiz.ts",
    exportName: "quizEditions",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/quiz.ts",
    exportName: "quizSnapshots",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/quiz.ts",
    exportName: "quizSnapshotItems",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/quiz.ts",
    exportName: "quizAttempts",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/quiz.ts",
    exportName: "quizAttemptGenerations",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/quiz.ts",
    exportName: "quizCompletionSources",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/quiz.ts",
    exportName: "quizRetryReceipts",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/sponsorship.ts",
    exportName: "sponsors",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/sponsorship.ts",
    exportName: "sponsorPlacements",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/organisers.ts",
    exportName: "organisers",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/auth.ts",
    exportName: "authUsers",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/auth.ts",
    exportName: "authSessions",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/auth.ts",
    exportName: "authAccounts",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/auth.ts",
    exportName: "authVerifications",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/db/schema/auth.ts",
    exportName: "authTwoFactors",
    expectedAstForm: "CallExpression",
  },  {
    implementationPath: "src/server/config/env-schema.ts",
    exportName: "serverEnvSchema",
    expectedAstForm: "CallExpression",
  },
  {
    implementationPath: "src/server/tenancy/tenant-surface-registry.ts",
    exportName: "TENANT_SURFACE_CATEGORIES",
    expectedAstForm: "ArrayLiteralExpression",
  },
  {
    implementationPath: "src/server/tenancy/tenant-surface-registry.ts",
    exportName: "TENANT_SCOPE_CLASSIFICATIONS",
    expectedAstForm: "ArrayLiteralExpression",
  },
  {
    implementationPath: "src/server/tenancy/tenant-surface-registry.ts",
    exportName: "TENANT_SCOPE_MATRIX",
    expectedAstForm: "ObjectLiteralExpression",
  },
  {
    implementationPath: "src/server/tenancy/tenant-surface-registry.ts",
    exportName: "APPROVED_GLOBAL_NON_TENANT_SURFACE_IDS",
    expectedAstForm: "ArrayLiteralExpression",
  },
  {
    implementationPath: "src/server/tenancy/tenant-surface-registry.ts",
    exportName: "APPROVED_GLOBAL_NON_TENANT_CONTRACTS",
    expectedAstForm: "ObjectLiteralExpression",
  },
] as const;

export type ReviewedStaticMetadataTitleExpressionContract =
  | Readonly<{
      implementationPath: string;
      expressionName: string;
      expectedAstForm: "PropertyAccessExpression";
      staticPropertyPath: readonly string[];
    }>
  | Readonly<{
      implementationPath: string;
      expressionName: string;
      expectedAstForm: "TemplateExpression";
      staticLiteralParts: readonly string[];
      staticExpressionPaths: readonly (readonly string[])[];
    }>;

/**
 * These exact static metadata title expressions are reviewed non-callable
 * values. They are path, member, and static-shape bound; they grant no generic
 * allowance for property access, template interpolation, or executable values.
 */
export const REVIEWED_STATIC_METADATA_TITLE_EXPRESSION_CONTRACTS = [
  {
    implementationPath:
      "src/app/(student)/publications/[publicationId]/layout.tsx",
    expressionName: "metadata.title",
    expectedAstForm: "PropertyAccessExpression",
    staticPropertyPath: [
      "campusHomeContent",
      "publicationDetail",
      "browserTitle",
    ],
  },
  {
    implementationPath:
      "src/app/(student)/publications/[publicationId]/page.tsx",
    expressionName: "publicationDetailsMetadata.title",
    expectedAstForm: "PropertyAccessExpression",
    staticPropertyPath: [
      "campusHomeContent",
      "publicationDetail",
      "browserTitle",
    ],
  },
  {
    implementationPath: "src/app/(student)/sports/fixtures/page.tsx",
    expressionName: "metadata.title",
    expectedAstForm: "TemplateExpression",
    staticLiteralParts: ["", " | CampusHub"],
    staticExpressionPaths: [["studentSportsContent", "fixtures", "heading"]],
  },
  {
    implementationPath: "src/app/(student)/sports/results/page.tsx",
    expressionName: "metadata.title",
    expectedAstForm: "TemplateExpression",
    staticLiteralParts: ["", " | CampusHub"],
    staticExpressionPaths: [["studentSportsContent", "results", "heading"]],
  },
  {
    implementationPath:
      "src/app/(student)/sports/results/[resultId]/history/page.tsx",
    expressionName: "metadata.title",
    expectedAstForm: "TemplateExpression",
    staticLiteralParts: ["", " | CampusHub"],
    staticExpressionPaths: [
      ["studentSportsContent", "results", "historyHeading"],
    ],
  },
] as const satisfies readonly ReviewedStaticMetadataTitleExpressionContract[];

/**
 * These are exact schema-barrel re-export contracts. A wildcard re-export is
 * non-callable only because each currently reviewed barrel edge is limited to
 * the corresponding schema module. A new wildcard or namespace re-export is
 * therefore still rejected by the AST gate until it is reviewed explicitly.
 */
export const REVIEWED_NON_CALLABLE_REEXPORT_CONTRACTS = [
  {
    implementationPath: "src/server/db/schema/index.ts",
    moduleSpecifier: "./auth",
    exportForm: "ExportAllDeclaration",
  },  {
    implementationPath: "src/server/db/schema/index.ts",
    moduleSpecifier: "./membership",
    exportForm: "ExportAllDeclaration",
  },
  {
    implementationPath: "src/server/db/schema/index.ts",
    moduleSpecifier: "./audit",
    exportForm: "ExportAllDeclaration",
  },
  {
    implementationPath: "src/server/db/schema/index.ts",
    moduleSpecifier: "./publication",
    exportForm: "ExportAllDeclaration",
  },
  {
    implementationPath: "src/server/db/schema/index.ts",
    moduleSpecifier: "./tenant",
    exportForm: "ExportAllDeclaration",
  },
  {
    implementationPath: "src/server/db/schema/index.ts",
    moduleSpecifier: "./organization",
    exportForm: "ExportAllDeclaration",
  },
  {
    implementationPath: "src/server/db/schema/index.ts",
    moduleSpecifier: "./governance",
    exportForm: "ExportAllDeclaration",
  },
  {
    implementationPath: "src/server/db/schema/index.ts",
    moduleSpecifier: "./sports",
    exportForm: "ExportAllDeclaration",
  },
  {
    implementationPath: "src/server/db/schema/index.ts",
    moduleSpecifier: "./opportunities",
    exportForm: "ExportAllDeclaration",
  },
  {
    implementationPath: "src/server/db/schema/index.ts",
    moduleSpecifier: "./events",
    exportForm: "ExportAllDeclaration",
  },
  {
    implementationPath: "src/server/db/schema/index.ts",
    moduleSpecifier: "./organisers",
    exportForm: "ExportAllDeclaration",
  },
  {
    implementationPath: "src/server/db/schema/index.ts",
    moduleSpecifier: "./xp",
    exportForm: "ExportAllDeclaration",
  },
  {
    implementationPath: "src/server/db/schema/index.ts",
    moduleSpecifier: "./quiz",
    exportForm: "ExportAllDeclaration",
  },
  {
    implementationPath: "src/server/db/schema/index.ts",
    moduleSpecifier: "./sponsorship",
    exportForm: "ExportAllDeclaration",
  },
] as const;

/**
 * Existing exported service/repository constructors are dependency-injection
 * construction details rather than independently governed operations. These
 * exact structural contracts preserve only the reviewed constructor shape:
 * explicit public construction, one reviewed parameter-property signature,
 * no executable parameter initializer beyond the named default, and no eager
 * class initialization. Any shape drift re-enters operation discovery.
 */
export type ReviewedNonOperationalConstructorContract = Readonly<{
  implementationPath: string;
  classIdentity: string;
  constructorModifiers: readonly string[];
  parameterCount: number;
  parameterNames: readonly string[];
  parameterTypeTexts: readonly string[];
  parameterPropertyModifiers: readonly (readonly string[])[];
  defaultInitializerIdentifiers: readonly (string | null)[];
}>;

export const REVIEWED_NON_OPERATIONAL_CONSTRUCTOR_CONTRACTS = [
  {
    implementationPath: "src/application/context/resolve-request-context.ts",
    classIdentity: "RequestContextService",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["ResolveRequestContextDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/application/content/create-publication.ts",
    classIdentity: "CreatePublicationService",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["CreatePublicationServiceDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/application/content/edit-publication-draft.ts",
    classIdentity: "EditPublicationDraftService",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["EditPublicationDraftServiceDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/application/content/publish-publication.ts",
    classIdentity: "PublishPublicationService",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["PublishPublicationServiceDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/application/content/list-publications.ts",
    classIdentity: "ListPublicationsService",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["ListPublicationsServiceDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/application/content/read-publication.ts",
    classIdentity: "ReadPublicationService",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["ReadPublicationServiceDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/application/content/publication-read-resolvers.ts",
    classIdentity: "PersistedPublicationAudienceResolver",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["PersistedPublicationAudienceResolverDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/application/content/publication-read-resolvers.ts",
    classIdentity: "PersistedPublicationAudienceBatchResolver",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["PersistedPublicationAudienceBatchResolverDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/server/repositories/membership-repository.ts",
    classIdentity: "DrizzleMembershipRepository",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["database"],
    parameterTypeTexts: ["CampusHubDatabase"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: ["db"],
  },
  {
    implementationPath: "src/server/repositories/publication-repository.ts",
    classIdentity: "DrizzlePublicationRepository",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["database"],
    parameterTypeTexts: ["CampusHubDatabase"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: ["db"],
  },
  {
    implementationPath: "src/server/repositories/tenant-repository.ts",
    classIdentity: "DrizzleTenantRepository",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["database"],
    parameterTypeTexts: ["CampusHubDatabase"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: ["db"],
  },
  {
    implementationPath: "src/server/repositories/guild-term-repository.ts",
    classIdentity: "DrizzleGuildTermRepository",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["database"],
    parameterTypeTexts: ["CampusHubDatabase"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: ["db"],
  },
  {
    implementationPath: "src/server/repositories/role-grant-repository.ts",
    classIdentity: "DrizzleRoleGrantRepository",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["database"],
    parameterTypeTexts: ["CampusHubDatabase"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: ["db"],
  },
  {
    implementationPath:
      "src/server/authorization/postgres-capability-authorizer.ts",
    classIdentity: "PostgresCapabilityAuthorizer",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["PostgresCapabilityAuthorizerDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath:
      "src/server/authorization/postgres-authorized-publication-create.ts",
    classIdentity: "PostgresAuthorizedPublicationCreateExecutor",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: [
      "PostgresAuthorizedPublicationCreateDependencies",
    ],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath:
      "src/server/authorization/postgres-authorized-publication-draft-edit.ts",
    classIdentity: "PostgresAuthorizedPublicationDraftEditExecutor",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: [
      "PostgresAuthorizedPublicationDraftEditDependencies",
    ],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath:
      "src/server/authorization/postgres-authorized-publication-publish.ts",
    classIdentity: "PostgresAuthorizedPublicationPublishExecutor",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: [
      "PostgresAuthorizedPublicationPublishDependencies",
    ],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/server/repositories/audit-event-repository.ts",
    classIdentity: "DrizzleAuditEventRepository",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["AuditEventRepositoryDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/application/content/campus-home.ts",
    classIdentity: "CampusHomeService",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["CampusHomeServiceDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/application/sports/manage-sports.ts",
    classIdentity: "SportsManagementService",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["SportsManagementServiceDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/server/authorization/postgres-authorized-sports.ts",
    classIdentity: "PostgresAuthorizedSportsManagementExecutor",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: [
      "PostgresAuthorizedSportsManagementDependencies",
    ],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/server/repositories/sport-repository.ts",
    classIdentity: "DrizzleSportRepository",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["database"],
    parameterTypeTexts: ["CampusHubDatabase"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: ["db"],
  },
  {
    implementationPath: "src/server/repositories/competition-repository.ts",
    classIdentity: "DrizzleCompetitionRepository",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["database"],
    parameterTypeTexts: ["CampusHubDatabase"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: ["db"],
  },
  {
    implementationPath: "src/server/repositories/team-repository.ts",
    classIdentity: "DrizzleTeamRepository",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["database"],
    parameterTypeTexts: ["CampusHubDatabase"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: ["db"],
  },
  {
    implementationPath: "src/server/repositories/fixture-repository.ts",
    classIdentity: "DrizzleFixtureRepository",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["database"],
    parameterTypeTexts: ["CampusHubDatabase"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: ["db"],
  },
  {
    implementationPath: "src/server/repositories/result-repository.ts",
    classIdentity: "DrizzleResultRepository",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["database"],
    parameterTypeTexts: ["CampusHubDatabase"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: ["db"],
  },
  {
    implementationPath: "src/application/sports/manage-fixtures.ts",
    classIdentity: "FixtureManagementService",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["FixtureManagementServiceDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/application/sports/list-fixtures.ts",
    classIdentity: "ListFixturesService",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["FixtureReadServiceDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/application/sports/manage-results.ts",
    classIdentity: "ResultManagementService",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["ResultManagementServiceDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/application/sports/list-results.ts",
    classIdentity: "ListResultsService",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["ResultReadServiceDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/application/events/manage-events.ts",
    classIdentity: "EventManagementService",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["EventManagementServiceDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/application/events/read-events.ts",
    classIdentity: "ReadEventService",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["EventReadServiceDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/server/repositories/event-repository.ts",
    classIdentity: "DrizzleEventRepository",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["database"],
    parameterTypeTexts: ["CampusHubDatabase"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: ["db"],
  },
  {
    implementationPath: "src/server/repositories/event-rsvp-repository.ts",
    classIdentity: "DrizzleEventRsvpRepository",
    constructorModifiers: ["public"],
    parameterCount: 2,
    parameterNames: ["database", "options"],
    parameterTypeTexts: ["CampusHubDatabase", "EventRsvpRepositoryOptions"],
    parameterPropertyModifiers: [["private", "readonly"], ["private", "readonly"]],
    defaultInitializerIdentifiers: ["db", "DEFAULT_EVENT_RSVP_REPOSITORY_OPTIONS"],
  },
  {
    implementationPath: "src/application/events/manage-event-rsvp.ts",
    classIdentity: "EventRsvpService",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["EventRsvpServiceDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/server/authorization/postgres-authorized-events.ts",
    classIdentity: "PostgresAuthorizedEventManagementExecutor",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["PostgresAuthorizedEventManagementDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/application/organisers/manage-organisers.ts",
    classIdentity: "OrganiserManagementService",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["OrganiserManagementServiceDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/server/repositories/organiser-repository.ts",
    classIdentity: "DrizzleOrganiserRepository",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["database"],
    parameterTypeTexts: ["CampusHubDatabase"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: ["db"],
  },
  {
    implementationPath: "src/server/authorization/postgres-authorized-organisers.ts",
    classIdentity: "PostgresAuthorizedOrganiserManagementExecutor",
    constructorModifiers: ["public"],
    parameterCount: 1,
    parameterNames: ["dependencies"],
    parameterTypeTexts: ["PostgresAuthorizedOrganiserManagementDependencies"],
    parameterPropertyModifiers: [["private", "readonly"]],
    defaultInitializerIdentifiers: [null],
  },
  {
    implementationPath: "src/server/authorization/postgres-privileged-mutation-authority.ts",
    classIdentity: "PostgresPrivilegedMutationAuthority",
    constructorModifiers: ["public"],
    parameterCount: 0,
    parameterNames: [],
    parameterTypeTexts: [],
    parameterPropertyModifiers: [],
    defaultInitializerIdentifiers: [],
  },
] as const satisfies readonly ReviewedNonOperationalConstructorContract[];

/**
 * These are exact reviewed module-initializer shapes for existing
 * non-exported infrastructure/configuration bindings and React request-cache
 * wrappers that intentionally run while their modules evaluate. They are path,
 * binding, import, and AST-shape bound; no call-name or directory-wide
 * exemption is granted.
 */
export const REVIEWED_NON_OPERATIONAL_MODULE_INITIALIZER_CONTRACTS = [
  {
    implementationPath: "src/server/config/env-schema.ts",
    bindingName: "postgresConnectionString",
    initializerShape: "postgres_connection_string_schema",
  },
  {
    implementationPath: "src/server/db/client.ts",
    bindingName: "database",
    initializerShape: "database_cache_or_create",
  },
  {
    implementationPath: "src/app/(student)/page.tsx",
    bindingName: "resolveCampusHomeContext",
    initializerShape: "react_cache_wrapped_function",
  },
  {
    implementationPath: "src/app/(student)/page.tsx",
    bindingName: "loadCampusHomeFeed",
    initializerShape: "react_cache_wrapped_function",
  },
  {
    implementationPath: "src/app/(student)/events/[eventId]/page.tsx",
    bindingName: "resolveEventDetailContext",
    initializerShape: "react_cache_wrapped_function",
  },
  {
    implementationPath: "src/app/(student)/events/[eventId]/page.tsx",
    bindingName: "loadEventDetail",
    initializerShape: "react_cache_wrapped_function",
  },
  {
    implementationPath:
      "src/app/(student)/publications/[publicationId]/page.tsx",
    bindingName: "resolvePublicationContext",
    initializerShape: "react_cache_wrapped_function",
  },
  {
    implementationPath:
      "src/app/(student)/publications/[publicationId]/page.tsx",
    bindingName: "loadPublicationDetail",
    initializerShape: "react_cache_wrapped_function",
  },
] as const;

/**
 * This is the one existing top-level control-flow statement whose module-load
 * behavior has been explicitly reviewed: the development-only database cache
 * assignment. Its path and structural shape are validated by discovery; a
 * different condition or assignment is not covered by this contract.
 */
export const REVIEWED_NON_OPERATIONAL_MODULE_STATEMENT_CONTRACTS = [
  {
    implementationPath: "src/server/db/client.ts",
    statementShape: "development_database_cache_assignment",
  },
] as const;

export type TenantSurfaceRegistryEntry = Readonly<{
  id: string;
  category: TenantSurfaceCategory;
  implementationPath: string;
  surface: string;
  tenantScope: TenantScopeClassification;
  isolationStrategy: string;
  requiredNegativeTestIds: readonly string[];
  databaseObjectName?: string;
  globalExemptionReason?: string;
  /** Stable public operation metadata, when the file exposes an operation. */
  operation?: string;
  /** Explicit migration history declaration, used only by migration entries. */
  declaredImplementationPaths?: readonly string[];
  migrationHead?: string;
}>;

export type DiscoveredTenantOperation = Readonly<{
  implementationPath: string;
  operation: string;
  kind: "class_method" | "exported_function" | "route_handler";
}>;

export type DiscoveredUnsupportedOperationForm = Readonly<{
  implementationPath: string;
  description: string;
}>;

export type ProductionImportBoundaryViolation = Readonly<{
  fromPath: string;
  specifier: string;
  resolvedPath: string;
}>;

/**
 * Architecture metadata only. Authorization decisions belong to the domain
 * policies and application services, never to this registry.
 */
export const tenantSurfaceRegistry = [
  {
    id: "tenant.persistence.root",
    category: "model",
    implementationPath: "src/server/db/schema/tenant.ts",
    surface: "tenants",
    tenantScope: "TENANT_ROOT",
    isolationStrategy: "Tenant root owns the identifier namespace for child resources.",
    requiredNegativeTestIds: ["tenant.root.contract"],
    databaseObjectName: "tenants",
    operation: "table:tenants",
  },
  {
    id: "tenant.repository.find-by-id",
    category: "repository",
    implementationPath: "src/server/repositories/tenant-repository.ts",
    surface: "DrizzleTenantRepository.findTenantById",
    tenantScope: "TENANT_ROOT",
    isolationStrategy: "Tenant root lookup validates the canonical UUID before SQL.",
    requiredNegativeTestIds: ["tenant.root.contract"],
    operation: "DrizzleTenantRepository.findTenantById",
  },
  {
    id: "tenant.repository.find-by-slug",
    category: "repository",
    implementationPath: "src/server/repositories/tenant-repository.ts",
    surface: "DrizzleTenantRepository.findTenantBySlug",
    tenantScope: "TENANT_ROOT",
    isolationStrategy: "Tenant root lookup validates the canonical slug before SQL.",
    requiredNegativeTestIds: ["tenant.root.contract"],
    operation: "DrizzleTenantRepository.findTenantBySlug",
  },
  {
    id: "membership.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/membership.ts",
    surface: "memberships",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Required tenant_id ownership plus same-Tenant affiliation foreign keys and provenance/state checks.",
    requiredNegativeTestIds: ["membership.persistence"],
    databaseObjectName: "memberships",
    operation: "table:memberships",
  },
  {
    id: "guild-term.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/governance.ts",
    surface: "guild_terms",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Guild Terms require Tenant ownership, bounded lifecycle values, a valid time range, and at most one active term per Tenant.",
    requiredNegativeTestIds: ["guild-term.persistence"],
    databaseObjectName: "guild_terms",
    operation: "table:guild_terms",
  },
  {
    id: "role-grant.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/governance.ts",
    surface: "role_grants",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Role Grants are Membership-backed, Tenant-owned rows with same-Tenant Guild Term and Membership foreign keys, closed capability/module values, and revocation/expiry fields. Local dormant Sponsorship capability rows are structurally restricted to Guild Administrator/Sponsorship; current authorizers deny those capability names.",
    requiredNegativeTestIds: ["role-grant.persistence"],
    databaseObjectName: "role_grants",
    operation: "table:role_grants",
  },
  {
    id: "campus.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/organization.ts",
    surface: "campuses",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Campus rows require Tenant ownership and preserve a Tenant-first composite identity for downstream foreign keys.",
    requiredNegativeTestIds: ["campus.persistence"],
    databaseObjectName: "campuses",
    operation: "table:campuses",
  },
  {
    id: "academic-division.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/organization.ts",
    surface: "academic_divisions",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Academic Division rows bind parent and merge references through same-Tenant composite foreign keys.",
    requiredNegativeTestIds: ["academic-division.persistence"],
    databaseObjectName: "academic_divisions",
    operation: "table:academic_divisions",
  },
  {
    id: "programme.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/organization.ts",
    surface: "programmes",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Programme rows bind their Academic Division and merge target through same-Tenant composite foreign keys.",
    requiredNegativeTestIds: ["programme.persistence"],
    databaseObjectName: "programmes",
    operation: "table:programmes",
  },
  {
    id: "residence.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/organization.ts",
    surface: "residences",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Residence rows require Tenant ownership and retain stable Tenant-first identity.",
    requiredNegativeTestIds: ["residence.persistence"],
    databaseObjectName: "residences",
    operation: "table:residences",
  },
  {
    id: "tenant-academic-year-config.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/organization.ts",
    surface: "tenant_academic_year_config",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "The academic-year range is one-to-one with its owning Tenant through a primary-key Tenant foreign key.",
    requiredNegativeTestIds: ["tenant-academic-year-config.persistence"],
    databaseObjectName: "tenant_academic_year_config",
    operation: "table:tenant_academic_year_config",
  },
  {
    id: "membership.context.reader-contract",
    category: "application_service",
    implementationPath: "src/application/context/context-readers.ts",
    surface: "TenantContextReader/MembershipContextReader",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Membership reads expose only explicit Tenant-bound operations.",
    requiredNegativeTestIds: ["membership.context"],
  },
  {
    id: "membership.context.identity-tenant",
    category: "application_service",
    implementationPath: "src/application/context/resolve-request-context.ts",
    surface: "RequestContextService.resolveRequestContext",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "The server resolves Tenant first and binds identity plus Tenant before trusting context.",
    requiredNegativeTestIds: ["membership.context"],
    operation: "RequestContextService.resolveRequestContext",
  },
  {
    id: "membership.context.resolve",
    category: "application_service",
    implementationPath: "src/application/context/resolve-request-context.ts",
    surface: "RequestContextService.resolve",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "The public resolver alias preserves the same explicit Tenant-bound context contract.",
    requiredNegativeTestIds: ["membership.context"],
    operation: "RequestContextService.resolve",
  },
  {
    id: "membership.context.server-boundary",
    category: "application_service",
    implementationPath: "src/server/context/request-context.ts",
    surface: "AuthenticatedIdentity/TenantHint/RequestContext",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Only server-owned identity and an explicit Tenant hint enter the context seam.",
    requiredNegativeTestIds: ["membership.context"],
  },
  {
    id: "membership.context.server-wiring",
    category: "application_service",
    implementationPath: "src/server/context/create-request-context-resolver.ts",
    surface: "createRequestContextResolver",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Server wiring composes Tenant and Membership repositories behind the context resolver.",
    requiredNegativeTestIds: ["membership.context"],
    operation: "createRequestContextResolver",
  },
  {
    id: "membership.repository.identity-tenant",
    category: "repository",
    implementationPath: "src/server/repositories/membership-repository.ts",
    surface: "DrizzleMembershipRepository.findMembershipForIdentityAndTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "SQL requires both identitySubjectId and tenant_id; invalid Tenant UUIDs stop before SQL.",
    requiredNegativeTestIds: ["membership.identity-tenant"],
    operation: "DrizzleMembershipRepository.findMembershipForIdentityAndTenant",
  },
  {
    id: "membership.repository.hosted-identity-slug",
    category: "repository",
    implementationPath: "src/server/repositories/membership-repository.ts",
    surface: "DrizzleMembershipRepository.findMembershipTenantSnapshotForIdentityAndSlug",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Fresh bounded SQL join requires server-owned identity and exact tenant slug; duplicate, malformed, or mismatched scope is denied before canonical context validation.",
    requiredNegativeTestIds: ["membership.identity-tenant","membership.context"],
    operation: "DrizzleMembershipRepository.findMembershipTenantSnapshotForIdentityAndSlug",
  },
  {
    id: "membership.repository.own-campus-profile",
    category: "repository",
    implementationPath: "src/server/repositories/membership-repository.ts",
    surface: "DrizzleMembershipRepository.findOwnMembershipCampusProfile",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Fresh bounded SQL join requires exact current tenant, membership and authenticated identity plus active campus. Canonical facts, verified lifecycle and exact join equality fail closed.",
    requiredNegativeTestIds: ["membership.id-tenant","membership.audience-facts","membership.context"],
    operation: "DrizzleMembershipRepository.findOwnMembershipCampusProfile",
  },
  {
    id: "membership.repository.tenant-id",
    category: "repository",
    implementationPath: "src/server/repositories/membership-repository.ts",
    surface: "DrizzleMembershipRepository.findMembershipByIdForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "SQL requires tenant_id and Membership id; foreign or malformed IDs return null.",
    requiredNegativeTestIds: ["membership.id-tenant"],
    operation: "DrizzleMembershipRepository.findMembershipByIdForTenant",
  },
  {
    id: "membership.repository.audience-facts",
    category: "repository",
    implementationPath: "src/server/repositories/membership-repository.ts",
    surface:
      "DrizzleMembershipRepository.findMembershipAudienceFactsByIdForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "SQL requires the explicit Tenant and Membership identifiers; incomplete or invalid affiliation facts fail closed through the canonical runtime guard.",
    requiredNegativeTestIds: ["membership.audience-facts"],
    operation:
      "DrizzleMembershipRepository.findMembershipAudienceFactsByIdForTenant",
  },
  {
    id: "guild-term.repository.active",
    category: "repository",
    implementationPath: "src/server/repositories/guild-term-repository.ts",
    surface: "DrizzleGuildTermRepository.findActiveGuildTermForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The active Guild Term lookup requires an explicit Tenant UUID and current time window; malformed and out-of-window terms fail closed.",
    requiredNegativeTestIds: ["guild-term.active"],
    operation: "DrizzleGuildTermRepository.findActiveGuildTermForTenant",
  },
  {
    id: "role-grant.repository.capability",
    category: "repository",
    implementationPath: "src/server/repositories/role-grant-repository.ts",
    surface: "DrizzleRoleGrantRepository.findCapabilityGrantForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Capability lookup binds Tenant, Guild Term, Membership, capability, module scope, revocation, and current expiry before hydration.",
    requiredNegativeTestIds: ["role-grant.capability"],
    operation: "DrizzleRoleGrantRepository.findCapabilityGrantForTenant",
  },
  {
    id: "capability.authorization.postgres",
    category: "application_service",
    implementationPath:
      "src/server/authorization/postgres-capability-authorizer.ts",
    surface: "PostgresCapabilityAuthorizer.authorize",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Each capability decision reloads current Tenant, Membership, active Guild Term, and Membership-backed RoleGrant state; local retraction is explicitly scoped to the admitted fictional actor and actual Publisher grant; other modes deny before reads.",
    requiredNegativeTestIds: ["capability.authorization", "publication.retract"],
    operation: "PostgresCapabilityAuthorizer.authorize",
  },
  {
    id: "capability.authorization.atomic-publication-create",
    category: "application_service",
    implementationPath:
      "src/server/authorization/postgres-capability-authorizer.ts",
    surface:
      "PostgresCapabilityAuthorizer.authorizePublicationCreateInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Commit-time Publication authority uses the shared PMAFB boundary to lock the exact Tenant, explicit enabled Publication module state, Membership, active Guild Term, canonical current RoleGrant, and exact MFA session using fresh PostgreSQL time before the same transaction inserts the Publication.",
    requiredNegativeTestIds: ["publication.create"],
    operation:
      "PostgresCapabilityAuthorizer.authorizePublicationCreateInTransaction",
  },
  {
    id: "capability.authorization.atomic-publication-edit",
    category: "application_service",
    implementationPath:
      "src/server/authorization/postgres-capability-authorizer.ts",
    surface:
      "PostgresCapabilityAuthorizer.authorizePublicationEditInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Commit-time draft-edit authority uses the shared PMAFB boundary to lock Tenant, explicit enabled Publication module state, Membership, active Guild Term, canonical RoleGrant(publication.edit), exact MFA session, and the exact Publication before fresh database-clock authority validation and version-guarded update.",
    requiredNegativeTestIds: ["publication.edit"],
    operation:
      "PostgresCapabilityAuthorizer.authorizePublicationEditInTransaction",
  },
  {
    id: "capability.authorization.atomic-sports-manage",
    category: "application_service",
    implementationPath:
      "src/server/authorization/postgres-capability-authorizer.ts",
    surface: "PostgresCapabilityAuthorizer.authorizeSportManageInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Commit-time Sports authority locks the Tenant, Membership, active Guild Term, and current sport.manage RoleGrant before the same transaction mutates a Sports resource.",
    requiredNegativeTestIds: ["sports.authorization"],
    operation:
      "PostgresCapabilityAuthorizer.authorizeSportManageInTransaction",
  },
  {
    id: "publication.atomic-authorized-create",
    category: "application_service",
    implementationPath:
      "src/server/authorization/postgres-authorized-publication-create.ts",
    surface:
      "PostgresAuthorizedPublicationCreateExecutor.createAuthorizedPublication",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The shared PMAFB authority decision, explicit Publication module state, exact MFA session validation, and Publication INSERT share one PostgreSQL transaction; a preflight allowed result cannot authorize a later mutation.",
    requiredNegativeTestIds: ["publication.create"],
    operation:
      "PostgresAuthorizedPublicationCreateExecutor.createAuthorizedPublication",
  },
  {
    id: "publication.atomic-authorized-edit",
    category: "application_service",
    implementationPath:
      "src/server/authorization/postgres-authorized-publication-draft-edit.ts",
    surface:
      "PostgresAuthorizedPublicationDraftEditExecutor.editAuthorizedPublication",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Preflight is advisory; the shared PMAFB authority decision, explicit Publication module state, exact MFA session validation, exact Publication lock, and version-guarded draft UPDATE share one PostgreSQL transaction.",
    requiredNegativeTestIds: ["publication.edit"],
    operation:
      "PostgresAuthorizedPublicationDraftEditExecutor.editAuthorizedPublication",
  },
  {
    id: "publication.atomic-authorized-publish",
    category: "application_service",
    implementationPath:
      "src/server/authorization/postgres-authorized-publication-publish.ts",
    surface:
      "PostgresAuthorizedPublicationPublishExecutor.publishAuthorizedPublication",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Preflight is advisory; shared mandatory MFA and enabled module authority, exact Publication lock, fresh database clock, audience confirmation, lifecycle UPDATE and audit append share one PostgreSQL transaction.",
    requiredNegativeTestIds: ["publication.publish"],
    operation:
      "PostgresAuthorizedPublicationPublishExecutor.publishAuthorizedPublication",
  },
  {
    id: "audit.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/audit.ts",
    surface: "audit_events",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Audit rows are Tenant-owned append-only records with same-Tenant actor Membership identity and database-enforced immutable chain fields. Local Sponsor/Placement vocabulary enforces exact closed event/resource/revision facts and one new-family resource revision per Tenant; no actual Sponsor writer or role authority.",
    requiredNegativeTestIds: ["audit.persistence"],
    databaseObjectName: "audit_events",
    operation: "table:audit_events",
  },
  {
    id: "xp-ledger.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/xp.ts",
    surface: "xp_ledger_entries",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "XP ledger facts are immutable Tenant/Membership-owned deltas with closed entry/source vocabularies and no Global User behavioural ownership.",
    requiredNegativeTestIds: ["xp-ledger.persistence"],
    databaseObjectName: "xp_ledger_entries",
    operation: "table:xp_ledger_entries",
  },
  {
    id: "xp-source-claims.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/xp.ts",
    surface: "xp_source_claims",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Conceptual XP source claims are Tenant/Membership-bound, uniquely consume one approved source action, and reciprocally pair with one immutable ordinary ledger fact.",
    requiredNegativeTestIds: ["xp-source-claims.persistence"],
    databaseObjectName: "xp_source_claims",
    operation: "table:xp_source_claims",
  },
  {
    id: "xp-event-rsvp-source.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/xp.ts",
    surface: "xp_event_rsvp_source_claims",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The first XP producer uses a typed same-Tenant Event relation rather than an ungoverned polymorphic source reference.",
    requiredNegativeTestIds: ["xp-event-rsvp-source.persistence"],
    databaseObjectName: "xp_event_rsvp_source_claims",
    operation: "table:xp_event_rsvp_source_claims",
  },
  {
    id: "quiz-editions.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/quiz.ts",
    surface: "quiz_editions",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Tenant-owned single local-day logical edition, immutable time/identity and current snapshot pointer via composite deferred custom SQL FK.",
    requiredNegativeTestIds: ["quiz-editions.persistence"],
    databaseObjectName: "quiz_editions",
    operation: "table:quiz_editions",
  },
  {
    id: "quiz-snapshots.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/quiz.ts",
    surface: "quiz_snapshots",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Immutable same-Tenant edition revision, unique snapshot identity and revision; no bank approval implied.",
    requiredNegativeTestIds: ["quiz-snapshots.persistence"],
    databaseObjectName: "quiz_snapshots",
    operation: "table:quiz_snapshots",
  },
  {
    id: "quiz-snapshot-items.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/quiz.ts",
    surface: "quiz_snapshot_items",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact Tenant+edition+snapshot item ownership, distinct source/question IDs and five-slot private correct option contract.",
    requiredNegativeTestIds: ["quiz-snapshot-items.persistence"],
    databaseObjectName: "quiz_snapshot_items",
    operation: "table:quiz_snapshot_items",
  },
  {
    id: "quiz-attempts.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/quiz.ts",
    surface: "quiz_attempts",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact Tenant/Membership/day logical source and same-Tenant edition, one attempt; deferred current-generation pointer stays transaction bound.",
    requiredNegativeTestIds: ["quiz-attempts.persistence"],
    databaseObjectName: "quiz_attempts",
    operation: "table:quiz_attempts",
  },
  {
    id: "quiz-attempt-generations.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/quiz.ts",
    surface: "quiz_attempt_generations",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Immutable same-Tenant logical source and exact snapshot revision/generation; state and accepted local-day guards; no Global User or selected answers.",
    requiredNegativeTestIds: ["quiz-attempt-generations.persistence"],
    databaseObjectName: "quiz_attempt_generations",
    operation: "table:quiz_attempt_generations",
  },
  {
    id: "quiz-completion-sources.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/quiz.ts",
    surface: "quiz_completion_sources",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Custom SQL-only deferred same-Tenant generation and reciprocal XP claim/ledger binding; one stable logical source consumed once, no producer activation.",
    requiredNegativeTestIds: ["quiz-completion-sources.persistence"],
    databaseObjectName: "quiz_completion_sources",
    operation: "table:quiz_completion_sources",
  },
  {
    id: "quiz-retry-receipts.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/quiz.ts",
    surface: "quiz_retry_receipts",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Independent private short-lived receipt with exact Tenant/Membership/source/generation/completed-version/accepted UTC FK; no renewal or raw selected answers.",
    requiredNegativeTestIds: ["quiz-retry-receipts.persistence"],
    databaseObjectName: "quiz_retry_receipts",
    operation: "table:quiz_retry_receipts",
  },
  {
    id: "sponsors.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/sponsorship.ts",
    surface: "sponsors",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Tenant-owned Sponsor identity and monotonic current revision; no contact, personal behavior or authority projection. Custom SQL freezes Tenant and identity.",
    requiredNegativeTestIds: ["sponsors.persistence"],
    databaseObjectName: "sponsors",
    operation: "table:sponsors",
  },
  {
    id: "sponsor-placements.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/sponsorship.ts",
    surface: "sponsor_placements",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Composite same-Tenant Sponsor, optional Campus and creator/approver/suspender Membership references; immutable exact approved material and chronology, versioned suspension. Opaque creative reference is not media authority; no live policy or metrics.",
    requiredNegativeTestIds: ["sponsor-placements.persistence"],
    databaseObjectName: "sponsor_placements",
    operation: "table:sponsor_placements",
  },
  {
    id: "publication.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/publication.ts",
    surface: "publications",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Required tenant_id ownership with a restricted foreign key to tenants.id.",
    requiredNegativeTestIds: ["publication.persistence"],
    databaseObjectName: "publications",
    operation: "table:publications",
  },
  {
    id: "publication-audience-criteria.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/publication.ts",
    surface: "publication_audience_criteria",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Each criterion is owned by an explicit Tenant and Publication and every entity target uses a same-Tenant foreign key.",
    requiredNegativeTestIds: ["publication-audience-criteria.persistence"],
    databaseObjectName: "publication_audience_criteria",
    operation: "table:publication_audience_criteria",
  },
  {
    id: "sports.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/sports.ts",
    surface: "sports",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Sport rows are Tenant-owned, composite Tenant-identified, versioned, and deactivated rather than deleted.",
    requiredNegativeTestIds: ["sports.persistence"],
    databaseObjectName: "sports",
    operation: "table:sports",
  },
  {
    id: "competition.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/sports.ts",
    surface: "competitions",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Competition rows are Tenant-owned and bind their Sport and Campus through same-Tenant composite foreign keys.",
    requiredNegativeTestIds: ["competition.persistence"],
    databaseObjectName: "competitions",
    operation: "table:competitions",
  },
  {
    id: "team.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/sports.ts",
    surface: "teams",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Team rows are Tenant-owned, bind one Sport through a same-Tenant composite foreign key, and do not encode a permanent Competition relationship.",
    requiredNegativeTestIds: ["team.persistence"],
    databaseObjectName: "teams",
    operation: "table:teams",
  },
  {
    id: "publication.authorization.resolvers",
    category: "application_service",
    implementationPath: "src/application/content/publication-read-resolvers.ts",
    surface: "PublicationExposureResolver/PublicationAudienceResolver",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Authorization-critical exposure and audience facts are server-owned dependencies.",
    requiredNegativeTestIds: ["publication.direct"],
  },
  {
    id: "publication.audience.resolver",
    category: "application_service",
    implementationPath: "src/application/content/publication-read-resolvers.ts",
    surface: "PersistedPublicationAudienceResolver.resolveAudience",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The persisted audience definition and Membership facts are both loaded through the Publication Tenant before canonical audience evaluation.",
    requiredNegativeTestIds: ["publication.audience-resolver"],
    operation: "PersistedPublicationAudienceResolver.resolveAudience",
  },
  {
    id: "publication.audience.batch-resolver",
    category: "application_service",
    implementationPath: "src/application/content/publication-read-resolvers.ts",
    surface: "PersistedPublicationAudienceBatchResolver.resolveAudienceBatch",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Bounded targeted candidates resolve through one Tenant-bound definition batch and at most one current Membership audience-facts read before canonical evaluation.",
    requiredNegativeTestIds: ["publication.audience-batch-resolver"],
    operation: "PersistedPublicationAudienceBatchResolver.resolveAudienceBatch",
  },
  {
    id: "publication.repository.atomic-create",
    category: "repository",
    implementationPath: "src/server/repositories/publication-repository.ts",
    surface:
      "DrizzlePublicationRepository.createPublicationDraftInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The insert helper accepts only the caller's existing PostgreSQL transaction handle and hardcodes server-owned version 1, draft lifecycle, and null publishAt values.",
    requiredNegativeTestIds: ["publication.create"],
    operation:
      "DrizzlePublicationRepository.createPublicationDraftInTransaction",
  },
  {
    id: "publication.repository.atomic-edit",
    category: "repository",
    implementationPath: "src/server/repositories/publication-repository.ts",
    surface:
      "DrizzlePublicationRepository.updatePublicationDraftInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The exact Tenant and Publication, expected version, and draft lifecycle are bound in the single version-guarded UPDATE; audience criteria remain outside the edit mutation.",
    requiredNegativeTestIds: ["publication.edit"],
    operation:
      "DrizzlePublicationRepository.updatePublicationDraftInTransaction",
  },
  {
    id: "publication.repository.prepare-publish",
    category: "repository",
    implementationPath: "src/server/repositories/publication-repository.ts",
    surface: "DrizzlePublicationRepository.preparePublicationPublishInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Same-Tenant locked draft, version, audience confirmation and audit facts are resolved inside the caller transaction before the final authority clock.",
    requiredNegativeTestIds: ["publication.publish"],
    operation: "DrizzlePublicationRepository.preparePublicationPublishInTransaction",
  },
  {
    id: "publication.repository.atomic-publish",
    category: "repository",
    implementationPath: "src/server/repositories/publication-repository.ts",
    surface:
      "DrizzlePublicationRepository.publishPublicationInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The row-locked Tenant-bound draft is rechecked against the expected version and canonical audience readiness; the lifecycle update uses the same transaction handle.",
    requiredNegativeTestIds: ["publication.publish"],
    operation:
      "DrizzlePublicationRepository.publishPublicationInTransaction",
  },
  {
    id: "audit.repository.append",
    category: "repository",
    implementationPath: "src/server/repositories/audit-event-repository.ts",
    surface:
      "DrizzleAuditEventRepository.appendPublicationPublishedInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The closed publication.published event is appended through the caller's lock-ordered PostgreSQL transaction with a Tenant chain sequence, external key-provider signature, and no separate commit path.",
    requiredNegativeTestIds: ["audit.persistence"],
    operation:
      "DrizzleAuditEventRepository.appendPublicationPublishedInTransaction",
  },
  {
    id: "audit.repository.sports-append",
    category: "repository",
    implementationPath: "src/server/repositories/audit-event-repository.ts",
    surface:
      "DrizzleAuditEventRepository.appendSportsMutationInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Sports create/change/deactivate events use the caller's transaction, the Tenant-local immutable audit chain, and a closed event/resource vocabulary.",
    requiredNegativeTestIds: ["audit.persistence"],
    operation:
      "DrizzleAuditEventRepository.appendSportsMutationInTransaction",
  },
  {
    id: "sports.repository.sport-create",
    category: "repository",
    implementationPath: "src/server/repositories/sport-repository.ts",
    surface: "DrizzleSportRepository.createSportInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Sport creation accepts an explicit Tenant and caller transaction only.",
    requiredNegativeTestIds: ["sports.persistence"],
    operation: "DrizzleSportRepository.createSportInTransaction",
  },
  {
    id: "sports.repository.sport-direct",
    category: "repository",
    implementationPath: "src/server/repositories/sport-repository.ts",
    surface: "DrizzleSportRepository.findSportByIdForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Sport lookup requires both Tenant and Sport identifiers before SQL.",
    requiredNegativeTestIds: ["sports.persistence"],
    operation: "DrizzleSportRepository.findSportByIdForTenant",
  },
  {
    id: "sports.repository.sport-list",
    category: "repository",
    implementationPath: "src/server/repositories/sport-repository.ts",
    surface: "DrizzleSportRepository.listSportsForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Sport collection reads are explicitly Tenant-bound, ordered, and bounded.",
    requiredNegativeTestIds: ["sports.persistence"],
    operation: "DrizzleSportRepository.listSportsForTenant",
  },
  {
    id: "sports.repository.sport-update",
    category: "repository",
    implementationPath: "src/server/repositories/sport-repository.ts",
    surface: "DrizzleSportRepository.updateSportInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Sport edits lock the exact Tenant-owned row and require the expected version.",
    requiredNegativeTestIds: ["sports.persistence"],
    operation: "DrizzleSportRepository.updateSportInTransaction",
  },
  {
    id: "sports.repository.sport-deactivate",
    category: "repository",
    implementationPath: "src/server/repositories/sport-repository.ts",
    surface: "DrizzleSportRepository.deactivateSportInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Sport deactivation is the only terminal mutation and never deletes the row.",
    requiredNegativeTestIds: ["sports.persistence"],
    operation: "DrizzleSportRepository.deactivateSportInTransaction",
  },
  {
    id: "sports.repository.competition-create",
    category: "repository",
    implementationPath: "src/server/repositories/competition-repository.ts",
    surface: "DrizzleCompetitionRepository.createCompetitionInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Competition creation locks active same-Tenant Sport and Campus rows before insert.",
    requiredNegativeTestIds: ["competition.persistence"],
    operation:
      "DrizzleCompetitionRepository.createCompetitionInTransaction",
  },
  {
    id: "sports.repository.competition-direct",
    category: "repository",
    implementationPath: "src/server/repositories/competition-repository.ts",
    surface: "DrizzleCompetitionRepository.findCompetitionByIdForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Competition lookup requires both Tenant and Competition identifiers before SQL.",
    requiredNegativeTestIds: ["competition.persistence"],
    operation:
      "DrizzleCompetitionRepository.findCompetitionByIdForTenant",
  },
  {
    id: "sports.repository.competition-list",
    category: "repository",
    implementationPath: "src/server/repositories/competition-repository.ts",
    surface: "DrizzleCompetitionRepository.listCompetitionsForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Competition collection reads bind the Tenant and optional same-Tenant relation filters with a bounded order.",
    requiredNegativeTestIds: ["competition.persistence"],
    operation:
      "DrizzleCompetitionRepository.listCompetitionsForTenant",
  },
  {
    id: "sports.repository.competition-update",
    category: "repository",
    implementationPath: "src/server/repositories/competition-repository.ts",
    surface: "DrizzleCompetitionRepository.updateCompetitionInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Competition edits lock the exact row and validate active same-Tenant Sport and Campus relations.",
    requiredNegativeTestIds: ["competition.persistence"],
    operation:
      "DrizzleCompetitionRepository.updateCompetitionInTransaction",
  },
  {
    id: "sports.repository.competition-deactivate",
    category: "repository",
    implementationPath: "src/server/repositories/competition-repository.ts",
    surface:
      "DrizzleCompetitionRepository.deactivateCompetitionInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Competition deactivation is a versioned status transition without delete.",
    requiredNegativeTestIds: ["competition.persistence"],
    operation:
      "DrizzleCompetitionRepository.deactivateCompetitionInTransaction",
  },
  {
    id: "sports.repository.team-create",
    category: "repository",
    implementationPath: "src/server/repositories/team-repository.ts",
    surface: "DrizzleTeamRepository.createTeamInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Team creation locks an active same-Tenant Sport before insert.",
    requiredNegativeTestIds: ["team.persistence"],
    operation: "DrizzleTeamRepository.createTeamInTransaction",
  },
  {
    id: "sports.repository.team-direct",
    category: "repository",
    implementationPath: "src/server/repositories/team-repository.ts",
    surface: "DrizzleTeamRepository.findTeamByIdForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Team lookup requires both Tenant and Team identifiers before SQL.",
    requiredNegativeTestIds: ["team.persistence"],
    operation: "DrizzleTeamRepository.findTeamByIdForTenant",
  },
  {
    id: "sports.repository.team-list",
    category: "repository",
    implementationPath: "src/server/repositories/team-repository.ts",
    surface: "DrizzleTeamRepository.listTeamsForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Team collection reads bind the Tenant and optional Sport filter with a bounded order.",
    requiredNegativeTestIds: ["team.persistence"],
    operation: "DrizzleTeamRepository.listTeamsForTenant",
  },
  {
    id: "sports.repository.team-update",
    category: "repository",
    implementationPath: "src/server/repositories/team-repository.ts",
    surface: "DrizzleTeamRepository.updateTeamInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Team edits lock the exact row, require expected version, and validate the active same-Tenant Sport.",
    requiredNegativeTestIds: ["team.persistence"],
    operation: "DrizzleTeamRepository.updateTeamInTransaction",
  },
  {
    id: "sports.repository.team-deactivate",
    category: "repository",
    implementationPath: "src/server/repositories/team-repository.ts",
    surface: "DrizzleTeamRepository.deactivateTeamInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Team deactivation is a versioned status transition without delete.",
    requiredNegativeTestIds: ["team.persistence"],
    operation: "DrizzleTeamRepository.deactivateTeamInTransaction",
  },
  {
    id: "audit.repository.direct",
    category: "repository",
    implementationPath: "src/server/repositories/audit-event-repository.ts",
    surface: "DrizzleAuditEventRepository.findAuditEventByIdForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Audit lookup binds both Tenant and event identifiers before hydration and never exposes a cross-Tenant row.",
    requiredNegativeTestIds: ["audit.persistence"],
    operation: "DrizzleAuditEventRepository.findAuditEventByIdForTenant",
  },
  {
    id: "audit.repository.collection",
    category: "repository",
    implementationPath: "src/server/repositories/audit-event-repository.ts",
    surface: "DrizzleAuditEventRepository.listAuditEventsForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Audit collection reads are bounded, ordered by the Tenant-local sequence, and constrained by the explicit Tenant predicate.",
    requiredNegativeTestIds: ["audit.persistence"],
    operation: "DrizzleAuditEventRepository.listAuditEventsForTenant",
  },
  {
    id: "audit.repository.verify",
    category: "repository",
    implementationPath: "src/server/repositories/audit-event-repository.ts",
    surface: "DrizzleAuditEventRepository.verifyAuditChainForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Chain verification consumes only the bounded Tenant-scoped event stream and fails closed on malformed or unverifiable integrity state.",
    requiredNegativeTestIds: ["audit.persistence"],
    operation: "DrizzleAuditEventRepository.verifyAuditChainForTenant",
  },
  {
    id: "publication.repository.direct",
    category: "repository",
    implementationPath: "src/server/repositories/publication-repository.ts",
    surface: "DrizzlePublicationRepository.findPublicationByIdForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "SQL requires tenant_id and Publication id before hydration.",
    requiredNegativeTestIds: ["publication.direct"],
    operation: "DrizzlePublicationRepository.findPublicationByIdForTenant",
  },
  {
    id: "publication.repository.collection",
    category: "repository",
    implementationPath: "src/server/repositories/publication-repository.ts",
    surface: "DrizzlePublicationRepository.listPublicationCandidatesForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "SQL requires tenant_id, surface lifecycle predicates, and keyset ordering without OFFSET.",
    requiredNegativeTestIds: ["publication.collection"],
    operation: "DrizzlePublicationRepository.listPublicationCandidatesForTenant",
  },
  {
    id: "publication.repository.audience-definition",
    category: "repository",
    implementationPath: "src/server/repositories/publication-repository.ts",
    surface:
      "DrizzlePublicationRepository.findPublicationAudienceDefinitionForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Publication and criterion reads require the same explicit Tenant and Publication identifiers; malformed and foreign rows fail closed.",
    requiredNegativeTestIds: ["publication.audience-definition"],
    operation:
      "DrizzlePublicationRepository.findPublicationAudienceDefinitionForTenant",
  },
  {
    id: "publication.repository.audience-definition-batch",
    category: "repository",
    implementationPath: "src/server/repositories/publication-repository.ts",
    surface:
      "DrizzlePublicationRepository.findPublicationAudienceDefinitionsForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "A bounded set-based Publication and criteria read requires the same explicit Tenant predicate; invalid, foreign, missing, or malformed definitions are omitted.",
    requiredNegativeTestIds: ["publication.audience-definition-batch"],
    operation:
      "DrizzlePublicationRepository.findPublicationAudienceDefinitionsForTenant",
  },
  {
    id: "publication.repository.audience-replacement",
    category: "repository",
    implementationPath: "src/server/repositories/publication-repository.ts",
    surface:
      "DrizzlePublicationRepository.replaceDraftPublicationAudienceForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "A row-locked Tenant-bound Publication transaction validates targets before Tenant-scoped mode and criterion replacement.",
    requiredNegativeTestIds: ["publication.audience-replacement"],
    operation:
      "DrizzlePublicationRepository.replaceDraftPublicationAudienceForTenant",
  },
  {
    id: "publication.repository.audience-target-validity",
    category: "repository",
    implementationPath: "src/server/repositories/publication-repository.ts",
    surface:
      "DrizzlePublicationRepository.arePublicationAudienceTargetsCurrentlyValidForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Current hierarchy and academic-year configuration are checked through the same Tenant-bound canonical audience definition.",
    requiredNegativeTestIds: ["publication.audience-target-validity"],
    operation:
      "DrizzlePublicationRepository.arePublicationAudienceTargetsCurrentlyValidForTenant",
  },
  {
    id: "publication.repository.audience-count",
    category: "repository",
    implementationPath: "src/server/repositories/publication-repository.ts",
    surface:
      "DrizzlePublicationRepository.countPublicationAudienceMembershipsForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The scalar aggregate is constrained by the Tenant-bound Publication definition and Membership tenant_id; no identity fields are selected.",
    requiredNegativeTestIds: ["publication.audience-count"],
    operation:
      "DrizzlePublicationRepository.countPublicationAudienceMembershipsForTenant",
  },
  {
    id: "publication.repository.audience-readiness-snapshot",
    category: "repository",
    implementationPath: "src/server/repositories/publication-repository.ts",
    surface:
      "DrizzlePublicationRepository.readPublicationAudienceReadinessSnapshotForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "A single Tenant-bound PostgreSQL transaction locks the exact Publication and reads its canonical criteria, target validity, and scalar Membership count through the same transaction handle.",
    requiredNegativeTestIds: ["publication.audience-atomic"],
    operation:
      "DrizzlePublicationRepository.readPublicationAudienceReadinessSnapshotForTenant",
  },
  {
    id: "publication.repository.audience-confirmation-atomic",
    category: "repository",
    implementationPath: "src/server/repositories/publication-repository.ts",
    surface:
      "DrizzlePublicationRepository.validatePublicationAudienceConfirmationAtomicallyForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Confirmation locks the exact Tenant-bound Publication and compares expected version, target validity, and scalar count before the transaction releases the consistent snapshot.",
    requiredNegativeTestIds: ["publication.audience-atomic"],
    operation:
      "DrizzlePublicationRepository.validatePublicationAudienceConfirmationAtomicallyForTenant",
  },
  {
    id: "publication.audience-readiness",
    category: "application_service",
    implementationPath: "src/application/content/publication-audience-readiness.ts",
    surface: "getPublicationAudienceReadinessForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Readiness is calculated only from a Tenant-bound Publication, canonical audience definition, current target validity, and scalar Membership count.",
    requiredNegativeTestIds: ["publication.audience-readiness"],
    operation: "getPublicationAudienceReadinessForTenant",
  },
  {
    id: "publication.audience-confirmation",
    category: "application_service",
    implementationPath: "src/application/content/publication-audience-readiness.ts",
    surface: "validatePublicationAudienceConfirmationForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Confirmation re-reads current readiness and accepts only the expected version and exact scalar estimate.",
    requiredNegativeTestIds: ["publication.audience-confirmation"],
    operation: "validatePublicationAudienceConfirmationForTenant",
  },
  {
    id: "publication.direct-read",
    category: "application_service",
    implementationPath: "src/application/content/read-publication.ts",
    surface: "ReadPublicationService.getPublicationForRead",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Viewer and trusted Tenant facts bind before lookup; hydrated denials normalize to NOT_FOUND.",
    requiredNegativeTestIds: ["publication.direct"],
    operation: "ReadPublicationService.getPublicationForRead",
  },
  {
    id: "publication.collection",
    category: "application_service",
    implementationPath: "src/application/content/list-publications.ts",
    surface: "ListPublicationsService.listPublications ACTIVE/ARCHIVE",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Collection input binds viewer and Tenant before bounded tenant-scoped keyset reads for both surfaces.",
    requiredNegativeTestIds: ["publication.collection"],
    operation: "ListPublicationsService.listPublications",
  },
  {
    id: "home.service",
    category: "application_service",
    implementationPath: "src/application/content/campus-home.ts",
    surface: "CampusHomeService.getFeed/getDetail",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The Home adapter forwards only the trusted RequestContext Tenant and Membership facts into the canonical ACTIVE collection and direct-read services, then maps only authorized Publication fields.",
    requiredNegativeTestIds: ["home.collection"],
  },
  {
    id: "home.service.feed",
    category: "application_service",
    implementationPath: "src/application/content/campus-home.ts",
    surface: "CampusHomeService.getFeed",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Home collection requests are fixed to ACTIVE and the trusted Tenant; denial and malformed cursor results are reduced to an unavailable state without exposing hidden-row metadata.",
    requiredNegativeTestIds: ["home.collection"],
    operation: "CampusHomeService.getFeed",
  },
  {
    id: "home.service.detail",
    category: "application_service",
    implementationPath: "src/application/content/campus-home.ts",
    surface: "CampusHomeService.getDetail",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Every detail request reuses the trusted Tenant and viewer while the canonical direct-read service reauthorizes the exact Publication before mapping it.",
    requiredNegativeTestIds: ["home.detail"],
    operation: "CampusHomeService.getDetail",
  },
  {
    id: "home.service.factory",
    category: "application_service",
    implementationPath: "src/server/home/create-campus-home-service.ts",
    surface: "createCampusHomeService",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The server-only factory composes existing Tenant-bound repositories, exposure seam, and persisted audience resolvers. Only exact local revision-fixture archived candidates consult an existing scoped metadata-only retract marker, fail closed on inconsistency, preserve ordinary history; list/detail use the same seam.",
    requiredNegativeTestIds: ["home.collection", "publication.retract"],
    operation: "createCampusHomeService",
  },
  {
    id: "home.route",
    category: "route",
    implementationPath: "src/app/(student)/page.tsx",
    surface: "GET /",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The Server Component accepts no browser authority, requires a server-produced trusted context, and delegates collection authorization to CampusHomeService.",
    requiredNegativeTestIds: ["home.collection"],
    operation: "default",
  },
  {
    id: "home.metadata.route",
    category: "route",
    implementationPath: "src/app/(student)/page.tsx",
    surface: "generateMetadata /",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Dynamic Home metadata validates cursor syntax before resolving the trusted Tenant context; unresolved, denied, or failed reads return the fixed generic title without exposing query or resource values.",
    requiredNegativeTestIds: ["home.collection"],
    operation: "generateMetadata",
  },
  {
    id: "home.detail.route",
    category: "route",
    implementationPath: "src/app/(student)/publications/[publicationId]/page.tsx",
    surface: "GET /publications/:publicationId",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The Server Component accepts no browser authority and independently reauthorizes the exact Tenant-bound Publication, including separately admitted fictional hosted read-only context; denied or missing resources render the safe not-found path. Hosted report controls remain withheld.",
    requiredNegativeTestIds: ["home.detail"],
    operation: "default",
  },
  {
    id: "home.detail.metadata.route",
    category: "route",
    implementationPath: "src/app/(student)/publications/[publicationId]/page.tsx",
    surface: "generateMetadata /publications/:publicationId",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Dynamic Publication metadata resolves the trusted Tenant context (including separately admitted fictional hosted read-only context) and valid Publication ID before the Tenant-bound detail read; denied, missing, malformed, or failed reads return the fixed generic title without exposing resource values.",
    requiredNegativeTestIds: ["home.detail"],
    operation: "generateMetadata",
  },
  {
    id: "home.detail.layout.route",
    category: "route",
    implementationPath:
      "src/app/(student)/publications/[publicationId]/layout.tsx",
    surface: "Publication detail layout",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The Publication layout renders only its children and exports static metadata from local content without resource lookup or browser authority.",
    requiredNegativeTestIds: ["home.detail"],
    operation: "default",
  },
  {
    id: "home.detail.not-found.route",
    category: "route",
    implementationPath:
      "src/app/(student)/publications/[publicationId]/not-found.tsx",
    surface: "Publication unavailable state",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The Publication not-found boundary renders a fixed generic unavailable view with a Campus Home link and reads no Tenant, Publication, cursor, or error data.",
    requiredNegativeTestIds: ["home.detail"],
    operation: "default",
  },
    {
      "id": "fresh-list-json.repository",
      "category": "repository",
      "implementationPath": "src/server/repositories/fresh-list-json.ts",
      "surface": "Explicit scoped read-only metadata projection transport",
      "tenantScope": "TENANT_SCOPED",
      "isolationStrategy": "Only server-owned caller scope predicates and explicit projected columns/order enter a current SQL aggregate; no DB execution, authorization decision, caching or tenant identity inference in the helper. Canonical caller validates scope and returned history/audience before exposing records.",
      "requiredNegativeTestIds": [
        "events.collection",
        "publication.audience-definition-batch"
      ]
    },
    {
      "id": "fresh-list-json-aggregate.repository",
      "category": "repository",
      "implementationPath": "src/server/repositories/fresh-list-json.ts",
      "surface": "orderedScopedRowsJson",
      "tenantScope": "TENANT_SCOPED",
      "isolationStrategy": "Constructs parameterized, deterministic SQL for the caller's exact candidate and Tenant predicates. Does not execute or widen the read.",
      "requiredNegativeTestIds": [
        "events.collection",
        "publication.audience-definition-batch"
      ],
      "operation": "orderedScopedRowsJson"
    },
    {
      "id": "fresh-list-json-decode.repository",
      "category": "repository",
      "implementationPath": "src/server/repositories/fresh-list-json.ts",
      "surface": "decodeScopedJsonRows",
      "tenantScope": "TENANT_SCOPED",
      "isolationStrategy": "Decodes only the exact declared projection and timestamps; malformed shape fails closed, no authority, storage, I/O or tenant inference.",
      "requiredNegativeTestIds": [
        "events.collection",
        "publication.audience-definition-batch"
      ],
      "operation": "decodeScopedJsonRows"
    },
  {
    id: "student.presentation.layout.route",
    category: "route",
    implementationPath: "src/app/(student)/layout.tsx",
    surface: "Persistent neutral student route layout",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Public-only generic brand and two current-context navigation destinations outside Suspense, hidden on settled pages; renders children unchanged and contains no previous user, tenant, session, permission, data lookup or authority. Each destination and action revalidates current context independently.",
    requiredNegativeTestIds: ["home.collection", "events.student-routes"],
    operation: "default",
  },
  {
    id: "home.loading.route",
    category: "route",
    implementationPath: "src/app/(student)/loading.tsx",
    surface: "Home loading state",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The loading shell contains no resource data or authority and is attached only to the governed Tenant Home route segment.",
    requiredNegativeTestIds: ["home.collection"],
    operation: "default",
  },
  {
    id: "publication.create",
    category: "application_service",
    implementationPath: "src/application/content/create-publication.ts",
    surface: "CreatePublicationService.createPublication",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Trusted context and requested Tenant must match before preflight authorization; the authoritative capability check and Tenant-scoped Publication INSERT then share the atomic PostgreSQL gateway transaction.",
    requiredNegativeTestIds: ["publication.create"],
    operation: "CreatePublicationService.createPublication",
  },
  {
    id: "publication.edit",
    category: "application_service",
    implementationPath: "src/application/content/edit-publication-draft.ts",
    surface: "EditPublicationDraftService.editPublicationDraft",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Trusted context and requested Tenant bind before publication.edit preflight; the atomic gateway rechecks current authority and the exact draft Publication before mutation.",
    requiredNegativeTestIds: ["publication.edit"],
    operation: "EditPublicationDraftService.editPublicationDraft",
  },
  {
    id: "publication.publish",
    category: "application_service",
    implementationPath: "src/application/content/publish-publication.ts",
    surface: "PublishPublicationService.publishPublication",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Trusted context and requested Tenant must match before publication.publish preflight; only the atomic gateway may return a published Publication after exact version and audience confirmation succeed.",
    requiredNegativeTestIds: ["publication.publish"],
    operation: "PublishPublicationService.publishPublication",
  },
  {
    id: "sports.authorized-management",
    category: "application_service",
    implementationPath:
      "src/server/authorization/postgres-authorized-sports.ts",
    surface: "PostgresAuthorizedSportsManagementExecutor",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Every Sports mutation rechecks sport.manage, the exact Tenant authority rows, and actual database audit privileges in the same transaction before appending one immutable audit event.",
    requiredNegativeTestIds: ["sports.authorization"],
  },
  {
    id: "sports.authorized-create-sport",
    category: "application_service",
    implementationPath:
      "src/server/authorization/postgres-authorized-sports.ts",
    surface: "PostgresAuthorizedSportsManagementExecutor.createSport",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Sport creation is Tenant-bound, capability-gated, and audit-atomic.",
    requiredNegativeTestIds: ["sports.authorization"],
    operation:
      "PostgresAuthorizedSportsManagementExecutor.createSport",
  },
  {
    id: "sports.authorized-update-sport",
    category: "application_service",
    implementationPath:
      "src/server/authorization/postgres-authorized-sports.ts",
    surface: "PostgresAuthorizedSportsManagementExecutor.updateSport",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Sport edits use expected-version concurrency and append a same-transaction audit event.",
    requiredNegativeTestIds: ["sports.authorization"],
    operation:
      "PostgresAuthorizedSportsManagementExecutor.updateSport",
  },
  {
    id: "sports.authorized-deactivate-sport",
    category: "application_service",
    implementationPath:
      "src/server/authorization/postgres-authorized-sports.ts",
    surface: "PostgresAuthorizedSportsManagementExecutor.deactivateSport",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Sport deactivation is a versioned status transition; no hard-delete operation exists.",
    requiredNegativeTestIds: ["sports.authorization"],
    operation:
      "PostgresAuthorizedSportsManagementExecutor.deactivateSport",
  },
  {
    id: "sports.authorized-create-competition",
    category: "application_service",
    implementationPath:
      "src/server/authorization/postgres-authorized-sports.ts",
    surface: "PostgresAuthorizedSportsManagementExecutor.createCompetition",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Competition creation requires active same-Tenant Sport and Campus rows and an atomic audit append.",
    requiredNegativeTestIds: ["sports.authorization"],
    operation:
      "PostgresAuthorizedSportsManagementExecutor.createCompetition",
  },
  {
    id: "sports.authorized-update-competition",
    category: "application_service",
    implementationPath:
      "src/server/authorization/postgres-authorized-sports.ts",
    surface: "PostgresAuthorizedSportsManagementExecutor.updateCompetition",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Competition edits lock and validate same-Tenant Sport/Campus relationships under expected-version concurrency.",
    requiredNegativeTestIds: ["sports.authorization"],
    operation:
      "PostgresAuthorizedSportsManagementExecutor.updateCompetition",
  },
  {
    id: "sports.authorized-deactivate-competition",
    category: "application_service",
    implementationPath:
      "src/server/authorization/postgres-authorized-sports.ts",
    surface: "PostgresAuthorizedSportsManagementExecutor.deactivateCompetition",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Competition deactivation is a versioned status transition without hard deletion.",
    requiredNegativeTestIds: ["sports.authorization"],
    operation:
      "PostgresAuthorizedSportsManagementExecutor.deactivateCompetition",
  },
  {
    id: "sports.authorized-create-team",
    category: "application_service",
    implementationPath:
      "src/server/authorization/postgres-authorized-sports.ts",
    surface: "PostgresAuthorizedSportsManagementExecutor.createTeam",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Team creation requires an active same-Tenant Sport and appends its audit event in the mutation transaction.",
    requiredNegativeTestIds: ["sports.authorization"],
    operation:
      "PostgresAuthorizedSportsManagementExecutor.createTeam",
  },
  {
    id: "sports.authorized-update-team",
    category: "application_service",
    implementationPath:
      "src/server/authorization/postgres-authorized-sports.ts",
    surface: "PostgresAuthorizedSportsManagementExecutor.updateTeam",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Team edits are explicit-Tenant and expected-version guarded with same-Tenant Sport validation.",
    requiredNegativeTestIds: ["sports.authorization"],
    operation:
      "PostgresAuthorizedSportsManagementExecutor.updateTeam",
  },
  {
    id: "sports.authorized-deactivate-team",
    category: "application_service",
    implementationPath:
      "src/server/authorization/postgres-authorized-sports.ts",
    surface: "PostgresAuthorizedSportsManagementExecutor.deactivateTeam",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Team deactivation is a versioned status transition without hard deletion.",
    requiredNegativeTestIds: ["sports.authorization"],
    operation:
      "PostgresAuthorizedSportsManagementExecutor.deactivateTeam",
  },
  {
    id: "sports.management",
    category: "application_service",
    implementationPath: "src/application/sports/manage-sports.ts",
    surface: "SportsManagementService",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Management commands accept only a server-produced trusted context, an equal requested Tenant, narrow validated fields, and the exact sport.manage capability.",
    requiredNegativeTestIds: ["sports.management"],
  },
  {
    id: "sports.management.create-sport",
    category: "application_service",
    implementationPath: "src/application/sports/manage-sports.ts",
    surface: "SportsManagementService.createSport",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Sport creation rejects malformed or cross-Tenant commands before authorization or repository access.",
    requiredNegativeTestIds: ["sports.management"],
    operation: "SportsManagementService.createSport",
  },
  {
    id: "sports.management.edit-sport",
    category: "application_service",
    implementationPath: "src/application/sports/manage-sports.ts",
    surface: "SportsManagementService.editSport",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Sport edits require exact Tenant scope and explicit expected-version input.",
    requiredNegativeTestIds: ["sports.management"],
    operation: "SportsManagementService.editSport",
  },
  {
    id: "sports.management.deactivate-sport",
    category: "application_service",
    implementationPath: "src/application/sports/manage-sports.ts",
    surface: "SportsManagementService.deactivateSport",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Sport deactivation requires exact Tenant scope and expected version.",
    requiredNegativeTestIds: ["sports.management"],
    operation: "SportsManagementService.deactivateSport",
  },
  {
    id: "sports.management.list-sports",
    category: "application_service",
    implementationPath: "src/application/sports/manage-sports.ts",
    surface: "SportsManagementService.listSports",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Sport lists are capability-gated, Tenant-bound, status-filtered, and bounded.",
    requiredNegativeTestIds: ["sports.management"],
    operation: "SportsManagementService.listSports",
  },
  {
    id: "sports.management.create-competition",
    category: "application_service",
    implementationPath: "src/application/sports/manage-sports.ts",
    surface: "SportsManagementService.createCompetition",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Competition creation requires explicit same-Tenant scope and closed table-mode input.",
    requiredNegativeTestIds: ["sports.management"],
    operation: "SportsManagementService.createCompetition",
  },
  {
    id: "sports.management.edit-competition",
    category: "application_service",
    implementationPath: "src/application/sports/manage-sports.ts",
    surface: "SportsManagementService.editCompetition",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Competition edits require exact Tenant scope, same-Tenant relation identifiers, and expected version.",
    requiredNegativeTestIds: ["sports.management"],
    operation: "SportsManagementService.editCompetition",
  },
  {
    id: "sports.management.deactivate-competition",
    category: "application_service",
    implementationPath: "src/application/sports/manage-sports.ts",
    surface: "SportsManagementService.deactivateCompetition",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Competition deactivation requires exact Tenant scope and expected version.",
    requiredNegativeTestIds: ["sports.management"],
    operation: "SportsManagementService.deactivateCompetition",
  },
  {
    id: "sports.management.list-competitions",
    category: "application_service",
    implementationPath: "src/application/sports/manage-sports.ts",
    surface: "SportsManagementService.listCompetitions",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Competition lists are capability-gated, explicitly Tenant-bound, optionally relation-filtered, and bounded.",
    requiredNegativeTestIds: ["sports.management"],
    operation: "SportsManagementService.listCompetitions",
  },
  {
    id: "sports.management.create-team",
    category: "application_service",
    implementationPath: "src/application/sports/manage-sports.ts",
    surface: "SportsManagementService.createTeam",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Team creation requires explicit same-Tenant scope and one Sport relation.",
    requiredNegativeTestIds: ["sports.management"],
    operation: "SportsManagementService.createTeam",
  },
  {
    id: "sports.management.edit-team",
    category: "application_service",
    implementationPath: "src/application/sports/manage-sports.ts",
    surface: "SportsManagementService.editTeam",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Team edits require exact Tenant scope, one same-Tenant Sport relation, and expected version.",
    requiredNegativeTestIds: ["sports.management"],
    operation: "SportsManagementService.editTeam",
  },
  {
    id: "sports.management.deactivate-team",
    category: "application_service",
    implementationPath: "src/application/sports/manage-sports.ts",
    surface: "SportsManagementService.deactivateTeam",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Team deactivation requires exact Tenant scope and expected version.",
    requiredNegativeTestIds: ["sports.management"],
    operation: "SportsManagementService.deactivateTeam",
  },
  {
    id: "sports.management.list-teams",
    category: "application_service",
    implementationPath: "src/application/sports/manage-sports.ts",
    surface: "SportsManagementService.listTeams",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Team lists are capability-gated, explicitly Tenant-bound, optionally Sport-filtered, and bounded.",
    requiredNegativeTestIds: ["sports.management"],
    operation: "SportsManagementService.listTeams",
  },
  {
    id: "sports.publisher-route",
    category: "route",
    implementationPath: "src/app/(publisher)/sports/page.tsx",
    surface: "GET /sports",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The Publisher Server Component renders only the unavailable state until a future server-produced trusted context exists; it accepts no browser authority.",
    requiredNegativeTestIds: ["sports.management"],
    operation: "default",
  },
  {
    id: "fixtures.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/sports.ts",
    surface: "fixtures",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Fixture rows are Tenant-owned and bind Competition, Campus, home Team, and away Team through same-Tenant composite foreign keys.",
    requiredNegativeTestIds: ["fixtures.persistence"],
    databaseObjectName: "fixtures",
    operation: "table:fixtures",
  },
  {
    id: "fixtures.repository",
    category: "repository",
    implementationPath: "src/server/repositories/fixture-repository.ts",
    surface: "DrizzleFixtureRepository",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Fixture direct and collection reads require an explicit Tenant; mutations lock dependencies in a deterministic order and require expected versions.",
    requiredNegativeTestIds: ["fixtures.persistence"],
  },
  {
    id: "fixtures.repository.create",
    category: "repository",
    implementationPath: "src/server/repositories/fixture-repository.ts",
    surface: "DrizzleFixtureRepository.createFixtureInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Fixture creation validates active same-Tenant Competition/Campus/Team rows and Sport consistency before insert.",
    requiredNegativeTestIds: ["fixtures.persistence"],
    operation: "DrizzleFixtureRepository.createFixtureInTransaction",
  },
  {
    id: "fixtures.repository.direct",
    category: "repository",
    implementationPath: "src/server/repositories/fixture-repository.ts",
    surface: "DrizzleFixtureRepository.findFixtureByIdForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Fixture lookup requires both Tenant and Fixture identifiers.",
    requiredNegativeTestIds: ["fixtures.persistence"],
    operation: "DrizzleFixtureRepository.findFixtureByIdForTenant",
  },
  {
    id: "fixtures.repository.list",
    category: "repository",
    implementationPath: "src/server/repositories/fixture-repository.ts",
    surface: "DrizzleFixtureRepository.listFixturesForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Fixture lists bind the Tenant before joined relation filters and enforce bounded stable ordering.",
    requiredNegativeTestIds: ["fixtures.persistence"],
    operation: "DrizzleFixtureRepository.listFixturesForTenant",
  },
  {
    id: "fixtures.repository.student-page",
    category: "repository",
    implementationPath: "src/server/repositories/fixture-repository.ts",
    surface: "DrizzleFixtureRepository.listStudentFixturePageForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Student fixture pages resolve versioned boundaries through the same joined Tenant and filter predicates, then compare the stored start-time and ID tuple in a read-only repeatable-read snapshot.",
    requiredNegativeTestIds: ["fixtures.student-page.persistence"],
    operation: "DrizzleFixtureRepository.listStudentFixturePageForTenant",
  },
  {
    id: "fixtures.repository.update",
    category: "repository",
    implementationPath: "src/server/repositories/fixture-repository.ts",
    surface: "DrizzleFixtureRepository.updateFixtureInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Fixture edits lock the exact Tenant row and require the expected version.",
    requiredNegativeTestIds: ["fixtures.persistence"],
    operation: "DrizzleFixtureRepository.updateFixtureInTransaction",
  },
  {
    id: "fixtures.repository.postpone",
    category: "repository",
    implementationPath: "src/server/repositories/fixture-repository.ts",
    surface: "DrizzleFixtureRepository.postponeFixtureInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Postponement is a versioned state transition from scheduled to postponed.",
    requiredNegativeTestIds: ["fixtures.persistence"],
    operation: "DrizzleFixtureRepository.postponeFixtureInTransaction",
  },
  {
    id: "fixtures.repository.cancel",
    category: "repository",
    implementationPath: "src/server/repositories/fixture-repository.ts",
    surface: "DrizzleFixtureRepository.cancelFixtureInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Cancellation is a versioned terminal transition with a reason.",
    requiredNegativeTestIds: ["fixtures.persistence"],
    operation: "DrizzleFixtureRepository.cancelFixtureInTransaction",
  },
  {
    id: "fixtures.repository.complete",
    category: "repository",
    implementationPath: "src/server/repositories/fixture-repository.ts",
    surface: "DrizzleFixtureRepository.completeFixtureInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Completion is a versioned terminal transition and does not create Result data.",
    requiredNegativeTestIds: ["fixtures.persistence"],
    operation: "DrizzleFixtureRepository.completeFixtureInTransaction",
  },
  {
    id: "fixtures.repository.abandon",
    category: "repository",
    implementationPath: "src/server/repositories/fixture-repository.ts",
    surface: "DrizzleFixtureRepository.abandonFixtureInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Abandonment is a versioned terminal transition with a reason.",
    requiredNegativeTestIds: ["fixtures.persistence"],
    operation: "DrizzleFixtureRepository.abandonFixtureInTransaction",
  },
  {
    id: "fixtures.audit-append",
    category: "repository",
    implementationPath: "src/server/repositories/audit-event-repository.ts",
    surface: "DrizzleAuditEventRepository.appendFixtureMutationInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Fixture lifecycle events append to the same immutable Tenant audit transaction.",
    requiredNegativeTestIds: ["audit.persistence"],
    operation: "DrizzleAuditEventRepository.appendFixtureMutationInTransaction",
  },
  {
    id: "fixtures.authorized-management",
    category: "application_service",
    implementationPath: "src/server/authorization/postgres-authorized-sports.ts",
    surface: "PostgresAuthorizedSportsManagementExecutor Fixture mutations",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Fixture mutations reuse the atomic sport.manage authority, runtime database boundary, and immutable audit append.",
    requiredNegativeTestIds: ["fixtures.authorization"],
  },
  ...([
    ["createFixture", "create"],
    ["updateFixture", "update"],
    ["postponeFixture", "postpone"],
    ["cancelFixture", "cancel"],
    ["completeFixture", "complete"],
    ["abandonFixture", "abandon"],
  ] as const).map(([operation, label]) => ({
    id: `fixtures.authorized-${label}`,
    category: "application_service" as const,
    implementationPath: "src/server/authorization/postgres-authorized-sports.ts",
    surface: `PostgresAuthorizedSportsManagementExecutor.${operation}`,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "Fixture mutation is capability-gated and audit-atomic under an explicit Tenant.",
    requiredNegativeTestIds: ["fixtures.authorization"],
    operation: `PostgresAuthorizedSportsManagementExecutor.${operation}`,
  })),
  {
    id: "fixtures.management",
    category: "application_service",
    implementationPath: "src/application/sports/manage-fixtures.ts",
    surface: "FixtureManagementService",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Publisher commands require trusted context, equal Tenant scope, narrow fields, and sport.manage.",
    requiredNegativeTestIds: ["fixtures.management"],
  },
  ...([
    ["createFixture", "create"],
    ["editFixture", "edit"],
    ["postponeFixture", "postpone"],
    ["cancelFixture", "cancel"],
    ["completeFixture", "complete"],
    ["abandonFixture", "abandon"],
    ["listFixtures", "list"],
  ] as const).map(([operation, label]) => ({
    id: `fixtures.management-${label}`,
    category: "application_service" as const,
    implementationPath: "src/application/sports/manage-fixtures.ts",
    surface: `FixtureManagementService.${operation}`,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "Fixture Publisher operation is trusted-context and Tenant-bound; list is bounded.",
    requiredNegativeTestIds: ["fixtures.management"],
    operation: `FixtureManagementService.${operation}`,
  })),
  {
    id: "fixtures.student-read",
    category: "application_service",
    implementationPath: "src/application/sports/list-fixtures.ts",
    surface: "ListFixturesService",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Student fixture reads require trusted member context, full-functionality Tenant state, and explicit Tenant-local filters.",
    requiredNegativeTestIds: ["fixtures.student-read"],
  },
  {
    id: "fixtures.student-read-operation",
    category: "application_service",
    implementationPath: "src/application/sports/list-fixtures.ts",
    surface: "ListFixturesService.listFixtures",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Fixture collection read is bounded and never accepts browser identity or internal IDs from the page.",
    requiredNegativeTestIds: ["fixtures.student-read"],
    operation: "ListFixturesService.listFixtures",
  },
  {
    id: "fixtures.student-page-operation",
    category: "application_service",
    implementationPath: "src/application/sports/list-fixtures.ts",
    surface: "ListFixturesService.listStudentFixturePage",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Student fixture pages require the resolved trusted member Tenant and reject malformed cursors before repository access.",
    requiredNegativeTestIds: ["fixtures.student-page.service"],
    operation: "ListFixturesService.listStudentFixturePage",
  },
  {
    id: "fixtures.student-route",
    category: "route",
    implementationPath: "src/app/(student)/sports/fixtures/page.tsx",
    surface: "GET /sports/fixtures",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "The student route resolves the selected verified context before evaluating Fixture persistence; the tenant query is only a consistency hint and filters remain untrusted.",
    requiredNegativeTestIds: ["fixtures.student-read"],
    operation: "default",
  },
  {
    id: "fixtures.publisher-route",
    category: "route",
    implementationPath: "src/app/(publisher)/publisher/sports/fixtures/page.tsx",
    surface: "GET /publisher/sports/fixtures",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "The Publisher route exposes no controls until a server-produced trusted context exists.",
    requiredNegativeTestIds: ["fixtures.management"],
    operation: "default",
  },
  {
    id: "results.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/sports.ts",
    surface: "results",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Result aggregates are Tenant-owned, one-per-completed-Fixture, and bind their Fixture through a same-Tenant composite foreign key.",
    requiredNegativeTestIds: ["results.persistence"],
    databaseObjectName: "results",
    operation: "table:results",
  },
  {
    id: "result-revisions.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/sports.ts",
    surface: "result_revisions",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Result revisions are Tenant-owned append-only rows bound to the Result and actor Membership through same-Tenant composite foreign keys.",
    requiredNegativeTestIds: ["result-revisions.persistence"],
    databaseObjectName: "result_revisions",
    operation: "table:result_revisions",
  },
  {
    id: "results.prepared-draft",
    category: "repository",
    implementationPath: "src/server/repositories/result-repository.ts",
    surface: "prepareResultDraftInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact Tenant-completed Fixture and same-Tenant Result row locks, rebind draft Fixture, version and lifecycle, one-use plan in same transaction only.",
    requiredNegativeTestIds: ["results.prepared-draft"],
    operation: "prepareResultDraftInTransaction",
  },
  {
    id: "results.authorized-prepared-draft",
    category: "application_service",
    implementationPath: "src/server/authorization/postgres-authorized-sports.ts",
    surface: "PostgresAuthorizedResultDraftExecutor",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Unexposed exact sport.manage/sports/result, transaction-local mandatory current MFA and enabled module, restricted audit guard, scoped resource preparation and existing A6 atomically.",
    requiredNegativeTestIds: ["results.authorized-prepared-draft"],
  },
  ...(["constructor", "saveDraft"] as const).map(operation => ({
    id: `results.authorized-prepared-draft.${operation}`,
    category: "application_service" as const,
    implementationPath: "src/server/authorization/postgres-authorized-sports.ts",
    surface: `PostgresAuthorizedResultDraftExecutor.${operation}`,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "No route or role provisioning; exact Tenant, actor/current session and draft-only scope; same transaction or rollback.",
    requiredNegativeTestIds: ["results.authorized-prepared-draft"],
    operation: `PostgresAuthorizedResultDraftExecutor.${operation}`,
  })),
  {
    id: "results.local-lifecycle-preparation",
    category: "repository",
    implementationPath: "src/server/repositories/result-repository.ts",
    surface: "prepareLocalResultLifecycleInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact completed Fixture and Result version/current immutable revision prepared with existing same-Tenant transaction and deterministic resource locks.",
    requiredNegativeTestIds: ["results.persistence", "results.prepared-draft"],
    operation: "prepareLocalResultLifecycleInTransaction",
  },
  ...(["constructor", "apply"] as const).map(operation => ({
    id: `results.authorized-local-lifecycle.${operation}`,
    category: "application_service" as const,
    implementationPath: "src/server/authorization/postgres-authorized-sports.ts",
    surface: `PostgresAuthorizedLocalResultLifecycleExecutor.${operation}`,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "Exact fictional fixture and existing same-Tenant sport.manage/sports/result, current MFA, prepared resource, default audit guard, ordinary lifecycle and typed A6 in one transaction.",
    requiredNegativeTestIds: ["results.authorized-prepared-draft", "results.persistence"],
    operation: `PostgresAuthorizedLocalResultLifecycleExecutor.${operation}`,
  })),
  {
    id: "results.repository",
    category: "repository",
    implementationPath: "src/server/repositories/result-repository.ts",
    surface: "DrizzleResultRepository",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Result reads require explicit Tenant scope; mutations lock the Fixture/Result deterministically and use expected versions.",
    requiredNegativeTestIds: ["results.persistence"],
  },
  ...([
    ["createResultInTransaction", "create"],
    ["findResultByIdForTenant", "direct"],
    ["listPublishedResultsForTenant", "list"],
    ["listManagedResultsForTenant", "management-list"],
    ["listResultRevisionsForTenant", "history"],
    ["updateDraftResultInTransaction", "update"],
    ["publishResultInTransaction", "publish"],
    ["correctResultInTransaction", "correct"],
  ] as const).map(([operation, label]) => ({
    id: `results.repository-${label}`,
    category: "repository" as const,
    implementationPath: "src/server/repositories/result-repository.ts",
    surface: `DrizzleResultRepository.${operation}`,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy:
      "Result operation is Tenant-bound, version-checked, and preserves the published revision history contract.",
    requiredNegativeTestIds: ["results.persistence"],
    operation: `DrizzleResultRepository.${operation}`,
  })),
  {
    id: "results.repository-history-page",
    category: "repository",
    implementationPath: "src/server/repositories/result-repository.ts",
    surface: "DrizzleResultRepository.listResultRevisionPageForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Correction history pages require a published Result under the supplied Tenant and Result ID, then apply both IDs and any exclusive revision boundary to the revision query.",
    requiredNegativeTestIds: ["results.history-page.persistence"],
    operation: "DrizzleResultRepository.listResultRevisionPageForTenant",
  },
  {
    id: "results.repository-student-page",
    category: "repository",
    implementationPath: "src/server/repositories/result-repository.ts",
    surface: "DrizzleResultRepository.listStudentResultPageForTenant",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Student Result pages validate versioned boundaries under the same published Tenant, current-revision and filter scope, then compare native updated_at and ID tuples in a read-only repeatable-read snapshot.",
    requiredNegativeTestIds: ["results.student-page.persistence"],
    operation: "DrizzleResultRepository.listStudentResultPageForTenant",
  },
  {
    id: "results.audit-append",
    category: "repository",
    implementationPath: "src/server/repositories/audit-event-repository.ts",
    surface: "DrizzleAuditEventRepository.appendResultMutationInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Result lifecycle events append to the same immutable Tenant audit chain and transaction as the Result mutation.",
    requiredNegativeTestIds: ["audit.persistence"],
    operation: "DrizzleAuditEventRepository.appendResultMutationInTransaction",
  },
  {
    id: "results.authorized-management",
    category: "application_service",
    implementationPath: "src/server/authorization/postgres-authorized-sports.ts",
    surface: "PostgresAuthorizedSportsManagementExecutor Result mutations",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Result mutations reuse sport.manage, fresh transaction authority, the runtime audit privilege boundary, and immutable audit append.",
    requiredNegativeTestIds: ["results.authorization"],
  },
  ...([
    ["createResult", "create"],
    ["updateResultDraft", "update"],
    ["publishResult", "publish"],
    ["correctResult", "correct"],
  ] as const).map(([operation, label]) => ({
    id: `results.authorized-${label}`,
    category: "application_service" as const,
    implementationPath: "src/server/authorization/postgres-authorized-sports.ts",
    surface: `PostgresAuthorizedSportsManagementExecutor.${operation}`,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy:
      "Result mutation is capability-gated and audit-atomic under an explicit Tenant.",
    requiredNegativeTestIds: ["results.authorization"],
    operation: `PostgresAuthorizedSportsManagementExecutor.${operation}`,
  })),
  {
    id: "results.management",
    category: "application_service",
    implementationPath: "src/application/sports/manage-results.ts",
    surface: "ResultManagementService",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Publisher Result commands require trusted context, equal Tenant scope, narrow score/reason fields, and sport.manage.",
    requiredNegativeTestIds: ["results.management"],
  },
  ...([
    ["createDraftResult", "create"],
    ["editDraftResult", "edit"],
    ["publishResult", "publish"],
    ["correctPublishedResult", "correct"],
    ["listResults", "list"],
    ["inspectResultHistory", "history"],
  ] as const).map(([operation, label]) => ({
    id: `results.management-${label}`,
    category: "application_service" as const,
    implementationPath: "src/application/sports/manage-results.ts",
    surface: `ResultManagementService.${operation}`,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy:
      "Result Publisher operation is trusted-context and Tenant-bound; reads are bounded and published-history scoped.",
    requiredNegativeTestIds: ["results.management"],
    operation: `ResultManagementService.${operation}`,
  })),
  {
    id: "results.student-read",
    category: "application_service",
    implementationPath: "src/application/sports/list-results.ts",
    surface: "ListResultsService",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Student Result reads require trusted member context, a functioning Tenant, and published-only bounded results/history.",
    requiredNegativeTestIds: ["results.student-read"],
  },
  ...([
    ["listResults", "list"],
    ["listCorrectionHistory", "history"],
  ] as const).map(([operation, label]) => ({
    id: `results.student-read-${label}`,
    category: "application_service" as const,
    implementationPath: "src/application/sports/list-results.ts",
    surface: `ListResultsService.${operation}`,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy:
      "Student Result reads expose only published scores and redacted correction history under explicit Tenant scope.",
    requiredNegativeTestIds: ["results.student-read"],
    operation: `ListResultsService.${operation}`,
  })),
  {
    id: "results.student-read-history-page",
    category: "application_service",
    implementationPath: "src/application/sports/list-results.ts",
    surface: "ListResultsService.listCorrectionHistoryPage",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Correction history pages require eligible trusted member context matching the requested Tenant and validate the Result ID and pagination inputs before repository access.",
    requiredNegativeTestIds: ["results.history-page.service"],
    operation: "ListResultsService.listCorrectionHistoryPage",
  },
  {
    id: "results.student-read-page",
    category: "application_service",
    implementationPath: "src/application/sports/list-results.ts",
    surface: "ListResultsService.listStudentResultPage",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Student Result pages require an eligible trusted member context, validate filters before versioned cursors, and use a fixed 50-item page under the resolved Tenant.",
    requiredNegativeTestIds: ["results.student-page.service"],
    operation: "ListResultsService.listStudentResultPage",
  },
  {
    id: "results.student-route",
    category: "route",
    implementationPath: "src/app/(student)/sports/results/page.tsx",
    surface: "GET /sports/results",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The student route resolves the selected verified context before evaluating Result persistence; the tenant query is only a consistency hint, filters remain untrusted, and only published Results are returned.",
    requiredNegativeTestIds: ["results.student-read"],
    operation: "default",
  },
  {
    id: "results.student-history-route",
    category: "route",
    implementationPath: "src/app/(student)/sports/results/[resultId]/history/page.tsx",
    surface: "GET /sports/results/:resultId/history",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "The student route resolves the selected verified context before evaluating persistence; history is authorized under that Tenant, and missing and other-Tenant Result IDs share the unavailable state.",
    requiredNegativeTestIds: ["results.student-read"],
    operation: "default",
  },
  {
    id: "results.publisher-route",
    category: "route",
    implementationPath: "src/app/(publisher)/publisher/sports/results/page.tsx",
    surface: "GET /publisher/sports/results",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Exact isolated Sports engineering target; selected Tenant, signed MFA and current sport.manage / sports / result authority independently rechecked for read and mutation. Publish/correction independently restricted to designated fictional fixture; no production or fixture-state controls.",
    requiredNegativeTestIds: ["results.management", "results.publisher-drafts"],
    operation: "default",
  },
  {
    id: "results.publisher-draft-read",
    category: "application_service",
    implementationPath: "src/server/sports/publisher-result-drafts.ts",
    surface: "readPublisherResultDrafts",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact current signed MFA and tenant-bound sport.manage through PMAFB. All Results joined by Tenant + Fixture before filtering completed eligible Fixture / private draft; bounded same-Tenant cursor and minimized projection, no published revisions.",
    requiredNegativeTestIds: ["results.publisher-drafts"],
    operation: "readPublisherResultDrafts",
  },
  {
    id: "results.publisher-draft-save",
    category: "application_service",
    implementationPath: "src/server/sports/publisher-result-drafts.ts",
    surface: "savePublisherResultDraft",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Current signed server context and strict draft-only command flow through existing prepared exact Sports result gateway, real default audit verifier and expected-version locks; no client authority or published history.",
    requiredNegativeTestIds: ["results.publisher-drafts", "results.authorized-prepared-draft"],
    operation: "savePublisherResultDraft",
  },
  ...(["readPublisherResultLifecycle", "savePublisherResultLifecycle"] as const).map(operation => ({
    id: `results.publisher-local-lifecycle.${operation}`,
    category: "application_service" as const,
    implementationPath: "src/server/sports/publisher-result-drafts.ts",
    surface: operation,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "Exact designated fictional Fixture, signed current context, same-Tenant result and existing sport.manage/sports/result. Ordinary local publish/correct only, through existing prepared authority.",
    requiredNegativeTestIds: ["results.publisher-drafts", "results.authorized-prepared-draft"],
    operation,
  })),
  {
    id: "results.local-lifecycle-fixture",
    category: "application_service",
    implementationPath: "src/server/sports/local-sports-lifecycle-fixture.ts",
    surface: "localSportsLifecycleFixture",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact disposable loopback environment and finite fictional Tenant/actor/fixture plan; no database query or grant, current signed Tenant authority independently resolved.",
    requiredNegativeTestIds: ["results.publisher-drafts"],
    operation: "localSportsLifecycleFixture",
  },
  {
    id: "results.publisher-local-engineering-guard",
    category: "infrastructure",
    implementationPath: "src/server/sports/result-draft-engineering-workspace.ts",
    surface: "isSportsDraftEngineeringWorkspace",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Checks exact local disposable engineering configuration only; no database query, session read or tenant/resource authority.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Environment accident-prevention gate only; signed Tenant authority must be resolved and rechecked independently.",
    operation: "isSportsDraftEngineeringWorkspace",
  },
  {
    id: "fixtures.services.factory",
    category: "infrastructure",
    implementationPath: "src/server/sports/create-fixture-services.ts",
    surface: "Fixture service factories",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Factories construct server-side dependencies; they perform no Tenant resource query by themselves.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "This is a server wiring module; Tenant checks remain in the returned services and repositories.",
  },
  {
    id: "fixtures.services.factory-list",
    category: "infrastructure",
    implementationPath: "src/server/sports/create-fixture-services.ts",
    surface: "createListFixturesService",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Factory construction only; returned service enforces trusted Tenant scope.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "This function creates dependency wiring and does not read Tenant data.",
    operation: "createListFixturesService",
  },
  {
    id: "fixtures.services.factory-management",
    category: "infrastructure",
    implementationPath: "src/server/sports/create-fixture-services.ts",
    surface: "createFixtureManagementService",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Factory construction only; returned management service enforces trusted Tenant scope and capability.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "This function accepts already-selected dependencies and performs no resource access.",
    operation: "createFixtureManagementService",
  },
  {
    id: "global.health.route",
    category: "route",
    implementationPath: "src/app/api/health/route.ts",
    surface: "GET /api/health",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Liveness response contains no Tenant or resource data.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Global process liveness is intentionally available without a Tenant context.",
    operation: "GET",
  },
  {
    id: "global.health.service",
    category: "application_service",
    implementationPath: "src/application/system/get-health.ts",
    surface: "getHealth",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Returns only the fixed process liveness status.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Health is infrastructure liveness, not a Tenant-owned operation.",
    operation: "getHealth",
  },
  {
    id: "global.database.client",
    category: "infrastructure",
    implementationPath: "src/server/db/client.ts",
    surface: "PostgreSQL/Drizzle client",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Connection infrastructure performs no resource query by itself.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "The connection pool is shared infrastructure; every resource query remains scoped in its repository.",
  },
  {
    id: "global.schema.barrel",
    category: "infrastructure",
    implementationPath: "src/server/db/schema/index.ts",
    surface: "Drizzle schema export barrel",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "The barrel exports schema metadata and does not perform data access.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "This is a schema-module index; Tenant ownership is declared on individual table entries.",
  },
  {
    id: "global.env.reader",
    category: "infrastructure",
    implementationPath: "src/server/config/env.ts",
    surface: "getServerEnv",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Server configuration reads process configuration and exposes no Tenant resource data.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Environment configuration is process infrastructure; it is not a Tenant resource query.",
    operation: "getServerEnv",
  },
  {
    id: "global.env.schema",
    category: "infrastructure",
    implementationPath: "src/server/config/env-schema.ts",
    surface: "parseServerEnv",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Environment validation constrains process configuration without loading Tenant data.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Environment schema validation is process startup infrastructure, not a Tenant-owned operation.",
    operation: "parseServerEnv",
  },
  {
    id: "global.tenancy.registry",
    category: "infrastructure",
    implementationPath: "src/server/tenancy/tenant-surface-registry.ts",
    surface: "validateTenantSurfaceRegistry",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "The registry validator checks architecture metadata and never queries resource data.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Registry validation is a CI architecture gate and has no runtime Tenant resource access.",
    operation: "validateTenantSurfaceRegistry",
  },
  {
    id: "global.migrations",
    category: "migration",
    implementationPath: "drizzle/0031_quiz_source_isolation_review_candidate.sql",
    surface: "Drizzle migration history through 0031 (adds a narrow Quiz source trigger isolation correction; still a local exact candidate)",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Migration files change schema ownership constraints and do not serve runtime resource data.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Migration history is deployment infrastructure; table ownership is checked structurally from the current schema.",
    declaredImplementationPaths: [
      "drizzle/0000_young_adam_warlock.sql",
      "drizzle/0001_luxuriant_monster_badoon.sql",
      "drizzle/0002_talented_timeslip.sql",
      "drizzle/0003_skinny_boom_boom.sql",
      "drizzle/0004_right_whizzer.sql",
      "drizzle/0005_nostalgic_prima.sql",
      "drizzle/0006_unknown_psylocke.sql",
      "drizzle/0007_optimal_mockingbird.sql",
      "drizzle/0008_loving_dagger.sql",
      "drizzle/0009_swift_salo.sql",
      "drizzle/0010_yielding_ghost_rider.sql",
      "drizzle/0011_dark_boomerang.sql",
      "drizzle/0012_tired_junta.sql",
      "drizzle/0013_regular_bug.sql",
      "drizzle/0014_unusual_madelyne_pryor.sql",
      "drizzle/0015_guard_fixture_result_eligibility.sql",
      "drizzle/0016_result_revision_guards.sql",
      "drizzle/0017_calm_menace.sql",
      "drizzle/0018_parched_maximus.sql",
      "drizzle/0019_high_harry_osborn.sql",
      "drizzle/0020_warm_jackpot.sql",
      "drizzle/0021_tense_moonstone.sql",
      "drizzle/0022_auth_01_global_auth_tables.sql",
      "drizzle/0023_auth_mfa_foundation.sql",
      "drizzle/0024_opportunities_foundation.sql",
      "drizzle/0025_opportunity_capabilities.sql",
      "drizzle/0026_opportunity_assessment_audit.sql",
      "drizzle/0027_opportunity_vetting_history_append_only.sql",
      "drizzle/0028_quiz_persistence_review_candidate.sql",
      "drizzle/0029_sponsorship_persistence_review_candidate.sql",
      "drizzle/0030_sponsorship_authority_audit_review_candidate.sql",
      "drizzle/0031_quiz_source_isolation_review_candidate.sql",
    ],
    migrationHead: "drizzle/0031_quiz_source_isolation_review_candidate.sql",
  },
  {
    id: "organisers.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/organisers.ts",
    surface: "organisers",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Organiser rows are Tenant-owned, composite Tenant-identified, bounded, and versioned.",
    requiredNegativeTestIds: ["organisers.persistence"],
    databaseObjectName: "organisers",
    operation: "table:organisers",
  },
  {
    id: "organisers.repository",
    category: "repository",
    implementationPath: "src/server/repositories/organiser-repository.ts",
    surface: "DrizzleOrganiserRepository",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Every Organiser lookup and mutation requires explicit Tenant plus Organiser identity; no delete/archive operation exists.",
    requiredNegativeTestIds: ["organisers.direct", "organisers.collection"],
  },
  ...(["prepareCreateOrganiserInTransaction", "createOrganiserInTransaction", "prepareOrganiserMutationInTransaction", "updateOrganiserInTransaction", "findOrganiserByIdForTenant", "listOrganisersForTenant"] as const).map((operation) => ({
    id: `organisers.repository-${operation}`,
    category: "repository" as const,
    implementationPath: "src/server/repositories/organiser-repository.ts",
    surface: `DrizzleOrganiserRepository.${operation}`,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "Organiser repository operation is Tenant-bound and does not resolve a row by identifier alone.",
    requiredNegativeTestIds: ["organisers.direct", "organisers.collection"],
    operation: `DrizzleOrganiserRepository.${operation}`,
  })),
  {
    id: "organisers.audit-append",
    category: "repository",
    implementationPath: "src/server/repositories/audit-event-repository.ts",
    surface: "DrizzleAuditEventRepository.appendOrganiserMutationInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Organiser lifecycle audit events append to the same immutable Tenant transaction as the Organiser mutation.",
    requiredNegativeTestIds: ["audit.persistence"],
    operation: "DrizzleAuditEventRepository.appendOrganiserMutationInTransaction",
  },
  {
    id: "organisers.authorized-management",
    category: "application_service",
    implementationPath: "src/server/authorization/postgres-authorized-organisers.ts",
    surface: "PostgresAuthorizedOrganiserManagementExecutor",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Organiser mutations use organiser.manage, the reusable PMAFB lock/recheck boundary, database-time freshness, and an atomic audit append.",
    requiredNegativeTestIds: ["organisers.authorization"],
  },
  ...(["createOrganiser", "updateOrganiser"] as const).map((operation) => ({
    id: `organisers.authorized-${operation}`,
    category: "application_service" as const,
    implementationPath: "src/server/authorization/postgres-authorized-organisers.ts",
    surface: `PostgresAuthorizedOrganiserManagementExecutor.${operation}`,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "Organiser mutation is capability-gated and remains inside one Tenant-bound PostgreSQL transaction.",
    requiredNegativeTestIds: ["organisers.authorization"],
    operation: `PostgresAuthorizedOrganiserManagementExecutor.${operation}`,
  })),
  {
    id: "organisers.management",
    category: "application_service",
    implementationPath: "src/application/organisers/manage-organisers.ts",
    surface: "OrganiserManagementService",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Organiser management commands require trusted RequestContext, exact Tenant scope, bounded fields, and organiser.manage.",
    requiredNegativeTestIds: ["organisers.management"],
  },
  ...(["createOrganiser", "editOrganiser", "listOrganisers"] as const).map((operation) => ({
    id: `organisers.management-${operation}`,
    category: "application_service" as const,
    implementationPath: "src/application/organisers/manage-organisers.ts",
    surface: `OrganiserManagementService.${operation}`,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "Organiser management operation rejects mismatched Tenant scope before persistence and uses trusted actor facts.",
    requiredNegativeTestIds: ["organisers.management"],
    operation: `OrganiserManagementService.${operation}`,
  })),
  {
    id: "organiser.services.factory",
    category: "infrastructure",
    implementationPath: "src/server/organisers/create-organiser-services.ts",
    surface: "createOrganiserServices",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "The factory only wires server-side Organiser dependencies; all returned resource operations remain Tenant-bound.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "This is a dependency-injection factory with no direct resource query or authority decision; constructed services enforce Tenant scope.",
    operation: "createOrganiserServices",
  },
  {
    id: "opportunity.repository.prepare-create",
    category: "repository",
    implementationPath: "src/server/repositories/opportunity-repository.ts",
    surface: "prepareOpportunityDraftCreateInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Validates canonical input and locks same-Tenant audience targets before returning a transaction-local write callback.",
    requiredNegativeTestIds: ["opportunity.draft-create"],
    operation: "prepareOpportunityDraftCreateInTransaction",
  },
  {
    id: "opportunity.repository.prepare-edit",
    category: "repository",
    implementationPath: "src/server/repositories/opportunity-repository.ts",
    surface: "prepareOpportunityDraftEditInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Locks exact Tenant draft/version and audience targets and criteria before returning a transaction-local guarded write callback.",
    requiredNegativeTestIds: ["opportunity.draft-edit"],
    operation: "prepareOpportunityDraftEditInTransaction",
  },
  {
    id: "opportunity.authorized-draft",
    category: "application_service",
    implementationPath: "src/server/authorization/postgres-authorized-opportunity-draft.ts",
    surface: "PostgresAuthorizedOpportunityDraftExecutor",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact Tenant, opportunity.manage, module and MFA checks with prepared resource locks before shared final authority boundary; denial rolls back.",
    requiredNegativeTestIds: ["opportunity.authorized-draft"],
  },
  {
    id: "opportunity.authorized-draft.constructor",
    category: "application_service",
    implementationPath: "src/server/authorization/postgres-authorized-opportunity-draft.ts",
    surface: "PostgresAuthorizedOpportunityDraftExecutor.constructor",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Constructor binds database dependency only; saveDraft enforces tenant and mutation authority.",
    requiredNegativeTestIds: ["opportunity.authorized-draft"],
    operation: "PostgresAuthorizedOpportunityDraftExecutor.constructor",
  },
  {
    id: "opportunity.authorized-draft.save",
    category: "application_service",
    implementationPath: "src/server/authorization/postgres-authorized-opportunity-draft.ts",
    surface: "PostgresAuthorizedOpportunityDraftExecutor.saveDraft",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Same-transaction authority and scoped draft creation/edit only, no publish.",
    requiredNegativeTestIds: ["opportunity.authorized-draft"],
    operation: "PostgresAuthorizedOpportunityDraftExecutor.saveDraft",
  },
  {
    id: "opportunity.repository.atomic-create",
    category: "repository",
    implementationPath: "src/server/repositories/opportunity-repository.ts",
    surface: "createOpportunityDraftInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Trusted Tenant argument, server-generated resource ID, canonical draft parsing, locked same-Tenant active audience targets and transaction-only inserts.",
    requiredNegativeTestIds: ["opportunity.draft-create"],
    operation: "createOpportunityDraftInTransaction",
  },
  {
    id: "opportunity.repository.vetting-read-current",
    category: "repository",
    implementationPath: "src/server/repositories/opportunity-repository.ts",
    surface: "readCurrentOpportunityVettingInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Internal transaction read locks exact Tenant draft/version and binds latest historical observations to canonical URL; database timestamp precision and ambiguity checks fail closed.",
    requiredNegativeTestIds: ["opportunity.vetting-read-current"],
    operation: "readCurrentOpportunityVettingInTransaction",
  },
  {
    id: "opportunity.assessment-audit",
    category: "repository",
    implementationPath: "src/server/repositories/audit-event-repository.ts",
    surface: "DrizzleAuditEventRepository.appendOpportunityAssessmentInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact Tenant, actor, Opportunity, version and historical record; typed append in caller's same transaction; no URL or approval copied.",
    requiredNegativeTestIds: ["opportunity.assessment-authority"],
    operation: "DrizzleAuditEventRepository.appendOpportunityAssessmentInTransaction",
  },
  {
    id: "opportunity.assessment-authority",
    category: "application_service",
    implementationPath: "src/server/authorization/postgres-authorized-opportunity-assessment.ts",
    surface: "PostgresAuthorizedOpportunityAssessmentExecutor",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact opportunity.publish, tenant, module and MFA; trusted server source only; prepared historical write and typed actor audit remain atomic.",
    requiredNegativeTestIds: ["opportunity.assessment-authority"],
  },
  ...(["constructor", "recordAssessment"] as const).map(operation => ({
    id: `opportunity.assessment-authority.${operation}`,
    category: "application_service" as const,
    implementationPath: "src/server/authorization/postgres-authorized-opportunity-assessment.ts",
    surface: `PostgresAuthorizedOpportunityAssessmentExecutor.${operation}`,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "No route or implicit source; exact signed same-Tenant authority before preparation or persistence.",
    requiredNegativeTestIds: ["opportunity.assessment-authority"],
    operation: `PostgresAuthorizedOpportunityAssessmentExecutor.${operation}`,
  })),
  {
    id: "opportunity.repository.vetting-prepare",
    category: "repository",
    implementationPath: "src/server/repositories/opportunity-repository.ts",
    surface: "prepareOpportunityVettingAppendInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Locks the exact verified Tenant Membership and draft/version/URL; the one-use historical write stays inside the lock-owning transaction and final actor. This is not an authority or policy verdict.",
    requiredNegativeTestIds: ["opportunity.vetting-append"],
    operation: "prepareOpportunityVettingAppendInTransaction",
  },
  {
    id: "opportunity.repository.vetting-append",
    category: "repository",
    implementationPath: "src/server/repositories/opportunity-repository.ts",
    surface: "appendOpportunityVettingInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Internal transaction-only append; exact Tenant, verified actor Membership, locked draft version and checked URL. No authority or current policy decision is implied.",
    requiredNegativeTestIds: ["opportunity.vetting-append"],
    operation: "appendOpportunityVettingInTransaction",
  },
  {
    id: "opportunity.repository.atomic-edit",
    category: "repository",
    implementationPath: "src/server/repositories/opportunity-repository.ts",
    surface: "editOpportunityDraftInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Locks and updates exact Tenant, resource, draft lifecycle and expected version; validates Tenant-local audience targets and replaces only matching criteria in the caller transaction.",
    requiredNegativeTestIds: ["opportunity.draft-edit"],
    operation: "editOpportunityDraftInTransaction",
  },
  {
    id: "opportunity.publisher.read-drafts",
    category: "application_service",
    implementationPath: "src/server/opportunities/publisher-opportunity-drafts.ts",
    surface: "readPublisherOpportunityDrafts",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Isolated engineering target, signed MFA session and current manage authority before ordinary same-Tenant draft list/detail.",
    requiredNegativeTestIds: ["opportunity.publisher-drafts"],
    operation: "readPublisherOpportunityDrafts",
  },
  {
    id: "opportunity.publisher.save-draft",
    category: "application_service",
    implementationPath: "src/server/opportunities/publisher-opportunity-drafts.ts",
    surface: "savePublisherOpportunityDraft",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Server-derived actor and Tenant, ordinary-only canonical input, protected version preflight and transactional gateway reauthorization.",
    requiredNegativeTestIds: ["opportunity.publisher-drafts"],
    operation: "savePublisherOpportunityDraft",
  },
  {
    id: "opportunity.student.read",
    category: "application_service",
    implementationPath: "src/server/opportunities/read-student-opportunities.ts",
    surface: "readStudentOpportunities",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Resolves authenticated selected Tenant and verified Membership before composing scoped Opportunity readers; returns minimal authorized projection only.",
    requiredNegativeTestIds: ["opportunity.student-read"],
    operation: "readStudentOpportunities",
  },
  ...["readOrdinaryOpportunityBoard","readOrdinaryOpportunityBoardAction"].map(operation=>({
    id:"opportunity.ordinary-board."+operation,category:"application_service" as const,
    implementationPath:"src/server/opportunities/read-student-opportunities.ts",surface:operation,operation,
    tenantScope:"TENANT_SCOPED" as const,isolationStrategy:"Separate ordinary-only fresh signed selected-Tenant verified Membership; bounded typed filters and authorized bidirectional keyset. Server-action origin and bound campus checked; hosted proof excluded.",requiredNegativeTestIds:["opportunity.student-read"],
  })),
  {
    id: "opportunity.local-hosted-home-preview",
    category: "application_service",
    implementationPath: "src/server/opportunities/read-student-opportunities.ts",
    operation: "readHostedOpportunityHomePreview",
    surface: "readHostedOpportunityHomePreview",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Local-only learner entry gate; scope from current trusted request, not client hints; canonical bounded reader and same-request audience facts.",
    requiredNegativeTestIds:["opportunity.local-hosted-home-preview"],
  },
  {
    id: "opportunity.local-save-fixture",
    category: "application_service",
    implementationPath: "src/server/opportunities/local-save-fixture.ts",
    operation: "localSaveFixture",
    surface: "localSaveFixture",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact development loopback fixture and dedicated login configuration; no database access or real activation.",
    requiredNegativeTestIds: ["opportunity.local-save"],
  },
  {
    id: "opportunity.local-save-read",
    category: "application_service",
    implementationPath: "src/server/opportunities/local-save.ts",
    operation: "readLocalSaveControl",
    surface: "readLocalSaveControl",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Current signed selected Tenant/Membership, canonical opportunity, exact local restricted state read.",
    requiredNegativeTestIds: ["opportunity.local-save"],
  },
  {
    id: "opportunity.local-save-write",
    category: "application_service",
    implementationPath: "src/server/opportunities/local-save.ts",
    operation: "changeLocalSave",
    surface: "changeLocalSave",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Current signed selected Tenant/Membership/session, bound original HMAC intent and strict version; writer locks and checks exact rows.",
    requiredNegativeTestIds: ["opportunity.local-save"],
  },
  {
    id: "opportunity.local-save-list",
    category: "application_service",
    implementationPath: "src/server/opportunities/local-save.ts",
    operation: "readLocalSavedOpportunities",
    surface: "readLocalSavedOpportunities",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Only private current Membership active save IDs internally, canonical visibility and final same session/member read.",
    requiredNegativeTestIds: ["opportunity.local-save"],
  },
  {
    id: "opportunity.local-save-post",
    category: "route",
    implementationPath: "src/app/api/local/opportunity-save/route.ts",
    operation: "POST",
    surface: "POST /api/local/opportunity-save",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Local restricted fixture, exact origin, bounded strict input; trusted membership and intent before canonical read or write.",
    requiredNegativeTestIds: ["opportunity.local-save"],
  },
  {
    id: "opportunity.local-read-post",
    category: "route",
    implementationPath: "src/app/api/local/opportunity-read/route.ts",
    operation: "POST",
    surface: "POST /api/local/opportunity-read",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact isolated learner read proof, same origin, fresh signed verified selected Tenant and audience, bounded literal PostgreSQL filter before paging, private no-store.",
    requiredNegativeTestIds: ["opportunity.local-hosted-read"],
  },
  ...(["localHostedOpportunityOrigin", "isLocalHostedOpportunityReadMode"] as const).map(operation=>({
    id:"opportunity.local-hosted-"+operation, category:"application_service" as const,
    implementationPath:"src/server/opportunities/local-hosted-opportunity-mode.ts", operation, surface:operation,
    tenantScope:"TENANT_SCOPED" as const, requiredNegativeTestIds:["opportunity.local-hosted-read"],
    isolationStrategy:"Narrow disposable learner entry gate only; no directory, role, member data, or authority granted by this check.",
  })),
  {
    id: "opportunity.local-save-me",
    category: "route",
    implementationPath: "src/app/(student)/me/page.tsx",
    operation: "default",
    surface: "GET /me",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Local-only actual existing selected current Membership, no raw relationship IDs, canonical own saved projections.",
    requiredNegativeTestIds: ["opportunity.local-save"],
  },
  {
    id: "opportunity.application.read-collection",
    category: "application_service",
    implementationPath: "src/application/opportunities/read-opportunity.ts",
    surface: "readActiveOpportunityCollection",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Trusted Tenant/viewer scope and shared detail policy per candidate; bounded internal continuation, exact membership binding, no raw cursor projection.",
    requiredNegativeTestIds: ["opportunity.authorized-read"],
    operation: "readActiveOpportunityCollection",
  },
  {
    id: "opportunity.application.read-detail",
    category: "application_service",
    implementationPath: "src/application/opportunities/read-opportunity.ts",
    surface: "readOpportunityDetail",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Binds trusted Tenant/viewer/resource and audience facts before minimum detail projection; canonical visibility and audience policy deny mismatches.",
    requiredNegativeTestIds: ["opportunity.authorized-read"],
    operation: "readOpportunityDetail",
  },
  {
    id: "opportunity.repository.read-detail",
    category: "repository",
    implementationPath: "src/server/repositories/opportunity-repository.ts",
    surface: "findOpportunityReadCandidate",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Single statement reads exact Tenant and resource with scoped criteria join; only published/expired candidates, malformed audiences denied.",
    requiredNegativeTestIds: ["opportunity.read-candidate"],
    operation: "findOpportunityReadCandidate",
  },
  {
    id: "opportunity.repository.read-page",
    category: "repository",
    implementationPath: "src/server/repositories/opportunity-repository.ts",
    surface: "readActiveOpportunityCandidatePage",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Tenant-bound internal cursor, exact database deadline/id continuation and bounded resource-first selection; raw boundary never exposed to students.",
    requiredNegativeTestIds: ["opportunity.read-candidate"],
    operation: "readActiveOpportunityCandidatePage",
  },
  {
    id: "opportunity.repository.resolve-visible-boundary",
    category: "repository",
    implementationPath: "src/server/repositories/opportunity-repository.ts",
    surface: "resolveActiveOpportunityBoundary",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact Tenant, visible Opportunity id and version revalidated on active published deadline; internal microsecond cursor only, full read authority stays in application service.",
    requiredNegativeTestIds: ["opportunity.read-candidate"],
    operation: "resolveActiveOpportunityBoundary",
  },
  {
    id: "opportunity.repository.read-list",
    category: "repository",
    implementationPath: "src/server/repositories/opportunity-repository.ts",
    surface: "listActiveOpportunityReadCandidates",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Bounded Tenant-local active candidates, joined criteria scoped to same Tenant and resource; downstream viewer authorization required.",
    requiredNegativeTestIds: ["opportunity.read-candidate"],
    operation: "listActiveOpportunityReadCandidates",
  },
  {
    id: "opportunities.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/opportunities.ts",
    surface: "opportunities",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Tenant-owned resource or same-Tenant composite foreign key binding.",
    requiredNegativeTestIds: ["opportunities.persistence"],
    databaseObjectName: "opportunities",
    operation: "table:opportunities",
  },
  {
    id: "opp_audience_criteria.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/opportunities.ts",
    surface: "opp_audience_criteria",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Tenant-owned resource or same-Tenant composite foreign key binding.",
    requiredNegativeTestIds: ["opportunities.persistence"],
    databaseObjectName: "opp_audience_criteria",
    operation: "table:opp_audience_criteria",
  },
  {
    id: "opportunity_vetting_records.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/opportunities.ts",
    surface: "opportunity_vetting_records",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Tenant-owned resource or same-Tenant composite foreign key binding.",
    requiredNegativeTestIds: ["opportunities.persistence"],
    databaseObjectName: "opportunity_vetting_records",
    operation: "table:opportunity_vetting_records",
  },
  {
    id: "events.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/events.ts",
    surface: "events",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Event rows are Tenant-owned, composite Tenant-identified, versioned, and lifecycle constrained.",
    requiredNegativeTestIds: ["events.persistence"],
    databaseObjectName: "events",
    operation: "table:events",
  },
  {
    id: "event-audience.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/events.ts",
    surface: "event_audience_criteria",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Event audience criteria bind Event and every referenced target through same-Tenant composite foreign keys.",
    requiredNegativeTestIds: ["event-audience.persistence"],
    databaseObjectName: "event_audience_criteria",
    operation: "table:event_audience_criteria",
  },
  {
    id: "event-history.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/events.ts",
    surface: "event_lifecycle_history",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Lifecycle history is explicit Tenant-owned append-only Product history with same-Tenant Event identity, immutable transition facts, and sequence/version uniqueness.",
    requiredNegativeTestIds: ["events.persistence"],
    databaseObjectName: "event_lifecycle_history",
    operation: "table:event_lifecycle_history",
  },
  {
    id: "event-module-state.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/tenant.ts",
    surface: "tenant_module_states",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "The module-enabled fact is Tenant-owned, versioned, same-Tenant, and read-only to RSVP consumers; a missing or disabled Event row fails closed.",
    requiredNegativeTestIds: ["event-module-state.persistence"],
    databaseObjectName: "tenant_module_states",
    operation: "table:tenant_module_states",
  },
  {
    id: "event-rsvp.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/events.ts",
    surface: "event_rsvps",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Current RSVP state is one Tenant/Event/Membership row with a positive participation version and no delete-based withdrawal.",
    requiredNegativeTestIds: ["event-rsvp.persistence", "event-rsvp.direct"],
    databaseObjectName: "event_rsvps",
    operation: "table:event_rsvps",
  },
  {
    id: "event-rsvp-idempotency.persistence",
    category: "model",
    implementationPath: "src/server/db/schema/events.ts",
    surface: "event_rsvp_idempotency",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Durable participation retries bind Tenant, Event, Membership, operation family, and immutable request fingerprint.",
    requiredNegativeTestIds: ["event-rsvp-idempotency.persistence", "event-rsvp.direct"],
    databaseObjectName: "event_rsvp_idempotency",
    operation: "table:event_rsvp_idempotency",
  },
  {
    id: "events.repository",
    category: "repository",
    implementationPath: "src/server/repositories/event-repository.ts",
    surface: "DrizzleEventRepository",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Every Event lookup and mutation requires explicit Tenant plus Event identity and audience writes share the caller transaction.",
    requiredNegativeTestIds: ["events.direct", "events.collection"],
  },
  ...(["createEventInTransaction", "prepareCreateEventInTransaction", "findEventByIdForTenant", "findNotificationEventSourcesForTenant", "listLifecycleHistoryForTenant", "listEventsForTenant", "resolveDiscoverEventBoundaryForTenant", "listDiscoverEventCandidatesForTenant", "prepareEventMutationInTransaction", "updateEventInTransaction", "appendLifecycleHistoryInTransaction", "publishEventInTransaction", "postponeEventInTransaction", "republishEventInTransaction", "cancelEventInTransaction"] as const).map((operation) => ({
    id: `events.repository-${operation}`,
    category: "repository" as const,
    implementationPath: "src/server/repositories/event-repository.ts",
    surface: `DrizzleEventRepository.${operation}`,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "Event repository operation is Tenant-bound and does not resolve an Event by identifier alone.",
    requiredNegativeTestIds: ["events.direct", "events.collection"],
    operation: `DrizzleEventRepository.${operation}`,
  })),
  {
    id: "events.rsvp-repository",
    category: "repository",
    implementationPath: "src/server/repositories/event-rsvp-repository.ts",
    surface: "DrizzleEventRsvpRepository",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "RSVP mutation locks Tenant, Event module, Membership, Event, idempotency, and current RSVP rows in one transaction before a fresh GSC-14 decision.",
    requiredNegativeTestIds: ["event-rsvp.direct", "event-rsvp.lifecycle"],
  },
  ...(["changeParticipation", "findOwnParticipation", "getAggregateCounts"] as const).map((operation) => ({
    id: `events.rsvp-repository-${operation}`,
    category: "repository" as const,
    implementationPath: "src/server/repositories/event-rsvp-repository.ts",
    surface: `DrizzleEventRsvpRepository.${operation}`,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "RSVP repository operations bind every read and mutation to explicit Tenant, Event, Membership, and trusted identity facts.",
    requiredNegativeTestIds: ["event-rsvp.direct", "event-rsvp.lifecycle"],
    operation: `DrizzleEventRsvpRepository.${operation}`,
  })),
  {
    id: "xp.ledger-repository",
    category: "repository",
    implementationPath: "src/server/repositories/xp-ledger-repository.ts",
    surface: "appendEventRsvpAwardInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Event RSVP XP source claim, cap serialization, and immutable ledger append remain inside the caller's explicit Tenant transaction.",
    requiredNegativeTestIds: ["xp-ledger.persistence", "xp-source-claims.persistence"],
    operation: "appendEventRsvpAwardInTransaction",
  },
  {
    id: "xp.common-cap-lock",
    category: "repository",
    implementationPath: "src/server/repositories/xp-ledger-repository.ts",
    surface: "lockTenantMembershipXpDayInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact Tenant:Membership:authoritative local day advisory transaction key shared by Event and Quiz after source locks; no generic producer or public authority.",
    requiredNegativeTestIds: ["quiz.cap-lock","xp-ledger.persistence"],
    operation: "lockTenantMembershipXpDayInTransaction",
  },
  {
    id: "xp.own-summary",
    category: "repository",
    implementationPath: "src/server/repositories/own-xp-summary-repository.ts",
    surface: "readOwnXpSummary",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact active selected Tenant and current own verified Membership bound to server subject, then one consistent snapshot of own ledger with approved shapes and minimal bounded private history; no Quiz module, reward or transport authority.",
    requiredNegativeTestIds: ["xp.own-summary-scope","xp-ledger.persistence"],
    operation: "readOwnXpSummary",
  },
  {
    id: "xp.own-read-only-summary",
    category: "repository",
    implementationPath: "src/server/repositories/own-xp-summary-repository.ts",
    surface: "readOwnXpSummaryReadOnly",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Single fresh statement: active selected Tenant and exact verified own Membership/subject/assurance, then private own ledger projection with the same strict aggregate and bounded history. No row locks, writes, reward or transport authority.",
    requiredNegativeTestIds: ["xp.own-read-only-summary-scope","xp-ledger.persistence"],
    operation: "readOwnXpSummaryReadOnly",
  },
  {
    id: "sponsorship.sponsor-create",
    category: "repository",
    implementationPath: "src/server/repositories/sponsorship-draft-repository.ts",
    surface: "createSponsor",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Unexposed local only; locked Tenant/module/exact current Membership plus mandatory synthetic conceptual authority reproof, versioned Sponsor insert and exact same-transaction synthetic marker. No live authority or A6 composition.",
    requiredNegativeTestIds: ["sponsorship.repository-scope","sponsors.persistence"],
    operation: "createSponsor",
  },
  {
    id: "sponsorship.sponsor-change",
    category: "repository",
    implementationPath: "src/server/repositories/sponsorship-draft-repository.ts",
    surface: "changeSponsor",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Unexposed local exact Tenant/Sponsor lock and current actor reproof; stale denies before details, unchanged Sponsor no-op, changed only exact version and synthetic transaction marker.",
    requiredNegativeTestIds: ["sponsorship.repository-scope","sponsors.persistence"],
    operation: "changeSponsor",
  },
  {
    id: "sponsorship.local-mount-fixture",
    category: "application_service",
    implementationPath: "src/server/sponsorship/local-sponsor-fixture.ts",
    operation: "localSponsorFixture",
    surface: "localSponsorFixture",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact local development loopback identity and separate fixture-only writer, no actual permissions.",
    requiredNegativeTestIds: ["sponsorship.local-mount"],
  },
  {
    id: "sponsorship.local-report-fixture",
    category: "application_service",
    implementationPath: "src/server/sponsorship/local-sponsor-fixture.ts",
    operation: "localSponsorReportFixture",
    surface: "localSponsorReportFixture",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact separately enabled owned fictional report mode and explicit QA example, no live event or real reporting threshold.",
    requiredNegativeTestIds: ["sponsorship.local-mount"],
  },
  {
    id: "sponsorship.local-mount-admin-read",
    category: "application_service",
    implementationPath: "src/server/sponsorship/local-sponsorship.ts",
    operation: "readLocalSponsorAdmin",
    surface: "readLocalSponsorAdmin",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Only current signed MFA exact synthetic membership and own Tenant, locked conceptual grant read; canonical own draft and exact optional masked fictional whole-flight aggregate projection, final authority recheck; no individual event or production permission.",
    requiredNegativeTestIds: ["sponsorship.local-mount"],
  },
  {
    id: "sponsorship.local-mount-admin-write",
    category: "application_service",
    implementationPath: "src/server/sponsorship/local-sponsorship.ts",
    operation: "changeLocalSponsor",
    surface: "changeLocalSponsor",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact selected signed fixture grant/session, canonical finite draft/version and single-request bound current proof; existing locked repository/A6.",
    requiredNegativeTestIds: ["sponsorship.local-mount"],
  },
  {
    id: "sponsorship.local-mount-student-read",
    category: "application_service",
    implementationPath: "src/server/sponsorship/local-sponsorship.ts",
    operation: "readLocalStudentSponsor",
    surface: "readLocalStudentSponsor",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Own selected verified synthetic student, exact persisted approved material/flight/current sponsor, finite policy and minimal canonical broad card.",
    requiredNegativeTestIds: ["sponsorship.local-mount"],
  },
  {
    id: "sponsorship.local-mount-post",
    category: "route",
    implementationPath: "src/app/api/local/sponsorship/route.ts",
    operation: "POST",
    surface: "POST /api/local/sponsorship",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Disabled by default exact fixture and origin; bounded strict action forwarded to current own session/tenant checks.",
    requiredNegativeTestIds: ["sponsorship.local-mount"],
  },
  {
    id: "sponsorship.local-mount-admin-page",
    category: "route",
    implementationPath: "src/app/(publisher)/publisher/sponsorship/page.tsx",
    operation: "default",
    surface: "GET /publisher/sponsorship",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Current authenticated MFA own synthetic Tenant/grant admin page, no raw grant/actor/secret returned.",
    requiredNegativeTestIds: ["sponsorship.local-mount"],
  },
  {
    id: "sponsorship.placement-draft-create",
    category: "repository",
    implementationPath: "src/server/repositories/sponsorship-draft-repository.ts",
    surface: "createSponsorPlacementDraft",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Unexposed local exact Tenant/member/module/current conceptual synthetic authority, Sponsor/Campus locks, bound fresh synthetic save evidence and mandatory same-transaction marker, draft only.",
    requiredNegativeTestIds: ["sponsorship.repository-scope","sponsor-placements.persistence"],
    operation: "createSponsorPlacementDraft",
  },
  {
    id: "sponsorship.placement-draft-change",
    category: "repository",
    implementationPath: "src/server/repositories/sponsorship-draft-repository.ts",
    surface: "changeSponsorPlacementDraft",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Unexposed local scoped Sponsor reference then Sponsor/Campus/Placement locks with exact rebind, current authority/clock and next revision synthetic policy, exact draft and transaction marker only.",
    requiredNegativeTestIds: ["sponsorship.repository-scope","sponsor-placements.persistence"],
    operation: "changeSponsorPlacementDraft",
  },
  {
    id: "sponsorship.placement-approval",
    category: "repository",
    implementationPath: "src/server/repositories/sponsorship-draft-repository.ts",
    surface: "approveSponsorPlacementDraft",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Unexposed local exact scoped current actor and version-bound synthetic dual grant when same creator, session-bound stepup, Sponsor/Campus/Placement rebind, canonical unchanged material, current synthetic policy/eligibility and atomic synthetic marker; no actual authority.",
    requiredNegativeTestIds: ["sponsorship.repository-scope","sponsor-placements.persistence"],
    operation: "approveSponsorPlacementDraft",
  },
  {
    id: "sponsorship.placement-suspension",
    category: "repository",
    implementationPath: "src/server/repositories/sponsorship-draft-repository.ts",
    surface: "suspendSponsorPlacement",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Unexposed local own Tenant/current scoped synthetic suspend authority and exact locked approved placement/version; known disabled module safety-only, preserves approval/material, same-transaction synthetic marker; no actual grant or resume.",
    requiredNegativeTestIds: ["sponsorship.repository-scope","sponsor-placements.persistence"],
    operation: "suspendSponsorPlacement",
  },
  {
    id: "play.local-workspace",
    category: "infrastructure",
    implementationPath: "src/server/play/play-engineering-workspace.ts",
    operation: "isIsolatedPlayEngineeringWorkspace",
    surface: "isIsolatedPlayEngineeringWorkspace",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Exact unique loopback, test-only nonce and synthetic engineering gate; no DB or identity access.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Gate is environment accident prevention only; no Tenant authority.",
  },
  {
    id: "play.fixture-evidence",
    category: "application_service",
    implementationPath: "src/server/play/play-fixture-evidence.ts",
    operation: "readPlayFixtureEvidence",
    surface: "readPlayFixtureEvidence",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Disposable synthetic content port only, validates exact Tenant/edition/snapshot/revision and same canonical question content; purpose-separated keys stay server-side. Production denies.",
    requiredNegativeTestIds: ["play.local-scope"],
  },
  {
    id: "play.session-guard",
    category: "application_service",
    implementationPath: "src/server/play/play-session-guard.ts",
    operation: "readPlaySessionGuard",
    surface: "readPlaySessionGuard",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Uncached provider session binds own subject only; selected Membership is separately verified and locked by caller; account-wide current-role boolean only for that subject and current MFA requirement; exact account/factor/session tuple held through scoped transaction.",
    requiredNegativeTestIds: ["play.local-scope"],
  },
  {
    id: "play.read",
    category: "application_service",
    implementationPath: "src/server/play/play-workspace.ts",
    operation: "readPlayWorkspace",
    surface: "readPlayWorkspace",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Current signed subject and selected verified Membership; Quiz edition and own XP reads recheck exact session; only own aggregate state, no foreign or answer content.",
    requiredNegativeTestIds: ["play.local-scope"],
  },
  {
    id: "play.start",
    category: "application_service",
    implementationPath: "src/server/play/play-workspace.ts",
    operation: "startPlayQuiz",
    surface: "startPlayQuiz",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Server-bound subject/Membership and current or grace edition resolved from trusted current selected Tenant, transaction-local provider proof; only projected question fields.",
    requiredNegativeTestIds: ["play.local-scope"],
  },
  {
    id: "play.finalize",
    category: "application_service",
    implementationPath: "src/server/play/play-workspace.ts",
    operation: "finalizePlayQuiz",
    surface: "finalizePlayQuiz",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Current signed private selected Tenant/Membership and resource; exact source, generation, receipt, cap and current session locked by repositories. No client authority or foreign receipt.",
    requiredNegativeTestIds: ["play.local-scope"],
  },
  {
    id: "play.student-route",
    category: "route",
    implementationPath: "src/app/(student)/play/page.tsx",
    operation: "default",
    surface: "GET /play",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Only isolated synthetic engineering target, no user-provided Tenant; signed selected Membership rechecked independently on each action; no real route authority outside fixture.",
    requiredNegativeTestIds: ["play.local-scope"],
  },
  {
    id: "quiz.start-resume",
    category: "repository",
    implementationPath: "src/server/repositories/quiz-repository.ts",
    surface: "startOrResumeOwnQuiz",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact server-owned selected Tenant and current own verified Membership/module reread before scoped edition/source; current snapshot provenance synthetic-only, serialized source creation, question-only output.",
    requiredNegativeTestIds: ["quiz.repository-own-scope","quiz-attempts.persistence"],
    operation: "startOrResumeOwnQuiz",
  },
  {
    id: "quiz.own-result",
    category: "repository",
    implementationPath: "src/server/repositories/quiz-repository.ts",
    surface: "readOwnQuizResultProjection",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact active current Tenant/module/own verified Membership and logical result projection; no receipt, answer content or key provider read, no cross-Tenant behavior.",
    requiredNegativeTestIds: ["quiz.repository-own-scope","quiz-retry-receipts.persistence"],
    operation: "readOwnQuizResultProjection",
  },
  {
    id: "quiz.finalize",
    category: "repository",
    implementationPath: "src/server/repositories/quiz-repository.ts",
    surface: "finalizeOwnQuiz",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact current scope/edition/generation and approved synthetic provenance, common cap lock last, server DB time, atomic result/receipt/typed claim/ledger; completed retry own-only and expiry no receipt/key query.",
    requiredNegativeTestIds: ["quiz.repository-own-scope","quiz.cap-lock","quiz-completion-sources.persistence"],
    operation: "finalizeOwnQuiz",
  },
  {
    id: "sponsorship.audit-append",
    category: "repository",
    implementationPath: "src/server/repositories/audit-event-repository.ts",
    surface: "DrizzleAuditEventRepository.appendSponsorshipMutationInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Local unexposed closed Sponsor/Placement scoped actor and exact persisted revision/state/timestamp facts, verified current Tenant chain head and same-transaction signed append under existing business Tenant lock. Synthetic authority/key proof only; no real role or composition.",
    requiredNegativeTestIds: ["sponsorship.audit-append-scope","audit.persistence"],
    operation: "DrizzleAuditEventRepository.appendSponsorshipMutationInTransaction",
  },
  {
    id: "events.audit-append",
    category: "repository",
    implementationPath: "src/server/repositories/audit-event-repository.ts",
    surface: "DrizzleAuditEventRepository.appendEventMutationInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Event lifecycle audit events append to the same immutable Tenant transaction as the Event mutation.",
    requiredNegativeTestIds: ["audit.persistence"],
    operation: "DrizzleAuditEventRepository.appendEventMutationInTransaction",
  },
  {
    id: "events.authorized-management",
    category: "application_service",
    implementationPath: "src/server/authorization/postgres-authorized-events.ts",
    surface: "PostgresAuthorizedEventManagementExecutor",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Event mutations use exact event.manage event/event, mandatory private current provider MFA and explicit enabled module, reusable PMAFB lock/recheck, current database time and exact same-Tenant atomic audit; only local unexposed management.",
    requiredNegativeTestIds: ["events.authorization"],
  },
  {
    id: "events.pmafb",
    category: "application_service",
    implementationPath: "src/server/authorization/postgres-privileged-mutation-authority.ts",
    surface: "PostgresPrivilegedMutationAuthority.run",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "The reusable PMAFB locks authority rows, mandatory explicit enabled module and current MFA, rechecks proof/authority and DB time. Retraction cannot enter without its exact admitted local actor and dedicated current Publisher grant; no generic fallback.",
    requiredNegativeTestIds: ["events.authorization", "publication.retract"],
    operation: "PostgresPrivilegedMutationAuthority.run",
  },
  ...(["createEvent", "updateEvent", "publishEvent", "postponeEvent", "republishEvent", "cancelEvent"] as const).map((operation) => ({
    id: `events.authorized-${operation}`,
    category: "application_service" as const,
    implementationPath: "src/server/authorization/postgres-authorized-events.ts",
    surface: `PostgresAuthorizedEventManagementExecutor.${operation}`,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "Event mutation requires exact capability, current signed MFA and enabled module and remains inside one Tenant-bound PostgreSQL transaction with exact audit and rollback.",
    requiredNegativeTestIds: ["events.authorization"],
    operation: `PostgresAuthorizedEventManagementExecutor.${operation}`,
  })),
  {
    id: "events.authorized-createOrdinaryDraft",
    category: "application_service",
    implementationPath: "src/server/authorization/postgres-authorized-events.ts",
    surface: "PostgresAuthorizedEventManagementExecutor.createOrdinaryDraft",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Explicit ordinary Members/entire Tenant draft input only, existing signed MFA/module/grant/active campus locks/default restricted verifier, exact transactional audit.",
    requiredNegativeTestIds: ["events.authorization","events.publisher-drafts"],
    operation: "PostgresAuthorizedEventManagementExecutor.createOrdinaryDraft",
  },
  {
    id: "events.authorized-updateOrdinaryDraft",
    category: "application_service",
    implementationPath: "src/server/authorization/postgres-authorized-events.ts",
    surface: "PostgresAuthorizedEventManagementExecutor.updateOrdinaryDraft",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact versioned ordinary proposed input plus locked current ordinary draft state/audience/history and exact Tenant ID/campus; unchanged existing MFA/module/grant/runtime/audit boundary.",
    requiredNegativeTestIds: ["events.authorization","events.publisher-drafts"],
    operation: "PostgresAuthorizedEventManagementExecutor.updateOrdinaryDraft",
  },
  {
    id: "events.authorized-publishOrdinaryDraft",
    category: "application_service",
    implementationPath: "src/server/authorization/postgres-authorized-events.ts",
    surface: "PostgresAuthorizedEventManagementExecutor.publishOrdinaryDraft",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Designated fictional active-campus ordinary saved draft and current version prepared inside existing signed Event authority transaction, current Event time, typed audit and ordinary lifecycle only.",
    requiredNegativeTestIds: ["events.authorization","events.publisher-drafts"],
    operation: "PostgresAuthorizedEventManagementExecutor.publishOrdinaryDraft",
  },
  ...(["saveOrdinaryAttribution","publishOrdinaryAttributedDraft"] as const).map(operation=>({
    id:`events.authorized-${operation}`,
    category:"application_service" as const,
    implementationPath:"src/server/authorization/postgres-authorized-events.ts",
    surface:`PostgresAuthorizedEventManagementExecutor.${operation}`,
    tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact existing fictional same-tenant organiser label and designated ordinary draft/version; existing current event.manage transaction, active campus, exact locked fields, history and typed audit.",
    requiredNegativeTestIds:["events.authorization","events.publisher-drafts"],
    operation:`PostgresAuthorizedEventManagementExecutor.${operation}`,
  })),
  {
    id: "events.local-attribution-fixture",
    category:"application_service",
    implementationPath:"src/server/events/local-event-attribution-fixture.ts",
    surface:"localEventAttributionFixture",
    tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact owned local Event draft/publisher and existing fictional organiser plan, no authority change.",
    requiredNegativeTestIds:["events.authorization","events.publisher-drafts"],
    operation:"localEventAttributionFixture",
  },
  ...(["readPublisherEventAttribution","savePublisherEventAttribution","publishPublisherEventAttribution"] as const).map(operation=>({
    id:`events.local-${operation}`,
    category:"application_service" as const,
    implementationPath:"src/server/events/publisher-event-drafts.ts",
    surface:operation,
    tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact selected current fictional publisher, saved ordinary event and only designated existing same-tenant organiser label; current authority and existing canonical Event transaction.",
    requiredNegativeTestIds:["events.authorization","events.publisher-drafts"],
    operation,
  })),
  {
    id: "events.management",
    category: "application_service",
    implementationPath: "src/application/events/manage-events.ts",
    surface: "EventManagementService",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Event management commands enforce trusted RequestContext, exact Tenant and narrow payload plus separate provider-derived private MFA reference, never client command authority.",
    requiredNegativeTestIds: ["events.management"],
  },
  ...(["createEvent", "editEvent", "publishEvent", "postponeEvent", "republishEvent", "cancelEvent"] as const).map((operation) => ({
    id: `events.management-${operation}`,
    category: "application_service" as const,
    implementationPath: "src/application/events/manage-events.ts",
    surface: `EventManagementService.${operation}`,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "Event management rejects mismatched Tenant or private subject-bound MFA before gateway, uses trusted actor facts, no public transport or added privilege.",
    requiredNegativeTestIds: ["events.management"],
    operation: `EventManagementService.${operation}`,
  })),
  {
    id: "events.rsvp-participation",
    category: "application_service",
    implementationPath: "src/application/events/manage-event-rsvp.ts",
    surface: "EventRsvpService",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Student RSVP and Interest commands accept only the trusted RequestContext plus the narrow command and never use event.manage or client authority.",
    requiredNegativeTestIds: ["event-rsvp.service", "event-rsvp.lifecycle"],
  },
  ...(["changeParticipation", "changeRsvp", "getOwnParticipation", "getCurrentParticipation", "getManagementCounts"] as const).map((operation) => ({
    id: `events.rsvp-participation-${operation}`,
    category: "application_service" as const,
    implementationPath: "src/application/events/manage-event-rsvp.ts",
    surface: `EventRsvpService.${operation}`,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "RSVP application operations validate the trusted context and keep own-state reads and aggregate management counts Tenant-bound.",
    requiredNegativeTestIds: ["event-rsvp.service", "event-rsvp.lifecycle"],
    operation: `EventRsvpService.${operation}`,
  })),
  {
    id: "events.rsvp-participation-listed-own-responses",
    category: "application_service",
    implementationPath: "src/application/events/manage-event-rsvp.ts",
    surface: "readListedOwnResponses",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Bounded list of already authorized events in the trusted selected Tenant; reads only the current student's confirmed own response using the existing own-state service. Incomplete or failed reads never imply no response.",
    requiredNegativeTestIds: ["event-rsvp.service", "event-rsvp.lifecycle"],
    operation: "readListedOwnResponses",
  },
  {
    id: "global.event-engineering-workspace",
    category: "infrastructure",
    implementationPath: "src/server/events/event-engineering-workspace.ts",
    surface: "isIsolatedEventEngineeringWorkspace",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Pure local engineering deployment boundary checks explicit test opt-in and unique loopback disposable target; no Tenant DB lookup.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Environment-only gate before any authenticated Tenant lookup or runtime DB import.",
    operation: "isIsolatedEventEngineeringWorkspace",
  },
  {
    id: "events.publisher-drafts.route",
    category: "route",
    implementationPath: "src/app/(publisher)/publisher/events/page.tsx",
    surface: "PublisherEventsRoute",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact unique isolated nonproduction signed Event route, valid selected tenant/target and current MFA/manage authority; actions independently recheck selection and version. Initial publication only for designated fictional draft, no delivery.",
    requiredNegativeTestIds: ["events.publisher-drafts"],
    operation: "PublisherEventsRoute",
  },
  {
    id: "events.publisher-drafts.read",
    category: "application_service",
    implementationPath: "src/server/events/publisher-event-drafts.ts",
    surface: "readPublisherEventDrafts",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Trusted current signed private MFA + selected active Tenant/current event.manage and explicit module under PMAFB. Bounded ordinary draft projection and active Campus choices only; no targeted/history or other Tenant data.",
    requiredNegativeTestIds: ["events.publisher-drafts"],
    operation: "readPublisherEventDrafts",
  },
  {
    id: "events.publisher-drafts.save",
    category: "application_service",
    implementationPath: "src/server/events/publisher-event-drafts.ts",
    surface: "savePublisherEventDraft",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Fresh signed current selected Tenant/MFA and exact ordinary draft shape/version, existing default Event runtime verifier and Tenant-bound locked writer/audit; no publish/cancel or new privilege.",
    requiredNegativeTestIds: ["events.publisher-drafts"],
    operation: "savePublisherEventDraft",
  },
  {
    id: "events.local-publish-fixture",
    category: "application_service",
    implementationPath: "src/server/events/local-event-publish-fixture.ts",
    surface: "localEventPublishFixture",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact disposable environment and finite fictional Tenant/member/event/campus plan; no query or grant.",
    requiredNegativeTestIds: ["events.publisher-drafts"],
    operation: "localEventPublishFixture",
  },
  {
    id:"events.local-publication-exercise",
    category:"application_service",
    implementationPath:"src/server/events/local-event-publish-fixture.ts",
    operation:"localEventPublicationExercise",
    surface:"localEventPublicationExercise",
    tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Selects one separately designated ordinary fictional publication exercise (RSVP on or off), no authority grant or new query.",
    requiredNegativeTestIds:["events.publisher-drafts"],
  },
  ...(["readPublisherEventPublishPreview", "publishPublisherEventDraft"] as const).map(operation=>({
    id: `events.publisher-local-initial-publish.${operation}`,
    category: "application_service" as const,
    implementationPath: "src/server/events/publisher-event-drafts.ts",
    surface: operation,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "Exact designated saved Event, selected Tenant and current signed existing event.manage; actual normal Event route/service and typed mutation audit.",
    requiredNegativeTestIds: ["events.publisher-drafts","events.authorization"],
    operation,
  })),
  {
    id: "opportunity.publisher-drafts.route",
    category: "route",
    implementationPath: "src/app/(publisher)/publisher/opportunities/page.tsx",
    surface: "PublisherOpportunitiesRoute",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact isolated engineering target; selected Tenant consistency and signed MFA/manage authority enforced by scoped reader and independently by save.",
    requiredNegativeTestIds: ["opportunity.publisher-drafts"],
    operation: "PublisherOpportunitiesRoute",
  },
  {
    id: "opportunity.student-list.route",
    category: "route",
    implementationPath: "src/app/(student)/opportunities/page.tsx",
    surface: "GET /opportunities",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Request-time selected-Tenant authenticated composition; query Tenant is only a consistency hint and list contains authorized summaries.",
    requiredNegativeTestIds: ["opportunity.student-read"],
    operation: "default",
  },
  {
    id: "opportunity.student-detail.route",
    category: "route",
    implementationPath: "src/app/(student)/opportunities/[opportunityId]/page.tsx",
    surface: "GET /opportunities/:opportunityId",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Request-time selected-Tenant authenticated composition binds resource ID; unavailable and missing detail do not reveal content.",
    requiredNegativeTestIds: ["opportunity.student-read"],
    operation: "default",
  },
  {
    id: "events.student-list.route",
    category: "route",
    implementationPath: "src/app/(student)/events/page.tsx",
    surface: "GET /events",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "The student Event list resolves trusted campus context before the bounded Discover read; tenant query values are consistency hints only.",
    requiredNegativeTestIds: ["events.student-routes"],
    operation: "default",
  },
  {
    id: "events.student-detail.route",
    category: "route",
    implementationPath: "src/app/(student)/events/[eventId]/page.tsx",
    surface: "GET /events/:eventId",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "The student Event detail route resolves trusted campus context before reauthorizing the requested Event; hidden and missing Events share one unavailable state.",
    requiredNegativeTestIds: ["events.student-routes"],
    operation: "default",
  },
  {
    id: "events.student-detail.metadata.route",
    category: "route",
    implementationPath: "src/app/(student)/events/[eventId]/page.tsx",
    surface: "generateMetadata /events/:eventId",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy:
      "Dynamic Event metadata resolves the trusted campus context and Tenant-bound Event read only for valid IDs; unavailable, hidden, missing, malformed, or failed reads return the fixed generic title without exposing Event or query values.",
    requiredNegativeTestIds: ["events.student-routes"],
    operation: "generateMetadata",
  },
  {
    id: "events.student-rsvp-action",
    category: "route",
    implementationPath: "src/server/events/student-rsvp-action.ts",
    surface: "Student Event participation Server Action",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Every RSVP submission freshly resolves authenticated student context and derives Tenant, Membership, and identity only from that context before invoking the existing transactional service.",
    requiredNegativeTestIds: ["events.student-rsvp-action"],
    operation: "changeStudentEventParticipationAction",
  },
  {
    id: "events.student-read",
    category: "application_service",
    implementationPath: "src/application/events/read-events.ts",
    surface: "ReadEventService",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Event reads are bounded, lifecycle-aware, derived-past aware, visibility-gated, and audience-evaluated under explicit Tenant scope.",
    requiredNegativeTestIds: ["events.direct", "events.collection"],
  },
  ...(["getEventForRead", "getNotificationEventSources", "listEvents"] as const).map((operation) => ({
    id: `events.read-${operation}`,
    category: "application_service" as const,
    implementationPath: "src/application/events/read-events.ts",
    surface: `ReadEventService.${operation}`,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "Event read operation binds viewer and Tenant before exposing only bounded projections.",
    requiredNegativeTestIds: ["events.direct", "events.collection"],
    operation: `ReadEventService.${operation}`,
  })),
  {
    id: "events.home",
    category: "application_service",
    implementationPath: "src/application/content/campus-home.ts",
    surface: "CampusHomeService Event selection",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Home requests the next eligible upcoming Event through the existing Membership-backed trusted-context seam.",
    requiredNegativeTestIds: ["events.home"],
  },
  {
    id: "events.home-operation",
    category: "application_service",
    implementationPath: "src/application/content/campus-home.ts",
    surface: "CampusHomeService.getFeed Event selection",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Home Event selection is chronological, bounded, and does not broaden the existing Publication Tenant boundary.",
    requiredNegativeTestIds: ["events.home"],
  },
  {
    id: "events.discover",
    category: "application_service",
    implementationPath: "src/application/events/read-events.ts",
    surface: "Discover-consumable Event collection",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Discover consumes only the bounded server-side Event list seam; no new frontend or router is introduced.",
    requiredNegativeTestIds: ["events.discover"],
  },
  {
    id: "event.services.factory",
    category: "infrastructure",
    implementationPath: "src/server/events/create-event-services.ts",
    surface: "createEventServices",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "The factory only wires server-side Event dependencies; all returned resource operations remain Tenant-bound.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "This is a dependency-injection factory with no direct resource query or authority decision; the constructed services enforce Tenant scope.",
    operation: "createEventServices",
  },
  {
    id: "event.rsvp.services.factory",
    category: "infrastructure",
    implementationPath: "src/server/events/create-event-rsvp-services.ts",
    surface: "createEventRsvpServices",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "The RSVP factory only wires server-side dependencies; returned participation operations enforce trusted identity and Tenant scope.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "This is a dependency-injection factory with no direct resource query or authority decision; constructed RSVP services enforce the approved participation boundary.",
    operation: "createEventRsvpServices",
  },
  {
    id: "auth.persistence.users",
    category: "model",
    implementationPath: "src/server/db/schema/auth.ts",
    surface: "auth_users",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Global credentials and account identity contain no Tenant-owned behavioral or Membership state.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "The table stores Better Auth’s global authentication identity and is intentionally Tenant-neutral.",
    databaseObjectName: "auth_users",
  },
  {
    id: "auth.persistence.sessions",
    category: "model",
    implementationPath: "src/server/db/schema/auth.ts",
    surface: "auth_sessions",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Sessions are global authentication state and are never used as Tenant resource ownership.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "The table stores revocable global authentication sessions only.",
    databaseObjectName: "auth_sessions",
  },
  {
    id: "auth.persistence.accounts",
    category: "model",
    implementationPath: "src/server/db/schema/auth.ts",
    surface: "auth_accounts",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Credential/provider records are global authentication state with no Tenant relation.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "The table stores global Better Auth credential records only.",
    databaseObjectName: "auth_accounts",
  },
  {
    id: "auth.persistence.verifications",
    category: "model",
    implementationPath: "src/server/db/schema/auth.ts",
    surface: "auth_verifications",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Verification tokens are global authentication state and do not encode Tenant authority.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "The table stores Better Auth verification tokens only.",
    databaseObjectName: "auth_verifications",
  },
  {
    id: "auth.persistence.two-factors",
    category: "model",
    implementationPath: "src/server/db/schema/auth.ts",
    surface: "auth_two_factors",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "MFA secrets and recovery data belong only to global authentication; never to Tenant authority or Membership.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Better Auth global MFA credential records contain no Tenant ownership.",
    databaseObjectName: "auth_two_factors",
  },
  {
    id: "global.hosted-proof.contract",
    category: "infrastructure",
    implementationPath: "src/server/config/local-hosted-proof-contract.ts",
    surface: "readLocalHostedTestContract",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Only explicit local production-mode proof, exact HTTPS loopback and distinct disposable DB/login identity; optional local-learner proof additionally refuses platform deployment context. Ordinary production, remote, engineering-fixture and migration-input combinations fail closed. Dedicated contract unit tests cover rejection.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Pure server configuration parsing returns only the scoped local proof identity and origin; no Tenant query, secret, privilege or remote admission.",
    operation: "readLocalHostedTestContract",
  },
  {
    id: "global.hosted-proof.database",
    category: "infrastructure",
    implementationPath: "src/server/auth/local-hosted-proof-database.ts",
    surface: "verifyLocalHostedTestDatabase",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Exact owned local proof DB and restricted session-only login, immutable fixture marker, count-only two fictional preseeded verified accounts and zero role grants. Extended explicit local learner proof additionally requires exact read-only table/policy/access inventory and bounded fictional scope counts for notices, XP, opportunities and inbox. No domain writes, tenant row return or provider authority. Dedicated database boundary tests reject mismatched, elevated, nonfictional, missing or unavailable evidence.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Only boolean admission for the exact local disposable fictional fixture; aggregate grant absence is a fixture containment observation, never a Tenant capability or resource read.",
    operation: "verifyLocalHostedTestDatabase",
  },
  {
    id: "global.hosted-proof.auth",
    category: "infrastructure",
    implementationPath: "src/server/auth/auth.ts",
    surface: "getLocalHostedStudentAuth",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Separate local-only real session provider after exact endpoint and catalog proof; scoped student read callers only, ordinary production getAuth and privileged/mutation paths untouched. Existing tenant context resolver still decides every selected campus.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Authentication provider for precisely two fictional local test accounts; no Tenant resource query or role grant, no remote admission.",
    operation: "getLocalHostedStudentAuth",
  },
  {
    id: "global.remote-hosted.contract",
    category: "infrastructure",
    implementationPath: "src/server/config/remote-hosted-proof-contract.ts",
    surface: "readRemoteHostedTestContract",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Reads reviewed source/site/DB/role/TLS configuration only; unqualified build and wrong scope rejected.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Returns only non-secret exact global deployment and database identity, no tenant data or authority.",
    operation: "readRemoteHostedTestContract",
  },
  {
    id: "global.remote-hosted.pool",
    category: "infrastructure",
    implementationPath: "src/server/config/remote-hosted-proof-contract.ts",
    surface: "readRemoteHostedPoolConfig",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Builds strict certificate-verified, bounded pg client options only after accepted exact deployment/role. The awaited connection hook confirms fixed role/session settings before any application query. No socket created by parser.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Server-only database client infrastructure, no tenant data query or capability grant; options are not exposed.",
    operation: "readRemoteHostedPoolConfig",
  },
  {
    id: "global.remote-hosted.build",
    category: "infrastructure",
    implementationPath: "src/server/config/remote-hosted-build-identity.ts",
    surface: "reviewedRemoteHostedBuild",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Returns the private encoded build identity only if its exact byte digest matches the reviewed immutable source pin. No unpinned environment or request field can grant admission.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Global exact reviewed fictional build provenance only.",
    operation: "reviewedRemoteHostedBuild",
  },
  {
    id: "global.hosted-proof.selector",
    category: "infrastructure",
    implementationPath: "src/server/config/hosted-read-proof-contract.ts",
    surface: "readHostedStudentProofContract",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Combines unchanged exact local proof and separate reviewed remote mode; only existing explicitly read-only student surfaces consume it.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Pure global configuration selection, not a session or tenant capability.",
    operation: "readHostedStudentProofContract",
  },
  {
    id: "global.remote-hosted.database",
    category: "infrastructure",
    implementationPath: "src/server/auth/remote-hosted-proof-database.ts",
    surface: "verifyRemoteHostedTestDatabase",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Restricted login/catalog, exact source/site/provider-bound marker, count-only two invented accounts/campuses/memberships, exact original zero-notice mission OR separately exact deterministic fictional notice fixture revision; no grants or domain writes; dedicated stage only, fail closed.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Returns boolean admission from metadata, exact fixture count and complete optional fictional row/criterion equality assertions; no resource record, personal field, role authority or provider mutation.",
    operation: "verifyRemoteHostedTestDatabase",
  },
  {
    id: "global.remote-learner.database",
    category: "infrastructure",
    implementationPath: "src/server/auth/remote-learner-proof-database.ts",
    surface: "verifyRemoteLearnerDatabase",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Exact new remote synthetic marker and narrow dedicated role, fixed two fictional anchors, fresh catalog, exact known row equality. No actual tenant record returned to callers, no grant or writes.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Only boolean stage admission, not a resource reader or tenant capability; dedicated strict contract and actual PostgreSQL rejection tests.",
    operation: "verifyRemoteLearnerDatabase",
  },
  {
    id: "global.remote-learner-v4.database",
    category: "infrastructure",
    implementationPath: "src/server/auth/remote-learner-v4-database.ts",
    surface: "verifyRemoteLearnerV4Database",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Restricted exact V4 remote catalog, marker, independently committed original fictional anchors and complete deterministic v4 rows; boolean only.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Fictional-only exact stage admission or pure owner preparation; no tenant-facing resource authority, write or grant.",
    operation: "verifyRemoteLearnerV4Database",
  },
  {
    id: "global.local-learner-v4.database",
    category: "infrastructure",
    implementationPath: "src/server/auth/remote-learner-v4-database.ts",
    surface: "verifyLocalLearnerV4Database",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Isolated loopback-only exact V4 marker and distinct local identity, same complete catalog and row gate; boolean only.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Fictional-only exact stage admission or pure owner preparation; no tenant-facing resource authority, write or grant.",
    operation: "verifyLocalLearnerV4Database",
  },
  {
    id: "global.learner-v4.owner-anchor-query",
    category: "infrastructure",
    implementationPath: "src/server/auth/remote-learner-v4-database.ts",
    surface: "v4OwnerAnchorQuery",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Pure prepared query specification for the separate local owner rehearsal; never opens a connection or returns a record in an application route.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Fictional-only exact stage admission or pure owner preparation; no tenant-facing resource authority, write or grant.",
    operation: "v4OwnerAnchorQuery",
  },
  {
    id: "global.remote-learner.exact-rows",
    category: "infrastructure",
    implementationPath: "src/server/auth/remote-learner-exact-rows.ts",
    surface: "verifyRemoteLearnerExactRows",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Called only after exact catalog and marker proof, repeats dedicated role and full stage marker; fixed equality queries return only boolean and no writes.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Closed synthetic fixture equality check, never a general tenant data or authority read.",
    operation: "verifyRemoteLearnerExactRows",
  },
  {
    id: "global.remote-hosted.auth",
    category: "infrastructure",
    implementationPath: "src/server/auth/auth.ts",
    surface: "getRemoteHostedStudentAuth",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Separate encrypted-cookie student proof provider after exact origin, reviewed build, narrow database proof. Default production getAuth and all privileged/mutation paths remain unchanged.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Authentication only for two reviewed fictional accounts; existing tenant context resolver governs selected university. No tenant resource query returned or grant.",
    operation: "getRemoteHostedStudentAuth",
  },
  {
    id: "global.auth.provider",
    category: "infrastructure",
    implementationPath: "src/server/auth/auth.ts",
    surface: "getAuth",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Auth configuration reads global credentials and session state; Tenant access remains behind the request context resolver.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "The provider is shared authentication infrastructure and performs no Tenant resource query.",
    operation: "getAuth",
  },
  {
    id: "global.auth.mfa-session",
    category: "infrastructure",
    implementationPath: "src/server/auth/auth.ts",
    surface: "readCurrentMfaSession",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Reads current authenticated session and verified MFA state only; never grants Tenant access or permits a mutation.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Global authentication preflight returns only server-owned identity and session IDs.",
    operation: "readCurrentMfaSession",
  },
  {
    id: "global.auth.mfa-session-lock",
    category: "infrastructure",
    implementationPath: "src/server/auth/auth.ts",
    surface: "lockCurrentMfaSessionInTransaction",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Locks global account, verified factor and exact session for fresh transaction-local MFA validation; no Tenant capability granted.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Global authentication facts only; Tenant authority must be checked separately.",
    operation: "lockCurrentMfaSessionInTransaction",
  },
  {
    id: "global.auth.route",
    category: "route",
    implementationPath: "src/app/api/auth/[...all]/route.ts",
    surface: "POST /api/auth/sign-in/email and /api/auth/two-factor/verify-totp",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "The allowlisted Auth route validates credentials or a TOTP challenge and returns only global session state.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Sign-in creates global authentication state and does not select or enumerate Tenants.",
    operation: "POST",
  },
  {
    id: "publication.ordinary-management-route",
    category: "route",
    implementationPath: "src/app/(publisher)/publisher/publications/page.tsx",
    surface: "PublisherPublicationsRoute",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Dedicated local engineering Auth test target only. Current session, selected Tenant and exact edit or separately admitted local retract authority are independently rechecked; production fails closed.",
    requiredNegativeTestIds: ["publication.edit", "publication.retract"],
    operation: "PublisherPublicationsRoute",
  },
  {
    id: "publication.ordinary-draft-read",
    category: "application_service",
    implementationPath: "src/server/publications/read-ordinary-publication-drafts.ts",
    surface: "readOrdinaryPublicationDrafts",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Ordinary draft list/detail and minimal selected university name are restricted to exact current MFA, verified Membership, same-Tenant enabled Publication module and current edit authority within the existing locked transaction boundary; no label on denial.",
    requiredNegativeTestIds: ["publication.edit"],
    operation: "readOrdinaryPublicationDrafts",
  },
  {
    id: "publication.local-fixture",
    category: "application_service",
    implementationPath: "src/server/publications/local-publication-fixture.ts",
    surface: "localPublicationFixture",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact disposable development workspace and two fictional campus plans only; no database action.",
    requiredNegativeTestIds: ["publication.create", "publication.publish"],
    operation: "localPublicationFixture",
  },
  {
    id: "publication.local-retraction-actor",
    category: "application_service",
    implementationPath: "src/server/publications/local-publication-fixture.ts",
    surface: "isLocalPublicationRetractionActor",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact development-only retraction flag with an exact configured actor tuple; never a grant.",
    requiredNegativeTestIds: ["publication.retract"],
    operation: "isLocalPublicationRetractionActor",
  },
  {
    id: "publication.local-publisher",
    category: "application_service",
    implementationPath: "src/server/publications/local-publication-publishing.ts",
    surface: "getLocalPublicationPublisher",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact finite fictional publisher, current real MFA and existing resolved selected Tenant Membership; no new grant.",
    requiredNegativeTestIds: ["publication.create", "publication.publish"],
    operation: "getLocalPublicationPublisher",
  },
  {
    id: "publication.local-preview",
    category: "application_service",
    implementationPath: "src/server/publications/local-publication-publishing.ts",
    surface: "readLocalPublicationPreview",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Existing protected ordinary draft and audience readiness on the exact saved version; current publish authority and fictional office.",
    requiredNegativeTestIds: ["publication.edit", "publication.publish"],
    operation: "readLocalPublicationPreview",
  },
  {
    id: "publication.local-reuse-read",
    category: "application_service",
    implementationPath: "src/server/publications/local-publication-publishing.ts",
    surface: "readLocalReusablePublicationDraft",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact fictional Publisher; existing locked create authority and protected same-Tenant ordinary edit reader; exact own office and current requested version, only editable content for an unsaved form.",
    requiredNegativeTestIds: ["publication.create", "publication.edit"],
    operation: "readLocalReusablePublicationDraft",
  },
  {
    id: "publication.local-publish",
    category: "application_service",
    implementationPath: "src/server/publications/local-publication-publishing.ts",
    surface: "publishLocalOrdinaryPublication",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact current fictional Publisher and ordinary saved draft; existing real version/count checked atomic publish gateway and typed audit.",
    requiredNegativeTestIds: ["publication.edit", "publication.publish"],
    operation: "publishLocalOrdinaryPublication",
  },
  {
    id: "publication.local-report-read",
    category: "application_service",
    implementationPath: "src/server/publications/local-publication-report.ts",
    surface: "readLocalPublicationReport",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Only exact finite fictional student and current existing canonical publication reader; current own report-version receipt only.",
    requiredNegativeTestIds: ["home.detail"],
    operation: "readLocalPublicationReport",
  },
  {
    id: "publication.local-report-submit",
    category: "application_service",
    implementationPath: "src/server/publications/local-publication-report.ts",
    surface: "submitLocalPublicationReport",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact disposable current fictional student and ordinary published version; current canonical student detail and same-scope persisted once-only report receipt. No normal migration or moderation.",
    requiredNegativeTestIds: ["home.detail"],
    operation: "submitLocalPublicationReport",
  },
  {
    id: "publication.local-correction-read",
    category: "application_service",
    implementationPath: "src/server/publications/local-publication-correction.ts",
    surface: "readLocalPublishedPublications",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact disposable fictional publisher and existing edit authority, only own current ordinary published office items.",
    requiredNegativeTestIds: ["publication.edit"],
    operation: "readLocalPublishedPublications",
  },
  {
    id: "publication.local-correction",
    category: "application_service",
    implementationPath: "src/server/publications/local-publication-correction.ts",
    surface: "correctLocalPublishedPublication",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Existing mandatory publication.edit PMAFB transaction and exact current version, title/body only; actual prior local history and minimized typed A6 in same transaction. No retraction or actual role change.",
    requiredNegativeTestIds: ["publication.edit"],
    operation: "correctLocalPublishedPublication",
  },
  {
    id: "publication.local-correction-audit",
    category: "repository",
    implementationPath: "src/server/repositories/audit-event-repository.ts",
    surface: "DrizzleAuditEventRepository.appendLocalPublicationRevisionInTransaction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact disposable correction or separately admitted retraction marker, current revision and scoped prior history; typed minimized A6 and existing chain signing under locked corresponding edit/retract authority, no real activation.",
    requiredNegativeTestIds: ["publication.edit", "publication.retract"],
    operation: "DrizzleAuditEventRepository.appendLocalPublicationRevisionInTransaction",
  },
  ...(["canRetractLocalPublications", "readLocalRetractionPreview", "retractLocalPublishedPublication"] as const).map(operation => ({
    id: `publication.local-retraction-${operation}`,
    category: "application_service" as const,
    implementationPath: "src/server/publications/local-publication-retraction.ts",
    surface: operation,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "Exact local fixture actor, dedicated current canonical publication.retract Publisher grant, mandatory enabled module and MFA; preview and own-office saved version locked in current Tenant. Archive/history/A6 atomic; no real activation.",
    requiredNegativeTestIds: ["publication.retract"],
    operation,
  })),
  {
    id: "publication.ordinary-form-save",
    category: "application_service",
    implementationPath: "src/server/publications/save-ordinary-publication-draft.ts",
    surface: "saveOrdinaryPublicationDraft",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Internal engineering composition resolves the exact current MFA session and explicit Tenant Membership before routing ordinary form inputs through existing atomic create/edit services.",
    requiredNegativeTestIds: ["publication.create", "publication.edit"],
    operation: "saveOrdinaryPublicationDraft",
  },
  {
    id: "auth.student-home-context",
    category: "application_service",
    implementationPath: "src/server/context/student-home-context.ts",
    surface: "resolveStudentHomeContext",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Server-owned Auth identity resolves exactly one explicit Tenant slug through the existing identity-plus-Tenant Membership seam.",
    requiredNegativeTestIds: ["auth.student-context"],
    operation: "resolveStudentHomeContext",
  },
  {
    id: "auth.actions.select-university",
    category: "application_service",
    implementationPath: "src/server/auth/actions.ts",
    surface: "selectUniversityAction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Selection persists only after the authenticated user resolves to one active Tenant and verified Membership.",
    requiredNegativeTestIds: ["auth.student-context"],
    operation: "selectUniversityAction",
  },
  {
    id: "auth.own-university-choices",
    category: "application_service",
    implementationPath: "src/server/auth/read-own-university-choices.ts",
    surface: "readOwnUniversityChoices",
    tenantScope: "ACCOUNT_SELF_MEMBERSHIP_DISCOVERY",
    isolationStrategy: "Current uncached, provider-signed subject only; active Tenant and verified Membership join; bounded slug/name projection, no caller identifiers.",
    requiredNegativeTestIds: ["auth.own-university-choices"],
    operation: "readOwnUniversityChoices",
  },
  {
    id: "auth.own-university-selector",
    category: "route",
    implementationPath: "src/app/(auth)/select-university/page.tsx",
    surface: "SelectUniversityPage",
    tenantScope: "ACCOUNT_SELF_MEMBERSHIP_DISCOVERY",
    isolationStrategy: "Request-bound own-account choices only; independent existing selection action rechecks current subject and Tenant. No implicit selection.",
    requiredNegativeTestIds: ["auth.own-university-choices"],
    operation: "default",
  },
  {
    id: "auth.local-invitation-post",
    category: "route",
    implementationPath: "src/app/api/local/university-join/route.ts",
    operation: "POST",
    surface: "POST /api/local/university-join",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Signed fixture actor and strict same-origin proof; SQL chooses and locks exactly the invitation Tenant; client identity/Tenant/grant fields are not accepted.",
    requiredNegativeTestIds: ["auth.local-invitation"],
  },
  {
    id: "auth.local-invitation-page",
    category: "route",
    implementationPath: "src/app/(auth)/join-university/page.tsx",
    operation: "default",
    surface: "GET /join-university",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Only signed fictional account on the exact local fixture. No Tenant projection until the exact authorized invitation preview.",
    requiredNegativeTestIds: ["auth.local-invitation"],
  },
  {
    id: "auth.local-invitation-fixture",
    category: "application_service",
    implementationPath: "src/server/auth/local-university-join.ts",
    operation: "localUniversityJoinFixture",
    surface: "localUniversityJoinFixture",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Local fixture only, separate restricted writer; no database or tenant reads.",
    requiredNegativeTestIds: ["auth.local-invitation"],
  },
  {
    id: "auth.local-invitation-actor",
    category: "application_service",
    implementationPath: "src/server/auth/local-university-join.ts",
    operation: "currentLocalUniversityJoinActor",
    surface: "currentLocalUniversityJoinActor",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Provider-signed own current synthetic account only; no input actor, no tenant context or data.",
    requiredNegativeTestIds: ["auth.local-invitation"],
  },
  {
    id: "auth.local-invitation-limit",
    category: "application_service",
    implementationPath: "src/server/auth/local-university-join.ts",
    operation: "allowLocalUniversityJoinAttempt",
    surface: "allowLocalUniversityJoinAttempt",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Bounded fixture requests per provider-signed subject, independent of requested or selected Tenant.",
    requiredNegativeTestIds: ["auth.local-invitation"],
  },
  {
    id: "auth.local-invitation-input",
    category: "application_service",
    implementationPath: "src/server/auth/local-university-join.ts",
    operation: "readLocalUniversityJoinInput",
    surface: "readLocalUniversityJoinInput",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact bounded code/confirmation shape; neither accepts customer-supplied tenant, identity, assurance or role.",
    requiredNegativeTestIds: ["auth.local-invitation"],
  },
  {
    id: "auth.local-invitation-execute",
    category: "application_service",
    implementationPath: "src/server/auth/local-university-join.ts",
    operation: "executeLocalUniversityJoin",
    surface: "executeLocalUniversityJoin",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Pinned restricted fixture login calls only the parameterized target-derived invitation routine, preserving authoritative Tenant, live subject/session and membership lack of prior claim through database locks.",
    requiredNegativeTestIds: ["auth.local-invitation"],
  },
  {
    id: "global.auth.local-mfa-fixture",
    category: "application_service",
    implementationPath: "src/server/auth/local-mfa-fixture.ts",
    operation: "localMfaFixture",
    surface: "localMfaFixture",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Static isolated synthetic Auth fixture configuration only, no tenant data read or route authority.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Static isolated synthetic Auth fixture configuration only, no tenant data read or route authority.",
  },
  {
    id: "global.auth.local-mfa-serial",
    category: "application_service",
    implementationPath: "src/server/auth/local-mfa-fixture.ts",
    operation: "serializeLocalMfa",
    surface: "serializeLocalMfa",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Process-global local synthetic Auth-operation sequencing, no tenant data access; unchanged baseline outside exact fixture.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Process-global local synthetic Auth-operation sequencing, no tenant data access; unchanged baseline outside exact fixture.",
  },
  {
    id: "global.auth.local-mfa-latch",
    category: "application_service",
    implementationPath: "src/server/auth/local-mfa-fixture.ts",
    operation: "latchLocalMfaUnavailable",
    surface: "latchLocalMfaUnavailable",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Local-only global account-security failure latch, no business data or tenant authority.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Local-only global account-security failure latch, no business data or tenant authority.",
  },
  {
    id: "global.auth.local-account-security-read",
    category: "route",
    implementationPath: "src/app/api/local/account-security/route.ts",
    operation: "GET",
    surface: "GET",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Only current signed global account security status in the exact disposable environment, no tenant membership or business data.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Only current signed global account security status in the exact disposable environment, no tenant membership or business data.",
  },
  {
    id: "global.auth.local-account-security-mutate",
    category: "route",
    implementationPath: "src/app/api/local/account-security/route.ts",
    operation: "POST",
    surface: "POST",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Only provider-authenticated exact fixture account initial enrollment or recovery, own sessions/challenges, or current authenticator check; no tenant authority or business mutation.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Only provider-authenticated exact fixture account initial enrollment or recovery, own sessions/challenges, or current authenticator check; no tenant authority or business mutation.",
  },
  {
    id: "global.auth.local-account-security-page",
    category: "route",
    implementationPath: "src/app/(auth)/account-security/page.tsx",
    operation: "default",
    surface: "default",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "Guarded local account-security UI only, no tenant resource access; signed state resolved independently through existing Auth.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Guarded local account-security UI only, no tenant resource access; signed state resolved independently through existing Auth.",
  },
  {
    id: "notification.local-fixture-plan",
    category: "application_service",
    implementationPath: "src/server/notifications/local-notifications-fixture.ts",
    surface: "localNotificationsFixture",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact owned disposable development workspace and two designated synthetic membership plans; never a delivery authority.",
    requiredNegativeTestIds: ["events.student-routes"],
    operation: "localNotificationsFixture",
  },
  {
    id: "notification.fictional-inbox-admission",
    category: "notification",
    implementationPath: "src/server/notifications/hosted-fictional-inbox.ts",
    operation: "hostedFictionalInboxProof",
    surface: "hostedFictionalInboxProof",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Allows only the disposable local learner-proof to proceed to signed tenant and membership checks; does not access receipt data or confer tenant authority.",
    requiredNegativeTestIds: ["events.student-routes","events.direct"],
  },
  ...(["readHostedFictionalInboxBell","readHostedFictionalInbox"] as const).map(operation=>({
    id: `notification.hosted-fictional-${operation}`,
    category: "notification" as const,
    implementationPath: "src/server/notifications/hosted-fictional-inbox.ts",
    operation,
    surface: operation,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "Exact local learner-proof only, own active verified Membership, role-checked bounded SQL and fresh authorized source projection; no write, remote admission or delivery.",
    requiredNegativeTestIds: ["events.student-routes","events.direct"],
  })),
  ...(["readLocalNotificationBell","readLocalNotificationCentre","applyLocalNotificationCommand"] as const).map(operation=>({
    id: `notification.local-${operation}`,
    category: "notification" as const,
    implementationPath: "src/server/notifications/local-notifications.ts",
    surface: operation,
    tenantScope: "TENANT_SCOPED" as const,
    isolationStrategy: "Only actual current selected fictional Membership's persisted historical receipt and own read or Boolean preference; canonical current Event reader, no production grant or sender.",
    requiredNegativeTestIds: ["events.student-routes","events.direct"],
    operation,
  })),
  {
    id: "notification.local-centre-route",
    category: "route",
    implementationPath: "src/app/(student)/notifications/page.tsx",
    operation: "default",
    surface: "GET /notifications and own notification form",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Local signed own membership consumer and source resolution; fictional hosted learner variant is read-only and never exposes the local actions; no producer or delivery exposure.",
    requiredNegativeTestIds: ["events.student-routes","events.direct"],
  },
  {
    id: "notification.local-centre-plans",
    category: "application_service",
    implementationPath: "src/server/notifications/local-notifications-fixture.ts",
    operation: "localNotificationCentrePlans",
    surface: "localNotificationCentrePlans",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Separate owned local Phase A or exact fictional cancellation, first postponement or separately approved reliability plans only; actual current own membership resolved by the centre.",
    requiredNegativeTestIds: ["events.student-routes"],
  },
  {
    id: "event.local-cancellation-fixture",
    category: "application_service",
    implementationPath: "src/server/events/local-event-cancel-fixture.ts",
    operation: "localEventCancelFixture",
    surface: "localEventCancelFixture",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact reviewed owned fictional Event and membership plan, application and separate local effect exercise; not an authority grant.",
    requiredNegativeTestIds: ["events.direct"],
  },
  ...(["readPublisherEventCancellation","cancelPublisherEvent"] as const).map(operation=>({
    id: `event.local-${operation}`,
    category: "application_service" as const,
    implementationPath: "src/server/events/publisher-event-drafts.ts",
    operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact local current ordinary Event preview/cancellation, existing signed authority and canonical source transaction, mandatory durable handoff.",
    requiredNegativeTestIds:["events.direct","events.student-routes"],
  })),
  {
    id:"event.local-ordinary-cancellation",
    category:"application_service",
    implementationPath:"src/server/authorization/postgres-authorized-events.ts",
    operation:"PostgresAuthorizedEventManagementExecutor.cancelOrdinaryLocalEvent",
    surface:"PostgresAuthorizedEventManagementExecutor.cancelOrdinaryLocalEvent",
    tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact approved fictional local Event cancellation and same transaction mandatory notification obligations, unchanged ordinary authority.",
    requiredNegativeTestIds:["events.direct"],
  },
  ...(["localCancellationRecipients","storeLocalCancellationIntent"] as const).map(operation=>({
    id:`notification.local-${operation}`,
    category:"notification" as const,
    implementationPath:"src/server/notifications/local-cancellation-intent.ts",
    operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact ordinary fictional source-locked current RSVP recipients and durable both-channel handoff, no delivery from source.",
    requiredNegativeTestIds:["events.direct"],
  })),
  {
    id:"notification.local-cancellation-mailbox",
    category:"notification",
    implementationPath:"src/server/notifications/local-cancellation-mailbox.ts",
    operation:"localCancellationMailbox",
    surface:"localCancellationMailbox",
    tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Fixed disposable local receiving folder of the exact fictional designated member's campus and slot, no actual email or provider.",
    requiredNegativeTestIds:["events.direct"],
  },
  {
    id:"notification.local-cancellation-delivery",
    category:"notification",
    implementationPath:"src/server/notifications/local-cancellation-delivery.ts",
    operation:"deliverOwnedLocalCancellation",
    surface:"deliverOwnedLocalCancellation",
    tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact separately approved event_cancelled.v1 owned local evaluation after source commit, current eligible member, actual local receipts, no general worker or external send.",
    requiredNegativeTestIds:["events.direct","events.student-routes"],
  },
  ...(["changeStudentState","localEventChangeFixture"] as const).map(operation=>({
    id:`event.local-${operation}`,
    category:"application_service" as const,
    implementationPath:"src/server/events/local-event-change-fixture.ts",
    operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact reviewed owned fictional Event and membership plan/state fixture only, no authority grant.",
    requiredNegativeTestIds:["events.direct"],
  })),
  ...(["readPublisherEventPostponement","postponePublisherEvent"] as const).map(operation=>({
    id:`event.local-${operation}`,
    category:"application_service" as const,
    implementationPath:"src/server/events/publisher-event-drafts.ts",
    operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact fictional current ordinary Event preview/first postponement via existing signed authority and canonical source transaction, scoped in-app handoff only.",
    requiredNegativeTestIds:["events.direct","events.student-routes"],
  })),
  {
    id:"event.local-ordinary-postponement",
    category:"application_service",
    implementationPath:"src/server/authorization/postgres-authorized-events.ts",
    operation:"PostgresAuthorizedEventManagementExecutor.postponeOrdinaryLocalEvent",
    surface:"PostgresAuthorizedEventManagementExecutor.postponeOrdinaryLocalEvent",
    tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact approved first fictional local postponement and same transaction opted-in in-app obligations, unchanged ordinary authority.",
    requiredNegativeTestIds:["events.direct"],
  },
  ...(["localChangeRecipients","storeLocalChangeIntent"] as const).map(operation=>({
    id:`notification.local-${operation}`,
    category:"notification" as const,
    implementationPath:"src/server/notifications/local-event-change-intent.ts",
    operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact owned fictional current opted-in RSVP snapshot and durable in-app handoff only, no delivery from source.",
    requiredNegativeTestIds:["events.direct"],
  })),
  {
    id:"notification.local-event-change-delivery",
    category:"notification",
    implementationPath:"src/server/notifications/local-event-change-delivery.ts",
    operation:"deliverOwnedLocalChange",
    surface:"deliverOwnedLocalChange",
    tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact separately admitted event_changed.v1 owned local in-app evaluation after source commit, current membership and preference, no general worker, failed-delivery retry or external send.",
    requiredNegativeTestIds:["events.direct","events.student-routes"],
  },
  {
    id:"event.local-reliability-fixture",
    category:"application_service",
    implementationPath:"src/server/events/local-event-change-reliability-fixture.ts",
    operation:"localEventChangeReliabilityFixture",
    surface:"localEventChangeReliabilityFixture",
    tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact separately approved owned fictional first postponement reliability exercise only, no real role or authority.",
    requiredNegativeTestIds:["events.direct"],
  },
  {
    id:"notification.local-reliability-intent",
    category:"notification",
    implementationPath:"src/server/notifications/local-event-reliability-intent.ts",
    operation:"storeLocalReliabilityIntent",
    surface:"storeLocalReliabilityIntent",
    tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact fictional source-locked current preference-aware handoff, no delivery in source.",
    requiredNegativeTestIds:["events.direct"],
  },
  ...(["initialOwnedLocalReliability","recoverOwnedLocalReliability","observeOwnedLocalReliability"] as const).map(operation=>({
    id:`notification.local-${operation}`,
    category:"notification" as const,
    implementationPath:"src/server/notifications/local-event-reliability-delivery.ts",
    operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact separately admitted local in-app receiver readiness and one same-identity definitive no-effect recovery; observe completed outcome without a send. No general worker or real provider.",
    requiredNegativeTestIds:["events.direct","events.student-routes"],
  })),
  {
    id: "membership.local-profile-fixture-plan",
    category: "application_service",
    implementationPath: "src/server/membership/local-profile-fixture.ts",
    operation: "localProfileFixture",
    surface: "localProfileFixture",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact isolated synthetic profile reader or explicitly separate owned local correction fixture plan, no production authentication or permission change.",
    requiredNegativeTestIds: ["membership.id-tenant"],
  },
  {
    id: "membership.local-own-profile-read",
    category: "application_service",
    implementationPath: "src/server/membership/read-local-own-profile.ts",
    operation: "readLocalOwnProfile",
    surface: "readLocalOwnProfile",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact selected current fictional own verified Membership from isolated local fixture or separately admitted hosted read-only session and canonical scoped member/audience readers; active same-tenant campus name and academic year only, no editing or raw identities.",
    requiredNegativeTestIds: ["membership.id-tenant","membership.audience-facts"],
  },
  {
    id: "membership.local-own-profile-read.single-request",
    category: "application_service",
    implementationPath: "src/server/membership/read-local-own-profile.ts",
    operation: "readOwnProfileRequest",
    surface: "readOwnProfileRequest",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Single fresh current own server request combines guarded profile projection; foreign, unavailable or unverified scope is denied.",
    requiredNegativeTestIds: ["membership.id-tenant","membership.audience-facts"],
  },
  {
    id: "membership.local-own-profile-route",
    category: "route",
    implementationPath: "src/app/(student)/profile/page.tsx",
    operation: "default",
    surface: "GET /profile",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Actual current signed own fictional membership provenance; exact hosted proof permits read-only projection only; explicitly gated engineering-local own optional/self-declared academic-year correction remains separate. No client identity authority or derived edit.",
    requiredNegativeTestIds: ["membership.id-tenant","membership.audience-facts"],
  },
  {
    id: "membership.local-profile-year-editor",
    category: "application_service",
    implementationPath: "src/server/membership/local-profile-year-correction.ts",
    operation: "readLocalProfileYearEditor",
    surface: "readLocalProfileYearEditor",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Exact separate owned local correction fixture, current signed own verified member/tenant, actual scoped academic-year config; derived years do not gain editing.",
    requiredNegativeTestIds: ["membership.id-tenant","membership.audience-facts"],
  },
  {
    id: "membership.local-profile-year-correction",
    category: "application_service",
    implementationPath: "src/server/membership/local-profile-year-correction.ts",
    operation: "correctLocalOwnProfileYear",
    surface: "correctLocalOwnProfileYear",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Explicit local correction fixture, canonical session/current own verified member and tenant, serializable versioned scoped optional/self-declared year and append-only local history; no derived, role, assurance or lifecycle writes.",
    requiredNegativeTestIds: ["membership.id-tenant","membership.audience-facts"],
  },
  {
    id: "membership.local-profile-year-action",
    category: "application_service",
    implementationPath: "src/server/membership/profile-year-actions.ts",
    operation: "correctProfileYearAction",
    surface: "correctProfileYearAction",
    tenantScope: "TENANT_SCOPED",
    isolationStrategy: "Untrusted tenant/version/year form only; delegates exact current signed local own correction and revalidates only profile on success.",
    requiredNegativeTestIds: ["membership.id-tenant","membership.audience-facts"],
  },
  ...(["localPendingMembershipFixture","localPendingMembershipActor"] as const).map(operation=>({
    id:`membership.local-pending-${operation}`,
    category:"application_service" as const,
    implementationPath:"src/server/membership/local-pending-membership-fixture.ts",
    operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Explicit owned fictional local database and exact enrolled synthetic authenticated subject before choosing a tenant-scoped pending request; no verified membership or privilege.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  ...(["readLocalPendingMembership","submitLocalPendingMembership"] as const).map(operation=>({
    id:`membership.local-pending-${operation}`,
    category:"application_service" as const,
    implementationPath:"src/server/membership/local-pending-membership.ts",
    operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact current synthetic account and chosen active Tenant; only currently scoped catalogue and own membership/request, atomic pending L0 and append-only fixture receipt. No verification or private access.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  {
    id:"membership.local-pending-request-action",
    category:"application_service",
    implementationPath:"src/server/membership/local-pending-membership-actions.ts",
    operation:"submitPendingMembershipAction",surface:"submitPendingMembershipAction",
    tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Untrusted form fields validated against current active Tenant catalogue and exact signed local fixture subject; no verified identity or access.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"membership.local-pending-request-route",
    category:"route",
    implementationPath:"src/app/(student)/membership-request/page.tsx",
    operation:"default",surface:"GET /membership-request",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Actual signed owned fictional local subject only; chosen Tenant is public context not membership. Current own request and bounded active catalogue, no private campus read.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"membership.local-derived-review-actor",
    category:"application_service",
    implementationPath:"src/server/membership/local-derived-review-fixture.ts",
    operation:"localDerivedReviewActor",surface:"localDerivedReviewActor",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact owned local synthetic actor and fixed same-tenant student/reviewer plan only, no canonical grant.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  ...(["readLocalDerivedReview","requestLocalDerivedReview","decideLocalDerivedReview"] as const).map(operation=>({
    id:`membership.local-derived-${operation}`,
    category:"application_service" as const,
    implementationPath:"src/server/membership/local-derived-review.ts",
    operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact active tenant+fixture student or independently current MFA reviewer, current membership version and finite fixed evidence, immutable local request/decision transaction; no real authority or assurance change.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  ...(["submitLocalReviewRequest","submitLocalReviewDecision"] as const).map(operation=>({
    id:`membership.local-derived-${operation}`,
    category:"application_service" as const,
    implementationPath:"src/server/membership/local-derived-review-actions.ts",
    operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Untrusted typed request/explicit current review decision only, exact signed fixture scope and evidence rechecked by server; no client authority.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  {
    id:"membership.local-derived-review-route",
    category:"route",
    implementationPath:"src/app/(student)/profile-review/page.tsx",
    operation:"default",surface:"GET /profile-review",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact current synthetic tenant and signed own review status or independent current MFA reviewer projection only; stale student sees only own minimal status, no private content.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  ...(["localGuildAnalyticsFixture","localGuildAnalyticsActor"] as const).map(operation=>({
    id:`analytics.local-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/analytics/local-guild-analytics-fixture.ts",
    operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact named disposable fictional tenant/viewer/period/floor scope, no canonical Guild or real reporting authority.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  {
    id:"analytics.local-guild-overview-read",category:"analytics",
    implementationPath:"src/server/analytics/local-guild-analytics.ts",
    operation:"readLocalGuildAnalytics",surface:"readLocalGuildAnalytics",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact current signed MFA fixed fictional viewer and active tenant/module before and after; only pre-suppressed aggregate view rows, no pseudonym/event/eligible rows or instrumentation.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"analytics.local-guild-overview-route",category:"route",
    implementationPath:"src/app/(student)/guild-overview/page.tsx",
    operation:"default",surface:"GET /guild-overview",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact fictional local fixed viewer/tenant only, aggregate-only safe masked report, no real access, filters or export.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"membership.local-roster-review-actor",
    category:"application_service",
    implementationPath:"src/server/membership/local-roster-review-fixture.ts",
    operation:"localRosterReviewActor",surface:"localRosterReviewActor",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact separate named fixture and independent current signed fictional actor; reviewer requires current MFA, no real verifier role.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  ...(["readLocalRosterReview","decideLocalRosterReview"] as const).map(operation=>({
    id:`membership.local-roster-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/membership/local-roster-review.ts",
    operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Fixed tenant applicant/current request, existing independent current MFA and owner synthetic authority, exact version and fictional evidence, atomic local typed decision; no canonical role.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  {
    id:"membership.local-roster-review-action",category:"application_service",
    implementationPath:"src/server/membership/local-roster-review-actions.ts",
    operation:"submitLocalRosterDecision",surface:"submitLocalRosterDecision",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact finite request and confirmation only, server rechecks current actor/tenant/version/evidence before decision.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"membership.local-roster-review-route",category:"route",
    implementationPath:"src/app/(student)/membership-roster-review/page.tsx",
    operation:"default",surface:"GET /membership-roster-review",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Current local exact student status or separate current MFA fictional reviewer, no real identity evidence or grant.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"membership.local-roster-claim-mode",category:"application_service",implementationPath:"src/server/membership/local-roster-claim-mode.ts",
    operation:"localRosterClaimConfigured",surface:"localRosterClaimConfigured",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Detect only exact disposable fixture database, deny malformed claim mode instead of treating as ordinary runtime.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  ...(["readLocalClaimStatus","localRosterClaimContextCode"] as const).map(operation=>({
    id:`membership.local-roster-claim-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/membership/local-roster-claim-status.ts",
    operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact local own tenant/member masked claim and freeze status, no raw slot or claimant details. Normal context mode unchanged.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  {
    id:"membership.local-roster-dispute",category:"application_service",
    implementationPath:"src/server/membership/local-roster-review.ts",
    operation:"requestLocalRosterDispute",surface:"requestLocalRosterDispute",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact actual own synthetic held L0 applicant explicit current dispute only; atomic fixture-only linked freeze, no real authority or roster.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"membership.local-roster-dispute-action",category:"application_service",
    implementationPath:"src/server/membership/local-roster-review-actions.ts",
    operation:"submitLocalRosterDispute",surface:"submitLocalRosterDispute",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact finite explicit own current dispute input; canonical server-owned local actor and held/version recheck.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  ...(["localAffiliationConfigured","localAffiliationFixture","localAffiliationActor","localAffiliationReviewActor"] as const).map(operation=>({
    id:`membership.local-affiliation-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/membership/local-affiliation-fixture.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact owned local loopback fixture and current signed own fictional dual-tenant identity only; malformed fixture fails closed and no real role.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  ...(["localAffiliationContextCode","readLocalOwnAffiliation","submitLocalAffiliationRenewal","localAffiliationPreExpiryCurrent","readLocalCurrentnessReviewer","decideLocalCurrentnessRenewal"] as const).map(operation=>({
    id:`membership.local-affiliation-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/membership/local-affiliation-currentness.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact fixed local tenant/member and owner year marker; due private cutoff, own automatic typed immutable expiry/renewal without assurance change, guest only through anonymous public read policy.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  {
    id:"membership.local-affiliation-renewal-action",category:"application_service",implementationPath:"src/server/membership/local-affiliation-renewal-actions.ts",
    operation:"submitAffiliationRenewalAction",surface:"submitAffiliationRenewalAction",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Explicit current own fixture renewal request only, exact existing expiry-version, no current verification grant.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"membership.local-affiliation-route",category:"route",implementationPath:"src/app/(student)/membership-renewal/page.tsx",
    operation:"default",surface:"GET /membership-renewal",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact own signed fictional dual-tenant status and current public-only view; no guessed foreign data, no actual graduation or real role.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"membership.local-currentness-review-action",category:"application_service",implementationPath:"src/server/membership/local-affiliation-review-actions.ts",
    operation:"decideLocalRenewalAction",surface:"decideLocalRenewalAction",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Explicit current independently signed fictional review with fixed owner scoped evidence, exact prior expiry/request/version and no real authority.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"membership.local-currentness-review-route",category:"route",implementationPath:"src/app/(student)/membership-currentness-review/page.tsx",
    operation:"default",surface:"GET /membership-currentness-review",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Only exact current fixture reviewer with actual MFA and own tenant scope; no real role or cross-campus identity.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  ...(["readLocalBulkRosterQueue","approveLocalBulkRoster"] as const).map(operation=>({
    id:`membership.local-bulk-roster-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/membership/local-roster-review.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact local current same-tenant independent fixture reviewer + MFA, five known cases, exact row version/evidence and existing claim reservation invariant; bounded atomic batch.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  {
    id:"membership.local-bulk-roster-action",category:"application_service",implementationPath:"src/server/membership/local-bulk-roster-actions.ts",
    operation:"submitLocalBulkRosterApproval",surface:"submitLocalBulkRosterApproval",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Explicit bounded approved selections, exact versions and current server authority, no canonical role grant or unscoped outcome.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"membership.local-bulk-roster-route",category:"route",implementationPath:"src/app/(student)/membership-review-queue/page.tsx",
    operation:"default",surface:"GET /membership-review-queue",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact fictional current reviewer own-campus request projection, no personal/source identity or opaque slot, no real authority.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"membership.local-catalogue-admin-actor",category:"application_service",
    implementationPath:"src/server/membership/local-catalogue-settings-fixture.ts",operation:"localCatalogueSettingsActor",surface:"localCatalogueSettingsActor",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact named fictional fixture, independent current signed MFA admin fixed to own tenant, no real institutional authority.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  ...(["readLocalCatalogueSettings","changeLocalCatalogue"] as const).map(operation=>({
    id:`membership.local-catalogue-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/membership/local-catalogue-settings.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact local same-tenant current fixture admin/MFA/module/authority; stable IDs, typed existing version and atomic immutable local setting history.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  {
    id:"membership.local-catalogue-settings-action",category:"application_service",
    implementationPath:"src/server/membership/local-catalogue-settings-actions.ts",operation:"submitLocalCatalogueChange",surface:"submitLocalCatalogueChange",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact finite setting and affirmative confirmation, server-owned local current tenant/actor/record recheck; no runtime grants.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"membership.local-catalogue-settings-route",category:"route",
    implementationPath:"src/app/(student)/academic-catalogue/page.tsx",operation:"default",surface:"GET /academic-catalogue",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact scoped current simulated local administrator only, no actual institution records.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  ...(["localPollFixture","localPollActor"] as const).map(operation=>({
    id:`poll.local-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/polls/local-poll-fixture.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact fictional local fixture, actual signed current selected Tenant and fixed subject/membership plan; no live role or privilege.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  ...(["readLocalPolls","applyLocalPoll"] as const).map(operation=>({
    id:`poll.local-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/polls/local-poll.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Local current signed Tenant and fixed actor, current fixture authority/MFA for publisher or manager, transactional opaque participation and only closed masked aggregates.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  {
    id:"poll.local-action",category:"application_service",
    implementationPath:"src/server/polls/local-poll-actions.ts",operation:"applyLocalPollAction",surface:"applyLocalPollAction",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact local input shape and current actual server-owned actor; no identity or response mapping in output.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"poll.local-route",category:"route",
    implementationPath:"src/app/(student)/polls/page.tsx",operation:"default",surface:"GET /polls",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact current signed fictional Tenant, no private response projection or cross-campus poll visibility.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  ...(["localTenantSetupFixture","localTenantSetupActor"] as const).map(operation=>({
    id:`tenant.local-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/tenancy/local-tenant-setup-fixture.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact pre-provision fictional target plan and actual current signed MFA operator, no real platform role or grant.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  ...(["readLocalTenantSetup","applyLocalTenantSetup"] as const).map(operation=>({
    id:`tenant.local-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/tenancy/local-tenant-setup.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Only fixed owned local fictional Tenant target and actual current MFA fixture operator, suspended provisioning and minimal metadata/catalogue only, no activation.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  {
    id:"tenant.local-setup-action",category:"application_service",
    implementationPath:"src/server/tenancy/local-tenant-setup-actions.ts",operation:"applyLocalTenantSetupAction",surface:"applyLocalTenantSetupAction",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact bounded target scope and version; current server-owned fictional operator, no lifecycle/role input.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"tenant.local-setup-route",category:"route",
    implementationPath:"src/app/(student)/tenant-setup/page.tsx",operation:"default",surface:"GET /tenant-setup",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Only current signed MFA exact fictional setup target and scoped readiness; no public or private real university activation.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  ...(["localOpportunityConfigured","localOpportunityFixture","isLocalOpportunityDraftScope"] as const).map(operation=>({
    id:`opportunity.local-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/opportunities/local-opportunity-fixture.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact disposable fictional opportunity review scope; fixed two campus actor pairs and cases, no real evidence or authority.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  ...(["readLocalOpportunityReview","applyLocalOpportunityReview"] as const).map(operation=>({
    id:`opportunity.local-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/opportunities/local-opportunity-review.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Current signed exact own fictional reviewer role, tenant, version, preseeded immutable source and PMAFB; no network or external checks.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  {
    id:"opportunity.local-review-action",category:"application_service",
    implementationPath:"src/server/opportunities/local-opportunity-review-actions.ts",operation:"localOpportunityReviewAction",surface:"localOpportunityReviewAction",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact finite confirm + scoped case/version only; current fictional source and actor server-owned.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },{
    id:"opportunity.local-review-page",category:"route",
    implementationPath:"src/app/(publisher)/publisher/opportunity-review/page.tsx",operation:"default",surface:"GET /publisher/opportunity-review",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Minimal current same-campus fictional draft/review status only, distinct authenticated publisher or admin; no real source policy.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  ...(["localGovernanceConfigured","localGovernanceFixture"] as const).map(operation=>({
    id:`governance.local-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/governance/local-governance-fixture.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exclusive disposable fictional governance plan, fixed same-tenant operators and delegate, no actual role provisioning.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  ...(["readLocalGovernance","withLocalGovernanceRead","applyLocalGovernance","localGovernanceInviteReviewerAllowed"] as const).map(operation=>({
    id:`governance.local-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/governance/local-governance.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact signed independent fictional admin or delegate current MFA/session and selected tenant, owned fixed permission/term operations only.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  {
    id:"governance.local-command-action",category:"application_service",
    implementationPath:"src/server/governance/local-governance-actions.ts",operation:"localGovernanceAction",surface:"localGovernanceAction",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact finite operation, existing current proof and one-use prepared reauthentication intent, no caller-selected actor or target.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },{
    id:"governance.local-admin-page",category:"route",
    implementationPath:"src/app/(student)/university-admin/page.tsx",operation:"default",surface:"GET /university-admin",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Minimal current fictional same-tenant admin settings and explicit prepared change only; no real role or contact data.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"governance.local-student-memberships-page",category:"route",
    implementationPath:"src/app/(student)/university-admin/students/page.tsx",operation:"default",surface:"GET /university-admin/students",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact fictional verified university administrator with current MFA, authorized selected tenant only; no public directory or contact data.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },{
    id:"governance.local-student-memberships-read",category:"application_service",
    implementationPath:"src/server/governance/local-student-directory.ts",operation:"readLocalStudentDirectory",surface:"readLocalStudentDirectory",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact local governance admin and database checked for every request, existing scoped read transaction and bounded selective view.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },{
    id:"governance.student-memberships-query",category:"application_service",
    implementationPath:"src/server/governance/student-directory-query.ts",operation:"studentDirectoryPageQuery",surface:"studentDirectoryPageQuery",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Parameterized tenant-scoped student membership projection and authorized matching anchor, no export or unbounded read.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  ...([
    ["student","src/app/(student)/events/proposals/page.tsx","/events/proposals"],
    ["publisher","src/app/(publisher)/publisher/events/proposals/page.tsx","/publisher/events/proposals"],
  ] as const).map(([role,implementationPath,route])=>({
    id:`event.local-${role}-proposal-route`,category:"route" as const,
    implementationPath,operation:"default",surface:"GET "+route,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Disposable fictional selected tenant and current student or Event Publisher authority. Pending proposals stay private.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  ...(["readLocalEventProposals","applyLocalEventProposal","readLocalPublishedEventCategories","canReviewLocalEventProposals"] as const).map(operation=>({
    id:`event.local-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/events/local-student-event-proposals.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact local fixture and selected tenant; own confirmed membership or active MFA Event Publisher under existing rechecked authority. No authorized boundary is selected by client facts.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),{
    id:"event.local-proposal-mode",category:"application_service",
    implementationPath:"src/server/events/local-student-event-proposal-mode.ts",operation:"localStudentEventProposalMode",surface:"localStudentEventProposalMode",
    tenantScope:"TENANT_SCOPED",isolationStrategy:"Explicit local-only exact fixture admission, always disabled on hosted or production.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },{
    id:"event.local-proposal-notices",category:"application_service",
    implementationPath:"src/server/notifications/local-proposal-event-notices.ts",operation:"appendLocalProposalEventNotices",surface:"appendLocalProposalEventNotices",
    tenantScope:"TENANT_SCOPED",isolationStrategy:"Exact current Event canonical mutation; same-tenant current Going/Interested receipts only and no external transport.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  ...(["localOnboardingConfigured","localOnboardingFixture"] as const).map(operation=>({
    id:`membership.local-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/membership/local-onboarding-fixture.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact mutually exclusive disposable registration-to-membership fixture, same signup tenant and separate fixed current reviewer; no real authority.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  ...(["localOnboardingApplicantScope","localOnboardingReviewerScope"] as const).map(operation=>({
    id:`membership.local-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/membership/local-onboarding-scope.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Own verified signup tenant and current signed applicant or exact separate scoped reviewer; database and fixture identity checked, minimal projection only.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  ...(["localRegistrationConfigured","localRegistrationFixture","serializeLocalRegistration"] as const).map(operation=>({
    id:`auth.local-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/auth/local-registration-fixture.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact exclusive fictional registration target plan and single owned test process; no real role, contact or external sender.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  ...(["readLocalRegistrationBody","rebuildLocalRegistrationBody"] as const).map(operation=>({
    id:`auth.local-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/auth/local-registration-body.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact local-only bounded sign-in and TOTP input read and reconstruction; no account, provider authorization, cookie or persistence change.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  ...(["readLocalRegistrationChoices","applyLocalRegistration","readLocalRegistrationPending"] as const).map(operation=>({
    id:`auth.local-${operation}`,category:"application_service" as const,
    implementationPath:"src/server/auth/local-registration.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Only fixed disposable fictional recipient and university choices, atomic one-time owned mailbox account lifecycle, actual verified-email pending same-campus public notice projection; no membership grant.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  {
    id:"auth.local-registration-api",category:"route",
    implementationPath:"src/app/api/local/registration/route.ts",operation:"POST",surface:"POST /api/local/registration",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Exact loopback local origin and bounded command shape, fixture-only atomic signup, verification and password reset.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"auth.local-registration-page",category:"route",
    implementationPath:"src/app/(auth)/registration/page.tsx",operation:"default",surface:"GET /registration",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Only exact local fictional university options, no actual contact or authority input.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"auth.local-registration-campus",category:"route",
    implementationPath:"src/app/(student)/registration-campus/page.tsx",operation:"default",surface:"GET /registration-campus",tenantScope:"TENANT_SCOPED",
    isolationStrategy:"Only current signed verified-email own pending fixed fictional university public notices, no private scope.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  ...(["localModerationConfigured","localModerationFixture"] as const).map(operation=>({
    id:`moderation.${operation}`,category:"application_service" as const,
    implementationPath:"src/server/publications/local-moderation-fixture.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Only exclusive disposable development role, exact two campus plans and disjoint fictional subjects/notice IDs.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  ...(["readLocalModerationView","readLocalModerationNotice","actLocalModeration","readLocalModerationExposure"] as const).map(operation=>({
    id:`moderation.${operation}`,category:"application_service" as const,
    implementationPath:"src/server/publications/local-moderation.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exact local current signed actor and scoped own case/notice, current MFA reviewer and conflict exclusion, immutable disposition/hold; no reporter identity or real authority.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  ...(["readSeriousCases","readSeriousReportControl","actSeriousReport"] as const).map(operation=>({
    id:`moderation.serious.${operation}`,category:"application_service" as const,
    implementationPath:"src/server/opportunities/local-serious-report.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Exclusive fictional local DB, signed own current selected membership and exact opportunity; current MFA independent own-campus reviewer; private own receipts, conflict and prior reviewer exclusions, no live authority.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  ...(["readLocalPrivacyRequests","submitLocalPrivacyRequest"] as const).map(operation=>({
    id:`privacy.local.${operation}`,category:"application_service" as const,
    implementationPath:"src/server/privacy/local-privacy-requests.ts",operation,surface:operation,tenantScope:"TENANT_SCOPED" as const,
    isolationStrategy:"Only signed current selected fictional membership in exact owned runtime; own private typed receipt and no data export, disclosure, deletion, or administrator mutation.",
    requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  })),
  {
    id:"privacy.local-student-request-page",category:"route",implementationPath:"src/app/(student)/privacy/page.tsx",operation:"default",surface:"GET /privacy",tenantScope:"TENANT_SCOPED",isolationStrategy:"Exact current own selected fictional tenant and account, typed receipt intake only; no actual rights processing.",requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"moderation.student-own-report-page",category:"route",implementationPath:"src/app/(student)/my-reports/page.tsx",operation:"default",surface:"GET /my-reports",tenantScope:"TENANT_SCOPED",isolationStrategy:"Own current selected fictional student only, minimal confidential case receipts and exact admin complaint submission.",requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id:"moderation.admin-queue-page",category:"route",implementationPath:"src/app/(student)/reports-admin/page.tsx",operation:"default",surface:"GET /reports-admin",tenantScope:"TENANT_SCOPED",isolationStrategy:"Only exact current MFA fictional own-campus reviewer, no self-conflict or raw reporter information.",requiredNegativeTestIds:["membership.id-tenant","membership.audience-facts"],
  },
  {
    id: "global.auth.sign-out",
    category: "application_service",
    implementationPath: "src/server/auth/actions.ts",
    surface: "signOutAction",
    tenantScope: "GLOBAL_NON_TENANT",
    isolationStrategy: "The action revokes the global database session before clearing the selected Tenant hint.",
    requiredNegativeTestIds: [],
    globalExemptionReason: "Sign-out invalidates global authentication state and performs no Tenant resource query.",
    operation: "signOutAction",
  },] as const satisfies readonly TenantSurfaceRegistryEntry[];

export const GOVERNED_SURFACE_ROOTS = [
  "src/server",
  "src/application",
  "src/app/api",
  "src/app/(student)",
  "src/app/(publisher)",
] as const;

export const GOVERNED_SINGLE_FILE_PREFIXES = [
  "src/middleware",
  "src/proxy",
  "src/app/(auth)/select-university/page",
  "src/app/(auth)/join-university/page",
  "src/app/(auth)/account-security/page",
  "src/app/(auth)/registration/page",
] as const;

export const FUTURE_TENANT_SURFACE_CATEGORIES = [
  "job",
  "export",
  "search_index",
  "cache",
  "media",
  "notification",
  "analytics",
  "backup",
] as const;

export type DiscoveredTenantModel = Readonly<{
  databaseObjectName: string;
  implementationPath: string;
  tenantScope: "TENANT_ROOT" | "TENANT_SCOPED";
}>;

export type RegistryValidationInput = Readonly<{
  registry: readonly TenantSurfaceRegistryEntry[];
  discoveredTenantModels: readonly DiscoveredTenantModel[];
  governedImplementationPaths: readonly string[];
  discoveredOperations: readonly DiscoveredTenantOperation[];
  discoveredUnsupportedOperationForms: readonly DiscoveredUnsupportedOperationForm[];
  productionImportBoundaryViolations: readonly ProductionImportBoundaryViolation[];
  discoveredMigrationPaths: readonly string[];
  implementationPathExists: (implementationPath: string) => boolean;
  isolationProbeIds: ReadonlySet<string>;
}>;

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function includesValue<T extends readonly string[]>(
  values: T,
  value: unknown,
): value is T[number] {
  return typeof value === "string" && values.includes(value);
}

function hasSpecificGlobalExemptionReason(value: unknown): value is string {
  if (!isNonEmptyString(value)) {
    return false;
  }

  const reason = value.trim();
  const genericReasons = new Set([
    "global",
    "global exemption",
    "not tenant scoped",
    "not tenant-scoped",
    "infrastructure",
    "n/a",
    "none",
  ]);

  return (
    reason.length >= 24 &&
    reason.split(/\s+/).length >= 4 &&
    !genericReasons.has(reason.toLowerCase())
  );
}

function isLegalCategoryScopePair(
  category: unknown,
  tenantScope: unknown,
): boolean {
  if (
    !includesValue(TENANT_SURFACE_CATEGORIES, category) ||
    !includesValue(TENANT_SCOPE_CLASSIFICATIONS, tenantScope)
  ) {
    return false;
  }

  if (tenantScope === "FUTURE_NOT_IMPLEMENTED") {
    return true;
  }

  return (TENANT_SCOPE_MATRIX[category] as readonly string[]).includes(
    tenantScope,
  );
}

function operationKey(
  implementationPath: string,
  operation: string,
): string {
  return `${implementationPath}#${operation}`;
}

function sameStringSet(
  left: readonly string[],
  right: readonly string[],
): boolean {
  const leftSet = new Set(left);
  const rightSet = new Set(right);
  return (
    leftSet.size === rightSet.size &&
    [...leftSet].every((value) => rightSet.has(value))
  );
}

const tenantRootContracts = [
  {
    id: "tenant.persistence.root",
    category: "model",
    implementationPath: "src/server/db/schema/tenant.ts",
    operation: "table:tenants",
    databaseObjectName: "tenants",
  },
  {
    id: "tenant.repository.find-by-id",
    category: "repository",
    implementationPath: "src/server/repositories/tenant-repository.ts",
    operation: "DrizzleTenantRepository.findTenantById",
  },
  {
    id: "tenant.repository.find-by-slug",
    category: "repository",
    implementationPath: "src/server/repositories/tenant-repository.ts",
    operation: "DrizzleTenantRepository.findTenantBySlug",
  },
] as const;

function isApprovedTenantRootContract(
  entry: TenantSurfaceRegistryEntry,
): boolean {
  return tenantRootContracts.some(
    (contract) =>
      entry.id === contract.id &&
      entry.category === contract.category &&
      entry.implementationPath === contract.implementationPath &&
      entry.operation === contract.operation &&
      (!("databaseObjectName" in contract) ||
        entry.databaseObjectName === contract.databaseObjectName),
  );
}

// Individually reviewed, account-self membership discovery is neither a Tenant
// resource query nor a global exemption. No other surfaces may inherit it.
const accountSelfDiscoveryContracts = [
  {
    id: "auth.own-university-choices",
    category: "application_service",
    implementationPath: "src/server/auth/read-own-university-choices.ts",
    operation: "readOwnUniversityChoices",
  },
  {
    id: "auth.own-university-selector",
    category: "route",
    implementationPath: "src/app/(auth)/select-university/page.tsx",
    operation: "default",
  },
] as const;

function isApprovedGlobalNonTenantContract(
  entry: TenantSurfaceRegistryEntry,
): boolean {
  if (
    !APPROVED_GLOBAL_NON_TENANT_SURFACE_IDS.includes(
      entry.id as ApprovedGlobalNonTenantSurfaceId,
    )
  ) {
    return false;
  }

  const contract =
    APPROVED_GLOBAL_NON_TENANT_CONTRACTS[
      entry.id as ApprovedGlobalNonTenantSurfaceId
    ];
  return (
    entry.category === contract.category &&
    entry.implementationPath === contract.implementationPath &&
    entry.operation ===
      ("operation" in contract ? contract.operation : undefined)
  );
}

/**
 * Validates architecture metadata and discovery evidence. It deliberately
 * contains no authorization or database-query behavior.
 */
export function validateTenantSurfaceRegistry(
  input: RegistryValidationInput,
): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();
  const operationKeys = new Set<string>();
  const entriesByPath = new Map<string, TenantSurfaceRegistryEntry[]>();

  for (const entry of input.registry) {
    if (!isNonEmptyString(entry.id)) {
      errors.push("registry entry has an empty stable ID");
    } else if (ids.has(entry.id)) {
      errors.push(`duplicate registry ID: ${entry.id}`);
    } else {
      ids.add(entry.id);
    }

    if (!includesValue(TENANT_SURFACE_CATEGORIES, entry.category)) {
      errors.push(`invalid registry category for ${entry.id}`);
    }
    if (!includesValue(TENANT_SCOPE_CLASSIFICATIONS, entry.tenantScope)) {
      errors.push(`invalid Tenant scope classification for ${entry.id}`);
    }
    if (!isLegalCategoryScopePair(entry.category, entry.tenantScope)) {
      errors.push(
        `illegal category/scope pair for ${entry.id}: ${entry.category}/${entry.tenantScope}`,
      );
    }
    if (!isNonEmptyString(entry.implementationPath)) {
      errors.push(`missing implementation path for ${entry.id}`);
    } else {
      const pathEntries = entriesByPath.get(entry.implementationPath) ?? [];
      pathEntries.push(entry);
      entriesByPath.set(entry.implementationPath, pathEntries);

      const pathExists = input.implementationPathExists(entry.implementationPath);
      if (
        entry.tenantScope === "FUTURE_NOT_IMPLEMENTED" &&
        pathExists
      ) {
        errors.push(
          `FUTURE_NOT_IMPLEMENTED entry has an existing implementation: ${entry.id}: ${entry.implementationPath}`,
        );
      }
      if (
        entry.tenantScope !== "FUTURE_NOT_IMPLEMENTED" &&
        !pathExists
      ) {
        errors.push(
          `implementation path missing for ${entry.id}: ${entry.implementationPath}`,
        );
      }
    }

    if (!isNonEmptyString(entry.surface)) {
      errors.push(`missing surface description for ${entry.id}`);
    }

    if (entry.operation !== undefined) {
      if (!isNonEmptyString(entry.operation)) {
        errors.push(`empty operation metadata for ${entry.id}`);
      } else {
        const key = operationKey(entry.implementationPath, entry.operation);
        if (operationKeys.has(key)) {
          errors.push(`duplicate operation declaration: ${key}`);
        } else {
          operationKeys.add(key);
        }
      }
    }

    if (entry.tenantScope === "TENANT_ROOT") {
      if (!isApprovedTenantRootContract(entry)) {
        errors.push(
          `TENANT_ROOT entry is not an approved Tenant-root contract: ${entry.id}`,
        );
      }
      if (entry.requiredNegativeTestIds.length === 0) {
        errors.push(`TENANT_ROOT entry lacks root negative-test obligation: ${entry.id}`);
      }
      if (entry.globalExemptionReason !== undefined) {
        errors.push(`TENANT_ROOT entry has a global exemption: ${entry.id}`);
      }
    }

    if (entry.tenantScope === "TENANT_SCOPED") {
      if (!isNonEmptyString(entry.isolationStrategy)) {
        errors.push(`TENANT_SCOPED entry lacks isolation strategy: ${entry.id}`);
      }
      if (entry.requiredNegativeTestIds.length === 0) {
        errors.push(`TENANT_SCOPED entry lacks negative-test obligation: ${entry.id}`);
      }
      if (entry.globalExemptionReason !== undefined) {
        errors.push(`TENANT_SCOPED entry has a global exemption: ${entry.id}`);
      }
      for (const probeId of entry.requiredNegativeTestIds) {
        if (!input.isolationProbeIds.has(probeId)) {
          errors.push(`missing isolation probe ${probeId} required by ${entry.id}`);
        }
      }
    }

    const accountSelfContract = accountSelfDiscoveryContracts.find((contract) =>
      contract.id === entry.id ||
      (contract.implementationPath === entry.implementationPath && contract.operation === entry.operation),
    );
    if (accountSelfContract || entry.tenantScope === "ACCOUNT_SELF_MEMBERSHIP_DISCOVERY") {
      if (
        entry.tenantScope !== "ACCOUNT_SELF_MEMBERSHIP_DISCOVERY" ||
        !accountSelfContract ||
        entry.id !== accountSelfContract.id ||
        entry.category !== accountSelfContract.category ||
        entry.implementationPath !== accountSelfContract.implementationPath ||
        entry.operation !== accountSelfContract.operation ||
        entry.databaseObjectName !== undefined ||
        entry.globalExemptionReason !== undefined ||
        !isNonEmptyString(entry.isolationStrategy)
      ) {
        errors.push(`ACCOUNT_SELF_MEMBERSHIP_DISCOVERY entry does not match its reviewed contract: ${entry.id}`);
      }
      if (
        entry.requiredNegativeTestIds.length !== 1 ||
        entry.requiredNegativeTestIds[0] !== "auth.own-university-choices" ||
        !input.isolationProbeIds.has("auth.own-university-choices")
      ) {
        errors.push(`ACCOUNT_SELF_MEMBERSHIP_DISCOVERY entry lacks exact negative-test obligation: ${entry.id}`);
      }
    }

    if (entry.tenantScope === "GLOBAL_NON_TENANT") {
      if (!hasSpecificGlobalExemptionReason(entry.globalExemptionReason)) {
        errors.push(
          `GLOBAL_NON_TENANT entry lacks a specific exemption reason: ${entry.id}`,
        );
      }
      if (
        !APPROVED_GLOBAL_NON_TENANT_SURFACE_IDS.includes(
          entry.id as ApprovedGlobalNonTenantSurfaceId,
        )
      ) {
        errors.push(
          `GLOBAL_NON_TENANT entry is not on the reviewed allowlist: ${entry.id}`,
        );
      } else if (!isApprovedGlobalNonTenantContract(entry)) {
        errors.push(
          `GLOBAL_NON_TENANT entry does not match its reviewed contract: ${entry.id}`,
        );
      }
      if (entry.requiredNegativeTestIds.length > 0) {
        errors.push(`GLOBAL_NON_TENANT entry has a negative-test obligation: ${entry.id}`);
      }
    }

    if (entry.tenantScope === "FUTURE_NOT_IMPLEMENTED") {
      if (!isNonEmptyString(entry.isolationStrategy)) {
        errors.push(`FUTURE_NOT_IMPLEMENTED entry lacks future obligation: ${entry.id}`);
      }
      if (entry.requiredNegativeTestIds.length > 0) {
        errors.push(`FUTURE_NOT_IMPLEMENTED entry has a current probe: ${entry.id}`);
      }
      if (entry.globalExemptionReason !== undefined) {
        errors.push(`FUTURE_NOT_IMPLEMENTED entry has a global exemption: ${entry.id}`);
      }
    }

    if (
      entry.category !== "migration" &&
      (entry.declaredImplementationPaths !== undefined ||
        entry.migrationHead !== undefined)
    ) {
      errors.push(`migration metadata is only valid on migration entries: ${entry.id}`);
    }
  }

  for (const implementationPath of input.governedImplementationPaths) {
    if (!entriesByPath.has(implementationPath)) {
      errors.push(`governed surface is undeclared: ${implementationPath}`);
    }
  }

  for (const unsupportedForm of input.discoveredUnsupportedOperationForms) {
    errors.push(
      `unsupported governed callable form: ${unsupportedForm.implementationPath}: ${unsupportedForm.description}`,
    );
  }

  for (const violation of input.productionImportBoundaryViolations) {
    errors.push(
      `production import crosses excluded test/spec boundary: ${violation.fromPath} -> ${violation.specifier} (${violation.resolvedPath})`,
    );
  }

  for (const discoveredOperation of input.discoveredOperations) {
    const key = operationKey(
      discoveredOperation.implementationPath,
      discoveredOperation.operation,
    );
    const candidates = input.registry.filter(
      (entry) =>
        entry.implementationPath === discoveredOperation.implementationPath &&
        entry.operation === discoveredOperation.operation,
    );
    if (candidates.length === 0) {
      errors.push(`governed operation is undeclared: ${key}`);
      continue;
    }

    if (
      discoveredOperation.kind === "route_handler" &&
      !candidates.some((entry) => entry.category === "route")
    ) {
      errors.push(`route handler lacks route registry category: ${key}`);
    }
  }

  for (const model of input.discoveredTenantModels) {
    const candidates = input.registry.filter(
      (entry) =>
        entry.category === "model" &&
        entry.databaseObjectName === model.databaseObjectName,
    );
    if (candidates.length === 0) {
      errors.push(
        `discovered Tenant-owned model is undeclared: ${model.databaseObjectName}`,
      );
      continue;
    }

    if (
      !candidates.some(
        (entry) =>
          entry.implementationPath === model.implementationPath &&
          entry.tenantScope === model.tenantScope,
      )
    ) {
      errors.push(
        `discovered Tenant-owned model declaration is invalid: ${model.databaseObjectName}`,
      );
    }
  }

  const migrationEntries = input.registry.filter(
    (entry) => entry.category === "migration",
  );
  if (input.discoveredMigrationPaths.length > 0) {
    if (migrationEntries.length !== 1) {
      errors.push(
        `migration history declaration must contain exactly one entry for discovered SQL migrations; found ${migrationEntries.length}`,
      );
    } else {
      const migrationEntry = migrationEntries[0];
      const declaredPaths = migrationEntry.declaredImplementationPaths;
      if (declaredPaths === undefined || declaredPaths.length === 0) {
        errors.push("migration history paths are not explicitly declared");
      } else {
        if (!sameStringSet(declaredPaths, input.discoveredMigrationPaths)) {
          errors.push("migration history declaration does not match discovered SQL migrations");
        }
        for (const declaredPath of declaredPaths) {
          if (!input.implementationPathExists(declaredPath)) {
            errors.push(`declared migration path missing: ${declaredPath}`);
          }
        }
      }

      const expectedHead = input.discoveredMigrationPaths.at(-1);
      if (migrationEntry.migrationHead !== expectedHead) {
        errors.push(
          `migration head is not the current discovered head: ${migrationEntry.migrationHead ?? "<missing>"}`,
        );
      }
      if (migrationEntry.implementationPath !== migrationEntry.migrationHead) {
        errors.push(
          `migration implementation path must equal declared head: ${migrationEntry.id}`,
        );
      }
    }
  }

  return errors;
}
