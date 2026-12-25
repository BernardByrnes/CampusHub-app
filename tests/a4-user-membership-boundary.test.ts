import { readFileSync } from "node:fs";
import path from "node:path";

import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/db/client", () => ({ db: {} }));

import { RequestContextService } from "@/application/context/resolve-request-context";
import * as schema from "@/server/db/schema";
import { DrizzleMembershipRepository } from "@/server/repositories/membership-repository";

const inventoryPath = path.join(
  process.cwd(),
  "docs/security/a4-identifier-inventory.md",
);
const adrPath = path.join(
  process.cwd(),
  "docs/adr/0005-user-membership-boundary.md",
);

const identitySubjectId = "identity-a4-dual-membership";
const tenantA = {
  id: "00000000-0000-4000-8000-0000000000a1",
  slug: "tenant-a4-a",
  displayName: "Tenant A4 A",
  status: "active" as const,
  timezone: "Africa/Kampala",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
};
const tenantB = {
  ...tenantA,
  id: "00000000-0000-4000-8000-0000000000b1",
  slug: "tenant-a4-b",
  displayName: "Tenant A4 B",
};
const membershipA = {
  id: "00000000-0000-4000-8000-0000000000a2",
  tenantId: tenantA.id,
  identitySubjectId,
  assuranceLevel: "L1" as const,
  lifecycle: "verified" as const,
  createdAt: tenantA.createdAt,
  updatedAt: tenantA.updatedAt,
};
const membershipB = {
  ...membershipA,
  id: "00000000-0000-4000-8000-0000000000b2",
  tenantId: tenantB.id,
  assuranceLevel: "L3" as const,
  lifecycle: "on_leave" as const,
};

const forbiddenGlobalFieldVocabulary = [
  "xp",
  "level",
  "streak",
  "poll",
  "quiz",
  "voice",
  "engagement",
  "eventActivity",
  "opportunityActivity",
  "tenantBehavior",
  "campusProfile",
  "studentNumber",
  "tenant",
  "membership",
  "identitySubject",
  "assurance",
  "lifecycle",
  "campus",
  "academicDivision",
  "academicYear",
  "programme",
  "residence",
  "programme",
  "academicYear",
  "residence",
] as const;

function normalizeFieldName(value: string): string {
  return value.replace(/[^a-z0-9]/gi, "").toLowerCase();
}

const legitimateAuthExpirationFieldNames = new Set([
  "expiresat",
  "accesstokenexpiresat",
  "refreshtokenexpiresat",
]);

function forbiddenGlobalFields(fields: readonly string[]): string[] {
  const normalizedVocabulary = forbiddenGlobalFieldVocabulary.map(
    normalizeFieldName,
  );
  return fields.filter((field) => {
    const normalizedField = normalizeFieldName(field);
    return normalizedVocabulary.some((term) =>
      term === "xp"
        ? normalizedField.includes("xp") &&
          !legitimateAuthExpirationFieldNames.has(normalizedField)
        : normalizedField.includes(term),
    );
  });
}

function tableConfigs() {
  return Object.values(schema).flatMap((candidate) => {
    try {
      return [getTableConfig(candidate as never)];
    } catch {
      return [];
    }
  });
}

function columnNames(tableName: string): string[] {
  const tableConfig = tableConfigs().find((config) => config.name === tableName);
  if (!tableConfig) {
    return [];
  }

  return Object.values(tableConfig.columns).map((column) => column.name);
}

function createContextService(lookups: Array<[string, string]> = []) {
  const tenantsById = new Map([
    [tenantA.id, tenantA],
    [tenantB.id, tenantB],
  ]);
  const tenantsBySlug = new Map([
    [tenantA.slug, tenantA],
    [tenantB.slug, tenantB],
  ]);
  const membershipsByTenant = new Map<string, typeof membershipA | typeof membershipB>([
    [tenantA.id, membershipA],
    [tenantB.id, membershipB],
  ]);

  return new RequestContextService({
    tenants: {
      findTenantById: async (id) => tenantsById.get(id) ?? null,
      findTenantBySlug: async (slug) => tenantsBySlug.get(slug) ?? null,
    },
    memberships: {
      findMembershipByIdForTenant: async () => null,
      findMembershipForIdentityAndTenant: async (
        requestedIdentitySubjectId,
        tenantId,
      ) => {
        lookups.push([requestedIdentitySubjectId, tenantId]);
        return requestedIdentitySubjectId === identitySubjectId
          ? membershipsByTenant.get(tenantId) ?? null
          : null;
      },
    },
  });
}

