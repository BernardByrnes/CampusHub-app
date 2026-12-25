import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { tenants } from "./tenant";
import { campuses } from "./organization";
import { memberships } from "./membership";

// Model exact reviewed additive SQL. Lifecycle/revision/removal triggers and
// functions are SQL-only, not reconstructed from declarative schema generation.
export const sponsors = pgTable("sponsors", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  version: integer("version").notNull().default(1),
  name: text("name").notNull(),
  category: text("category").notNull(),
  createdAt: timestamp("created_at",{withTimezone:true,mode:"date"}).notNull().defaultNow(),
  updatedAt: timestamp("updated_at",{withTimezone:true,mode:"date"}).notNull().defaultNow(),
}, table=>[
  foreignKey({name:"sponsors_tenant_id_fkey",columns:[table.tenantId],foreignColumns:[tenants.id]}).onDelete("restrict").onUpdate("restrict"),
  unique("sponsors_tenant_id_id_unique").on(table.tenantId,table.id),
  check("sponsors_version_positive",sql`${table.version}>=1`),
  check("sponsors_name_shape",sql`char_length(${table.name}) BETWEEN 1 AND 120 AND ${table.name}=btrim(${table.name}) AND ${table.name} !~ '[[:cntrl:]]'`),
  check("sponsors_category_shape",sql`${table.category} ~ '^[a-z0-9][a-z0-9-]{0,63}$'`),
  check("sponsors_timestamp_order",sql`isfinite(${table.createdAt}) AND isfinite(${table.updatedAt}) AND ${table.updatedAt}>=${table.createdAt}`),
]);
export const sponsorPlacements=pgTable("sponsor_placements",{
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id").notNull(),
  sponsorId: uuid("sponsor_id").notNull(),
  sponsorVersion: integer("sponsor_version").notNull(),
  sponsorName: text("sponsor_name").notNull(),
  category: text("category").notNull(),
  title: text("title").notNull(),
  creativeRef: uuid("creative_ref").notNull(),
  ctaLabel: text("cta_label").notNull(),
  destinationUrl: text("destination_url").notNull(),
  slot: text("slot").notNull().default("discover"),
  audience: text("audience").notNull(),
  campusId: uuid("campus_id"),
  startsAt: timestamp("starts_at",{withTimezone:true,mode:"date"}).notNull(),
  endsAt: timestamp("ends_at",{withTimezone:true,mode:"date"}).notNull(),
  creatorMembershipId: uuid("creator_membership_id").notNull(),
  lifecycle: text("lifecycle").notNull().default("draft"),
  version: integer("version").notNull().default(1),
  approvedByMembershipId: uuid("approved_by_membership_id"),
  approvalDraftVersion: integer("approval_draft_version"),
  approvedVersion: integer("approved_version"),
  approvalPolicyVersion: text("approval_policy_version"),
  approvalPolicyCheckedAt: timestamp("approval_policy_checked_at",{withTimezone:true,mode:"date"}),
  approvalPolicyExpiresAt: timestamp("approval_policy_expires_at",{withTimezone:true,mode:"date"}),
  approvedAt: timestamp("approved_at",{withTimezone:true,mode:"date"}),
  complianceAffirmed: boolean("compliance_affirmed").notNull().default(false),
  suspendedByMembershipId: uuid("suspended_by_membership_id"),
  suspendedAt: timestamp("suspended_at",{withTimezone:true,mode:"date"}),
  createdAt: timestamp("created_at",{withTimezone:true,mode:"date"}).notNull().defaultNow(),
  updatedAt: timestamp("updated_at",{withTimezone:true,mode:"date"}).notNull().defaultNow(),
},table=>[
  foreignKey({name:"sponsor_placements_tenant_id_fkey",columns:[table.tenantId],foreignColumns:[tenants.id]}).onDelete("restrict").onUpdate("restrict"),
  unique("sponsor_placements_tenant_id_id_unique").on(table.tenantId,table.id),
  foreignKey({name:"sponsor_placements_sponsor_same_tenant_fk",columns:[table.tenantId,table.sponsorId],foreignColumns:[sponsors.tenantId,sponsors.id]}).onDelete("restrict").onUpdate("restrict"),
  foreignKey({name:"sponsor_placements_campus_same_tenant_fk",columns:[table.tenantId,table.campusId],foreignColumns:[campuses.tenantId,campuses.id]}).onDelete("restrict").onUpdate("restrict"),
  foreignKey({name:"sponsor_placements_creator_same_tenant_fk",columns:[table.tenantId,table.creatorMembershipId],foreignColumns:[memberships.tenantId,memberships.id]}).onDelete("restrict").onUpdate("restrict"),
  foreignKey({name:"sponsor_placements_approver_same_tenant_fk",columns:[table.tenantId,table.approvedByMembershipId],foreignColumns:[memberships.tenantId,memberships.id]}).onDelete("restrict").onUpdate("restrict"),
  foreignKey({name:"sponsor_placements_suspender_same_tenant_fk",columns:[table.tenantId,table.suspendedByMembershipId],foreignColumns:[memberships.tenantId,memberships.id]}).onDelete("restrict").onUpdate("restrict"),
  check("sponsor_placements_versions_positive",sql`${table.version}>=1 AND ${table.sponsorVersion}>=1`),
  check("sponsor_placements_text_shape",sql`
    char_length(${table.sponsorName}) BETWEEN 1 AND 120 AND ${table.sponsorName}=btrim(${table.sponsorName}) AND ${table.sponsorName} !~ '[[:cntrl:]]'
    AND ${table.category} ~ '^[a-z0-9][a-z0-9-]{0,63}$'
    AND char_length(${table.title}) BETWEEN 1 AND 160 AND ${table.title}=btrim(${table.title}) AND ${table.title} !~ '[[:cntrl:]]'
    AND char_length(${table.ctaLabel}) BETWEEN 1 AND 60 AND ${table.ctaLabel}=btrim(${table.ctaLabel}) AND ${table.ctaLabel} !~ '[[:cntrl:]]'
    AND char_length(${table.destinationUrl})<=2048 AND ${table.destinationUrl} ~ '^https://[^[:space:]]+$'
  `),
  check("sponsor_placements_scope_shape",sql`${table.slot}='discover' AND ((${table.audience}='university' AND ${table.campusId} IS NULL) OR (${table.audience}='campus' AND ${table.campusId} IS NOT NULL))`),
  check("sponsor_placements_flight_shape",sql`isfinite(${table.startsAt}) AND isfinite(${table.endsAt}) AND ${table.startsAt}<${table.endsAt}`),
  check("sponsor_placements_lifecycle_shape",sql`${table.lifecycle} IN ('draft','approved','suspended')`),
  check("sponsor_placements_timestamp_order",sql`isfinite(${table.createdAt}) AND isfinite(${table.updatedAt}) AND ${table.updatedAt}>=${table.createdAt}`),
  check("sponsor_placements_approval_shape",sql`
    (${table.lifecycle}='draft'
      AND ${table.approvedByMembershipId} IS NULL AND ${table.approvalDraftVersion} IS NULL AND ${table.approvedVersion} IS NULL
      AND ${table.approvalPolicyVersion} IS NULL AND ${table.approvalPolicyCheckedAt} IS NULL AND ${table.approvalPolicyExpiresAt} IS NULL
      AND ${table.approvedAt} IS NULL AND NOT ${table.complianceAffirmed})
    OR
    (${table.lifecycle} IN ('approved','suspended')
      AND ${table.approvedByMembershipId} IS NOT NULL
      AND ${table.approvalDraftVersion} IS NOT NULL AND ${table.approvalDraftVersion} BETWEEN 1 AND 2147483645
      AND ${table.approvedVersion} IS NOT NULL AND ${table.approvedVersion}::bigint=${table.approvalDraftVersion}::bigint+1
      AND ${table.approvalPolicyVersion} IS NOT NULL AND ${table.approvalPolicyVersion} ~ '^[A-Za-z0-9._-]{1,128}$'
      AND ${table.approvalPolicyCheckedAt} IS NOT NULL AND isfinite(${table.approvalPolicyCheckedAt})
      AND ${table.approvalPolicyExpiresAt} IS NOT NULL AND isfinite(${table.approvalPolicyExpiresAt})
      AND ${table.approvedAt} IS NOT NULL AND isfinite(${table.approvedAt}) AND ${table.complianceAffirmed}
      AND ${table.approvalPolicyCheckedAt}<=${table.approvedAt} AND ${table.approvedAt}<${table.approvalPolicyExpiresAt}
      AND ${table.approvedAt}>=${table.createdAt} AND ${table.approvedAt}<${table.endsAt} AND ${table.updatedAt}>=${table.approvedAt})
  `),
  check("sponsor_placements_suspension_shape",sql`
    (${table.lifecycle}='suspended' AND ${table.suspendedByMembershipId} IS NOT NULL AND ${table.suspendedAt} IS NOT NULL
      AND isfinite(${table.suspendedAt}) AND ${table.approvedAt} IS NOT NULL AND ${table.approvedVersion} IS NOT NULL
      AND ${table.version}::bigint=${table.approvedVersion}::bigint+1
      AND ${table.suspendedAt}>=${table.approvedAt} AND ${table.suspendedAt}<${table.endsAt} AND ${table.updatedAt}>=${table.suspendedAt})
    OR
    (${table.lifecycle}<>'suspended' AND ${table.suspendedByMembershipId} IS NULL AND ${table.suspendedAt} IS NULL
      AND (${table.lifecycle}='draft' OR (${table.approvedVersion} IS NOT NULL AND ${table.version}=${table.approvedVersion})))
  `),
  index("sponsor_placements_tenant_lifecycle_flight").on(table.tenantId,table.lifecycle,table.startsAt,table.endsAt,table.id),
  index("sponsor_placements_tenant_sponsor").on(table.tenantId,table.sponsorId,table.id),
]);
