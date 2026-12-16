import { sql } from "drizzle-orm";
import {
  check, foreignKey, index, integer, pgEnum, pgTable, boolean,
  text, timestamp, unique, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";
import { OPPORTUNITY_TYPES, OPPORTUNITY_LIFECYCLES } from "@/domain/opportunities/opportunity-vocabulary";
import { academicDivisions, campuses, programmes, residences } from "./organization";
import {
  publicationAudienceDimensionEnum, publicationAudienceModeEnum,
  publicationAudienceProvenancePolicyEnum, publicationAudienceResidenceTargetEnum,
  publicationVisibilityEnum,
} from "./publication";
import { memberships } from "./membership";
import { tenants } from "./tenant";

export const opportunityTypeEnum = pgEnum("opportunity_type", OPPORTUNITY_TYPES);
export const opportunityLifecycleEnum = pgEnum("opportunity_lifecycle", OPPORTUNITY_LIFECYCLES);

export const opportunities = pgTable("opportunities", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "restrict", onUpdate: "cascade" }),
  version: integer("version").notNull().default(1),
  type: opportunityTypeEnum("type").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull(),
  providerName: text("provider_name").notNull(),
  eligibility: text("eligibility").notNull(),
  deadline: timestamp("deadline", { withTimezone: true, mode: "date" }).notNull(),
  applicationMethod: text("application_method").notNull(),
  applicationUrl: text("application_url").notNull(),
  visibility: publicationVisibilityEnum("visibility").notNull(),
  audienceMode: publicationAudienceModeEnum("audience_mode").notNull(),
  lifecycle: opportunityLifecycleEnum("lifecycle").notNull().default("draft"),
  publishAt: timestamp("publish_at", { withTimezone: true, mode: "date" }),
  createdAt: timestamp("created_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" }).notNull().defaultNow(),
}, table => [
  unique("opportunities_tenant_id_id_unique").on(table.tenantId, table.id),
  index("opportunities_tenant_lifecycle_deadline").on(table.tenantId, table.lifecycle, table.deadline, table.id),
  check("opportunities_version_positive", sql`${table.version} >= 1`),
  check("opportunities_text_nonempty", sql`char_length(btrim(${table.title})) > 0 AND char_length(btrim(${table.description})) > 0 AND char_length(btrim(${table.providerName})) > 0 AND char_length(btrim(${table.eligibility})) > 0 AND char_length(btrim(${table.applicationMethod})) > 0`),
  check("opportunities_https_prefix", sql`${table.applicationUrl} ~ '^https://[^[:space:]]+$'`),
  check("opportunities_publish_time", sql`(${table.lifecycle} <> 'draft' OR ${table.publishAt} IS NULL) AND (${table.lifecycle} NOT IN ('published', 'expired', 'under_review') OR ${table.publishAt} IS NOT NULL) AND (${table.publishAt} IS NULL OR ${table.publishAt} < ${table.deadline})`),
]);

// A historical checklist is tied to the exact checked opportunity version and
// actor. Its presence is not approval or permission to publish.
export const opportunityVettingRecords = pgTable("opportunity_vetting_records", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  opportunityId: uuid("opportunity_id").notNull(),
  checkedVersion: integer("checked_version").notNull(),
  checkedUrl: text("checked_url").notNull(),
  actorMembershipId: uuid("actor_membership_id").notNull(),
  checkedAt: timestamp("checked_at", { withTimezone: true, mode: "date" }).notNull(),
  providerIdentity: text("provider_identity").notNull(),
  paymentRequirement: text("payment_requirement").notNull(),
  contactDetails: text("contact_details").notNull(),
  awardingBody: text("awarding_body").notNull(),
  domainMismatch: boolean("domain_mismatch").notNull(),
  redirect: boolean("redirect").notNull(),
  prohibitedDomain: boolean("prohibited_domain"),
  prohibitedCategory: boolean("prohibited_category"),
  prohibitedBehaviour: boolean("prohibited_behaviour"),
}, table => [
  unique("opp_vetting_tenant_id_id_unique").on(table.tenantId, table.id),
  index("opp_vetting_tenant_opp_version").on(table.tenantId, table.opportunityId, table.checkedVersion, table.checkedAt),
  foreignKey({ name: "opp_vetting_opportunity_same_tenant_fk", columns: [table.tenantId, table.opportunityId], foreignColumns: [opportunities.tenantId, opportunities.id] }).onDelete("restrict").onUpdate("cascade"),
  foreignKey({ name: "opp_vetting_actor_same_tenant_fk", columns: [table.tenantId, table.actorMembershipId], foreignColumns: [memberships.tenantId, memberships.id] }).onDelete("restrict").onUpdate("cascade"),
  check("opp_vetting_version_positive", sql`${table.checkedVersion} >= 1`),
  check("opp_vetting_https_prefix", sql`${table.checkedUrl} ~ '^https://[^[:space:]]+$'`),
  check("opp_vetting_provider_values", sql`${table.providerIdentity} IN ('confirmed', 'weak', 'unknown')`),
  check("opp_vetting_payment_values", sql`${table.paymentRequirement} IN ('none', 'required', 'unknown')`),
  check("opp_vetting_contact_values", sql`${table.contactDetails} IN ('confirmed', 'unverifiable', 'unknown')`),
  check("opp_vetting_awarding_values", sql`${table.awardingBody} IN ('confirmed', 'unconfirmed', 'unknown')`),
]);