describe("A4 User/Membership boundary", () => {
  it("exposes only Tenant-bound Membership repository operations", () => {
    const methodNames = Object.getOwnPropertyNames(
      DrizzleMembershipRepository.prototype,
    );

    expect(methodNames).toEqual(
      expect.arrayContaining([
        "findMembershipForIdentityAndTenant",
        "findMembershipByIdForTenant",
      ]),
    );
    expect(methodNames).not.toContain("findMembershipById");
    expect(methodNames).not.toContain("findAllMembershipsForIdentity");
    expect(
      DrizzleMembershipRepository.prototype.findMembershipForIdentityAndTenant,
    ).toHaveLength(2);
    expect(
      DrizzleMembershipRepository.prototype.findMembershipByIdForTenant,
    ).toHaveLength(2);
  });

  it("requires explicit Tenant context and returns exactly one trusted Membership", async () => {
    const lookups: Array<[string, string]> = [];
    const service = createContextService(lookups);

    await expect(
      service.resolveRequestContext({ identitySubjectId }),
    ).resolves.toEqual({ resolved: false, code: "TENANT_REQUIRED" });
    expect(lookups).toEqual([]);

    const contextA = await service.resolveRequestContext(
      { identitySubjectId },
      { tenantId: tenantA.id },
    );
    const contextB = await service.resolveRequestContext(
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
        assuranceLevel: membershipA.assuranceLevel,
        membershipStatus: membershipA.lifecycle,
      },
    });
    expect(contextB).toEqual({
      resolved: true,
      context: {
        identitySubjectId,
        tenantId: tenantB.id,
        tenantStatus: tenantB.status,
        membershipId: membershipB.id,
        assuranceLevel: membershipB.assuranceLevel,
        membershipStatus: membershipB.lifecycle,
      },
    });

    if (!contextA.resolved || !contextB.resolved) {
      return;
    }

    expect(Object.keys(contextA.context).sort()).toEqual([
      "assuranceLevel",
      "identitySubjectId",
      "membershipId",
      "membershipStatus",
      "tenantId",
      "tenantStatus",
    ]);
    expect("memberships" in contextA.context).toBe(false);
    expect(JSON.stringify(contextA)).not.toContain(tenantB.id);
    expect(JSON.stringify(contextA)).not.toContain(tenantB.displayName);
    expect(JSON.stringify(contextA)).not.toContain(membershipB.id);
    expect(JSON.stringify(contextB)).not.toContain(tenantA.id);
    expect(JSON.stringify(contextB)).not.toContain(tenantA.displayName);
    expect(JSON.stringify(contextB)).not.toContain(membershipA.id);
  });

  it("keeps Global auth tables limited to credential and session facts", () => {
    const currentTableConfigs = tableConfigs();
    const currentTableNames = currentTableConfigs.map((config) => config.name).sort();
    expect(currentTableNames).toEqual([
      "academic_divisions",
      "audit_events",
      "auth_accounts",
      "auth_sessions",
      "auth_two_factors",
      "auth_users",
      "auth_verifications",
      "campuses",
      "competitions",
      "event_audience_criteria",
      "event_lifecycle_history",
      "event_rsvp_idempotency",
      "event_rsvps",
      "events",
      "fixtures",
      "guild_terms",
      "memberships",
      "opp_audience_criteria",
      "opportunities",
      "opportunity_vetting_records",
      "organisers",
      "programmes",
      "publication_audience_criteria",
      "publications",
      "quiz_attempt_generations",
      "quiz_attempts",
      "quiz_completion_sources",
      "quiz_editions",
      "quiz_retry_receipts",
      "quiz_snapshot_items",
      "quiz_snapshots",
      "residences",
      "result_revisions",
      "results",
      "role_grants",
      "sponsor_placements",
      "sponsors",
      "sports",
      "teams",
      "tenant_academic_year_config",
      "tenant_module_states",
      "tenants",
      "xp_event_rsvp_source_claims",
      "xp_ledger_entries",
      "xp_source_claims",
    ]);

    const globalIdentityTableConfigs = currentTableConfigs.filter((config) =>
      /^(?:auth_)?(?:global_)?(?:users?|accounts?|sessions?|verifications?|two_factors)$/i.test(config.name),
    );
    expect(globalIdentityTableConfigs.map((config) => config.name).sort()).toEqual([
      "auth_accounts",
      "auth_sessions",
      "auth_two_factors",
      "auth_users",
      "auth_verifications",
    ]);

    const futureGlobalAccountViolations = globalIdentityTableConfigs.flatMap(
      (config) =>
        forbiddenGlobalFields(
          Object.values(config.columns).map((column) => column.name),
        ).map((field) => `${config.name}.${field}`),
    );
    expect(futureGlobalAccountViolations).toEqual([]);
  });

  it("structurally finds every current Tenant-owned ID-bearing model in the inventory", () => {
    const inventory = readFileSync(inventoryPath, "utf8");
    const tenantOwnedTables = tableConfigs()
      .filter((config) =>
        columnNames(config.name).includes("tenant_id"),
      )
      .map((config) => config.name)
      .sort();

    expect(tenantOwnedTables).toEqual([
      "academic_divisions",
      "audit_events",
      "campuses",
      "competitions",
      "event_audience_criteria",
      "event_lifecycle_history",
      "event_rsvp_idempotency",
      "event_rsvps",
      "events",
      "fixtures",
      "guild_terms",
      "memberships",
      "opp_audience_criteria",
      "opportunities",
      "opportunity_vetting_records",
      "organisers",
      "programmes",
      "publication_audience_criteria",
      "publications",
      "quiz_attempt_generations",
      "quiz_attempts",
      "quiz_completion_sources",
      "quiz_editions",
      "quiz_retry_receipts",
      "quiz_snapshot_items",
      "quiz_snapshots",
      "residences",
      "result_revisions",
      "results",
      "role_grants",
      "sponsor_placements",
      "sponsors",
      "sports",
      "teams",
      "tenant_academic_year_config",
      "tenant_module_states",
      "xp_event_rsvp_source_claims",
      "xp_ledger_entries",
      "xp_source_claims",
    ]);
    for (const identifier of [
      "tenant.id",
      "tenant.slug",
      "identitySubjectId",
      "membership.id",
      "membership.tenantId",
      "membership.identitySubjectId",
      "membership.campusId",
      "membership.academicDivisionId",
      "membership.programmeId",
      "membership.residenceId",
      "publication.id",
      "publication.tenantId",
      "auditEvent.id",
      "auditEvent.tenantId",
      "auditEvent.actorMembershipId",
      "auditEvent.resourceId",
      "auditEvent.sequence",
      "campus.id",
      "campus.tenantId",
      "academicDivision.id",
      "academicDivision.tenantId",
      "academicDivision.parentAcademicDivisionId",
      "academicDivision.mergedIntoAcademicDivisionId",
      "programme.id",
      "programme.tenantId",
      "programme.academicDivisionId",
      "programme.mergedIntoProgrammeId",
      "residence.id",
      "residence.tenantId",
      "tenantAcademicYearConfig.tenantId",
      "guildTerm.id",
      "guildTerm.tenantId",
      "roleGrant.id",
      "roleGrant.tenantId",
      "roleGrant.guildTermId",
      "roleGrant.membershipId",
      "sport.id",
      "sport.tenantId",
      "competition.id",
      "competition.tenantId",
      "competition.sportId",
      "competition.campusId",
      "team.id",
      "team.tenantId",
      "team.sportId",
      "fixture.id",
      "fixture.tenantId",
      "fixture.competitionId",
      "fixture.homeTeamId",
      "fixture.awayTeamId",
      "fixture.campusId",
      "result.id",
      "result.tenantId",
      "result.fixtureId",
      "resultRevision.id",
      "resultRevision.tenantId",
      "resultRevision.resultId",
      "resultRevision.actorMembershipId",
      "organiser.id",
      "organiser.tenantId",
      "tenantModuleState.id",
      "tenantModuleState.tenantId",
      "eventRsvp.id",
      "eventRsvp.tenantId",
      "eventRsvp.eventId",
      "eventRsvp.membershipId",
      "eventRsvpIdempotency.id",
      "eventRsvpIdempotency.tenantId",
      "eventRsvpIdempotency.eventId",
      "eventRsvpIdempotency.membershipId",
      "eventRsvpIdempotency.idempotencyKey",
      "xpLedgerEntry.id",
      "xpLedgerEntry.tenantId",
      "xpLedgerEntry.membershipId",
      "xpLedgerEntry.sourceClaimId",
      "xpLedgerEntry.sourceReferenceId",
      "xpLedgerEntry.actorMembershipId",
      "xpLedgerEntry.adjustmentIntentId",
      "xpSourceClaim.id",
      "xpSourceClaim.tenantId",
      "xpSourceClaim.membershipId",
      "xpSourceClaim.canonicalLedgerEntryId",
      "xpSourceClaim.sourceReferenceId",
      "xpEventRsvpSourceClaim.id",
      "xpEventRsvpSourceClaim.tenantId",
      "xpEventRsvpSourceClaim.sourceClaimId",
      "xpEventRsvpSourceClaim.eventId",
      "quiz_editions.(tenant_id,id,local_day)",
      "quiz_snapshots.(tenant_id,edition_id,id,revision)",
      "quiz_snapshot_items.(tenant_id,edition_id,snapshot_id,slot,source_question_id,question_id)",
      "quiz_attempts.(tenant_id,membership_id,id,edition_day)",
      "quiz_attempt_generations.(tenant_id,membership_id,source_id,generation,attempt_id,completed_version)",
      "quiz_completion_sources.(tenant_id,membership_id,source_id,claim_id,ledger_id)",
      "quiz_retry_receipts.(tenant_id,membership_id,source_id,generation,completed_version,accepted_at)",
      "sponsors.(tenant_id,id)",
      "sponsor_placements.(tenant_id,id,sponsor_id)",
      "sponsor_placements.sponsor_version",
      "sponsor_placements.creative_ref",
      "sponsor_placements.(tenant_id,creator_membership_id)",
      "sponsor_placements.(tenant_id,approved_by_membership_id)",
      "sponsor_placements.(tenant_id,suspended_by_membership_id)",
      "RequestContext.tenantId",
      "RequestContext.membershipId",
      "Publication collection cursor.id",
      "Publication collection cursor.publishAt",
      "memberships.tenant_id -> tenants.id",
      "memberships.(tenant_id,campus_id) -> campuses.(tenant_id,id)",
      "memberships.(tenant_id,academic_division_id) -> academic_divisions.(tenant_id,id)",
      "memberships.(tenant_id,programme_id,academic_division_id) -> programmes.(tenant_id,id,academic_division_id)",
      "memberships.(tenant_id,residence_id) -> residences.(tenant_id,id)",
      "publications.tenant_id -> tenants.id",
      "campuses.tenant_id -> tenants.id",
      "academic_divisions.tenant_id -> tenants.id",
      "academic_divisions.(tenant_id,parent_academic_division_id) -> academic_divisions.(tenant_id,id)",
      "academic_divisions.(tenant_id,merged_into_academic_division_id) -> academic_divisions.(tenant_id,id)",
      "programmes.tenant_id -> tenants.id",
      "programmes.(tenant_id,academic_division_id) -> academic_divisions.(tenant_id,id)",
      "programmes.(tenant_id,merged_into_programme_id) -> programmes.(tenant_id,id)",
      "residences.tenant_id -> tenants.id",
      "tenant_academic_year_config.tenant_id -> tenants.id",
      "guild_terms.tenant_id -> tenants.id",
      "role_grants.tenant_id -> tenants.id",
      "role_grants.(tenant_id,guild_term_id) -> guild_terms.(tenant_id,id)",
      "role_grants.(tenant_id,membership_id) -> memberships.(tenant_id,id)",
      "sports.tenant_id -> tenants.id",
      "competitions.tenant_id -> tenants.id",
      "competitions.(tenant_id,sport_id) -> sports.(tenant_id,id)",
      "competitions.(tenant_id,campus_id) -> campuses.(tenant_id,id)",
      "teams.tenant_id -> tenants.id",
      "teams.(tenant_id,sport_id) -> sports.(tenant_id,id)",
      "fixtures.tenant_id -> tenants.id",
      "fixtures.(tenant_id,competition_id) -> competitions.(tenant_id,id)",
      "fixtures.(tenant_id,home_team_id) -> teams.(tenant_id,id)",
      "fixtures.(tenant_id,away_team_id) -> teams.(tenant_id,id)",
      "fixtures.(tenant_id,campus_id) -> campuses.(tenant_id,id)",
      "results.tenant_id -> tenants.id",
      "results.(tenant_id,fixture_id) -> fixtures.(tenant_id,id)",
      "result_revisions.tenant_id -> tenants.id",
      "result_revisions.(tenant_id,result_id) -> results.(tenant_id,id)",
      "result_revisions.(tenant_id,actor_membership_id) -> memberships.(tenant_id,id)",
      "audit_events.tenant_id -> tenants.id",
      "audit_events.(tenant_id,actor_membership_id) -> memberships.(tenant_id,id)",
      "organisers.tenant_id -> tenants.id",
      "events.(tenant_id,organiser_id) -> organisers.(tenant_id,id)",
      "tenant_module_states.tenant_id -> tenants.id",
      "event_rsvps.tenant_id -> tenants.id",
      "event_rsvps.(tenant_id,event_id) -> events.(tenant_id,id)",
      "event_rsvps.(tenant_id,membership_id) -> memberships.(tenant_id,id)",
      "event_rsvp_idempotency.tenant_id -> tenants.id",
      "event_rsvp_idempotency.(tenant_id,event_id) -> events.(tenant_id,id)",
      "event_rsvp_idempotency.(tenant_id,membership_id) -> memberships.(tenant_id,id)",
      "xp_ledger_entries.tenant_id -> tenants.id",
      "xp_ledger_entries.(tenant_id,membership_id) -> memberships.(tenant_id,id)",
      "xp_ledger_entries.(tenant_id,actor_membership_id) -> memberships.(tenant_id,id)",
      "xp_ledger_entries.(tenant_id,membership_id,source_entry_id) -> xp_ledger_entries.(tenant_id,membership_id,id)",
      "xp_source_claims.tenant_id -> tenants.id",
      "xp_source_claims.(tenant_id,membership_id) -> memberships.(tenant_id,id)",
      "xp_event_rsvp_source_claims.tenant_id -> tenants.id",
      "xp_event_rsvp_source_claims.(tenant_id,source_claim_id) -> xp_source_claims.(tenant_id,id)",
      "xp_event_rsvp_source_claims.(tenant_id,event_id) -> events.(tenant_id,id)",
      "sponsors.tenant_id -> tenants.id",
      "sponsor_placements.tenant_id -> tenants.id",
      "sponsor_placements.(tenant_id,sponsor_id) -> sponsors.(tenant_id,id)",
      "sponsor_placements.(tenant_id,campus_id) -> campuses.(tenant_id,id)",
      "sponsor_placements.(tenant_id,creator_membership_id) -> memberships.(tenant_id,id)",
      "sponsor_placements.(tenant_id,approved_by_membership_id) -> memberships.(tenant_id,id)",
      "sponsor_placements.(tenant_id,suspended_by_membership_id) -> memberships.(tenant_id,id)",
    ]) {
      expect(inventory).toContain(`| \`${identifier}\``);
    }
  });

  it("keeps Quiz behavior and exact receipts in separate Tenant/Membership-owned relations", () => {
    const quizTables = tableConfigs().filter(config => config.name.startsWith("quiz_"));
    expect(quizTables.map(config => config.name).sort()).toEqual([
      "quiz_attempt_generations",
      "quiz_attempts",
      "quiz_completion_sources",
      "quiz_editions",
      "quiz_retry_receipts",
      "quiz_snapshot_items",
      "quiz_snapshots",
    ]);
    for (const config of quizTables) {
      const columns = columnNames(config.name);
      expect(columns).toContain("tenant_id");
      expect(columns.some(name => /^(user_id|auth_user_id|identity_subject_id|global_user_id|answers?|selected_option)/.test(name))).toBe(false);
      if (["quiz_attempts", "quiz_attempt_generations", "quiz_completion_sources", "quiz_retry_receipts"].includes(config.name)) {
        expect(columns).toContain("membership_id");
      }
      if (config.name !== "quiz_retry_receipts") {
        expect(columns).not.toContain("receipt_key");
        expect(columns).not.toContain("receipt_key_id");
        expect(columns).not.toContain("intent_mac");
      }
    }
    expect(columnNames("quiz_retry_receipts")).toEqual([
      "tenant_id", "membership_id", "source_id", "generation", "completed_version",
      "accepted_at", "expires_at", "receipt_key", "receipt_key_id", "intent_mac",
    ]);
    expect(columnNames("quiz_attempt_generations")).toContain("snapshot_key_id");
    expect(columnNames("xp_ledger_entries")).not.toContain("intent_mac");
  });

  it("keeps Sponsorship resource ownership and governance actors Tenant-local, not student behavior or credentials", () => {
    expect(columnNames("sponsors")).toEqual(["id","tenant_id","version","name","category","created_at","updated_at"]);
    const columns=columnNames("sponsor_placements");
    expect(columns).toEqual(expect.arrayContaining([
      "tenant_id","sponsor_id","sponsor_version","creative_ref","campus_id",
      "creator_membership_id","approved_by_membership_id","suspended_by_membership_id",
    ]));
    expect(columns.filter(name=>name.endsWith("membership_id")).sort()).toEqual([
      "approved_by_membership_id","creator_membership_id","suspended_by_membership_id",
    ]);
    for(const names of [columnNames("sponsors"),columns]) {
      expect(names.some(name=>/^(user_id|auth_user_id|identity_subject_id|global_user_id|contact|notes|view_count|click_count|viewer|token|receipt)/.test(name))).toBe(false);
    }
  });

  it("classifies current Membership fields as Tenant-local and guards future Global account fields", () => {
    const inventory = readFileSync(inventoryPath, "utf8");
    const adr = readFileSync(adrPath, "utf8");
    const membershipColumnNames = columnNames("memberships");

    expect(membershipColumnNames).toEqual(
      expect.arrayContaining([
        "id",
        "tenant_id",
        "identity_subject_id",
        "assurance_level",
        "lifecycle",
      ]),
    );
    expect(inventory).toContain("| `membership.id`");
    expect(inventory).toContain("| `membership.tenantId`");
    expect(inventory).toContain("| `membership.identitySubjectId`");
    expect(adr).toContain(
      "university-specific profile, assurance, lifecycle, and behavioral data",
    );
    expect(adr).toContain("These fields are forbidden on Global User.");
    expect(adr).toContain("`assuranceLevel`");
    expect(adr).toContain("`lifecycle`");

    expect(
      forbiddenGlobalFields([
        "email",
        "verifiedContactChannel",
        "mfaState",
        "recoveryState",
        "sessionSecurityState",
        "consentVersion",
      ]),
    ).toEqual([]);
    expect(
      forbiddenGlobalFields([
        "xp",
        "student_number",
        "academic_year",
        "eventActivity",
        "opportunity_activity",
        "tenant_behavior",
        "campusProfile",
        "residence",
        "voiceHistory",
      ]),
    ).toEqual([
      "xp",
      "student_number",
      "academic_year",
      "eventActivity",
      "opportunity_activity",
      "tenant_behavior",
      "campusProfile",
      "residence",
      "voiceHistory",
    ]);
    expect(forbiddenGlobalFields(["xp", "total_xp", "dailyXp", "xp_total"])).toEqual([
      "xp",
      "total_xp",
      "dailyXp",
      "xp_total",
    ]);
    expect(
      forbiddenGlobalFields([
        "expires_at",
        "access_token_expires_at",
        "refresh_token_expires_at",
      ]),
    ).toEqual([]);
  });

  it("documents the narrow account-self choice exception without broadening ordinary Membership operations", () => {
    const inventory = readFileSync(inventoryPath, "utf8");
    expect(inventory).toContain("ACCOUNT_SELF_MEMBERSHIP_DISCOVERY");
    expect(inventory).toContain("read-own-university-choices.ts#readOwnUniversityChoices");
    expect(inventory).toContain("current uncached signed provider subject");
    expect(inventory).toContain("not a global exemption");
    expect(inventory).toContain("cross-university behavioral join");
    expect(inventory).toContain("not A3/Auth production signoff");
  });

  it("documents the future global behavioral prohibition and neutral security boundary", () => {
    const adr = readFileSync(adrPath, "utf8");
    const inventory = readFileSync(inventoryPath, "utf8");

    expect(adr).toMatch(
      /A Global User must never become a cross-university behavioral\s+profile\./,
    );
    expect(adr).toContain(
      "Security/account notifications may remain Tenant-neutral",
    );
    expect(adr).toMatch(
      /Account recovery, contact-channel verification, session security, and security\s+communication are global\/account-level and Tenant-neutral\./,
    );
    expect(inventory).toContain("FORBIDDEN_GLOBAL_BEHAVIORAL_LINK");
    expect(inventory).toContain("FUTURE_REQUIRED");
  });
});