export const opportunityAudienceCriteria = pgTable(
  "opp_audience_criteria",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    opportunityId: uuid("opportunity_id").notNull(),
    dimension: publicationAudienceDimensionEnum("dimension").notNull(),
    provenancePolicy: publicationAudienceProvenancePolicyEnum("provenance_policy").notNull(),
    campusId: uuid("campus_id"),
    academicDivisionId: uuid("academic_division_id"),
    programmeId: uuid("programme_id"),
    academicYear: integer("academic_year"),
    residenceTarget: publicationAudienceResidenceTargetEnum("residence_target"),
    residenceId: uuid("residence_id"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("opp_audience_criteria_tenant_opp").on(
      table.tenantId,
      table.opportunityId,
      table.dimension,
      table.id,
    ),
    foreignKey({
      name: "opp_audience_criteria_opp_same_tenant_fk",
      columns: [table.tenantId, table.opportunityId],
      foreignColumns: [opportunities.tenantId, opportunities.id],
    }).onDelete("restrict").onUpdate("cascade"),
    foreignKey({
      name: "opp_audience_criteria_campus_same_tenant_fk",
      columns: [table.tenantId, table.campusId],
      foreignColumns: [campuses.tenantId, campuses.id],
    }).onDelete("restrict").onUpdate("cascade"),
    foreignKey({
      name: "opp_audience_criteria_division_same_tenant_fk",
      columns: [table.tenantId, table.academicDivisionId],
      foreignColumns: [academicDivisions.tenantId, academicDivisions.id],
    }).onDelete("restrict").onUpdate("cascade"),
    foreignKey({
      name: "opp_audience_criteria_programme_same_tenant_fk",
      columns: [table.tenantId, table.programmeId],
      foreignColumns: [programmes.tenantId, programmes.id],
    }).onDelete("restrict").onUpdate("cascade"),
    foreignKey({
      name: "opp_audience_criteria_residence_same_tenant_fk",
      columns: [table.tenantId, table.residenceId],
      foreignColumns: [residences.tenantId, residences.id],
    }).onDelete("restrict").onUpdate("cascade"),
    check(
      "opp_audience_criteria_payload_shape",
      sql`(
        (${table.dimension} = 'campus' AND ${table.campusId} IS NOT NULL AND ${table.academicDivisionId} IS NULL AND ${table.programmeId} IS NULL AND ${table.academicYear} IS NULL AND ${table.residenceTarget} IS NULL AND ${table.residenceId} IS NULL)
        OR (${table.dimension} = 'academic_division' AND ${table.campusId} IS NULL AND ${table.academicDivisionId} IS NOT NULL AND ${table.programmeId} IS NULL AND ${table.academicYear} IS NULL AND ${table.residenceTarget} IS NULL AND ${table.residenceId} IS NULL)
        OR (${table.dimension} = 'programme' AND ${table.campusId} IS NULL AND ${table.academicDivisionId} IS NULL AND ${table.programmeId} IS NOT NULL AND ${table.academicYear} IS NULL AND ${table.residenceTarget} IS NULL AND ${table.residenceId} IS NULL)
        OR (${table.dimension} = 'academic_year' AND ${table.campusId} IS NULL AND ${table.academicDivisionId} IS NULL AND ${table.programmeId} IS NULL AND ${table.academicYear} IS NOT NULL AND ${table.academicYear} >= 1 AND ${table.residenceTarget} IS NULL AND ${table.residenceId} IS NULL)
        OR (${table.dimension} = 'residence' AND ${table.campusId} IS NULL AND ${table.academicDivisionId} IS NULL AND ${table.programmeId} IS NULL AND ${table.academicYear} IS NULL AND ${table.residenceTarget} IS NOT NULL AND ((${table.residenceTarget} = 'specific_residence' AND ${table.residenceId} IS NOT NULL) OR (${table.residenceTarget} IN ('any_resident', 'non_resident') AND ${table.residenceId} IS NULL)))
      )`,
    ),
    uniqueIndex("opp_audience_criteria_campus_unique")
      .on(table.tenantId, table.opportunityId, table.campusId)
      .where(sql`${table.dimension} = 'campus'`),
    uniqueIndex("opp_audience_criteria_division_unique")
      .on(table.tenantId, table.opportunityId, table.academicDivisionId)
      .where(sql`${table.dimension} = 'academic_division'`),
    uniqueIndex("opp_audience_criteria_programme_unique")
      .on(table.tenantId, table.opportunityId, table.programmeId)
      .where(sql`${table.dimension} = 'programme'`),
    uniqueIndex("opp_audience_criteria_academic_year_unique")
      .on(table.tenantId, table.opportunityId, table.academicYear)
      .where(sql`${table.dimension} = 'academic_year'`),
    uniqueIndex("opp_audience_criteria_specific_residence_unique")
      .on(table.tenantId, table.opportunityId, table.residenceId)
      .where(sql`${table.dimension} = 'residence' AND ${table.residenceTarget} = 'specific_residence'`),
    uniqueIndex("opp_audience_criteria_residence_target_unique")
      .on(table.tenantId, table.opportunityId, table.residenceTarget)
      .where(sql`${table.dimension} = 'residence' AND ${table.residenceTarget} IN ('any_resident', 'non_resident')`),
  ],
);

