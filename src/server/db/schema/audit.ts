import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { memberships } from "./membership";
import { tenants } from "./tenant";

export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id").notNull(),
    sequence: integer("sequence").notNull(),
    eventType: text("event_type").notNull(),
    actorMembershipId: uuid("actor_membership_id").notNull(),
    resourceType: text("resource_type").notNull(),
    resourceId: uuid("resource_id").notNull(),
    resourceVersion: integer("resource_version"),
    occurredAt: timestamp("occurred_at", {
      withTimezone: true,
      mode: "date",
    }).notNull(),
    eventFacts: jsonb("event_facts").notNull(),
    previousHash: text("previous_hash").notNull(),
    currentHash: text("current_hash").notNull(),
    keyVersion: integer("key_version").notNull(),
    integrityFormatVersion: integer("integrity_format_version").notNull(),
    eventContractVersion: integer("event_contract_version").notNull(),
  },
  (table) => [
    unique("audit_events_tenant_sequence_unique").on(
      table.tenantId,
      table.sequence,
    ),
    index("audit_events_tenant_resource").on(
      table.tenantId,
      table.resourceType,
      table.resourceId,
    ),
    index("audit_events_tenant_event_type").on(
      table.tenantId,
      table.eventType,
    ),
    foreignKey({
      name: "audit_events_tenant_fk",
      columns: [table.tenantId],
      foreignColumns: [tenants.id],
    })
      .onDelete("restrict")
      .onUpdate("cascade"),
    foreignKey({
      name: "audit_events_actor_membership_same_tenant_fk",
      columns: [table.tenantId, table.actorMembershipId],
      foreignColumns: [memberships.tenantId, memberships.id],
    })
      .onDelete("restrict")
      .onUpdate("cascade"),
    check(
      "audit_events_sequence_positive",
      sql`${table.sequence} >= 1`,
    ),
    check(
      "audit_events_event_type_closed",
      sql`${table.eventType} IN ('publication.published', 'sport.created', 'sport.changed', 'sport.deactivated', 'competition.created', 'competition.changed', 'competition.deactivated', 'team.created', 'team.changed', 'team.deactivated', 'fixture.created', 'fixture.changed', 'fixture.postponed', 'fixture.cancelled', 'fixture.completed', 'fixture.abandoned', 'result.draft_created', 'result.draft_changed', 'result.published', 'result.corrected', 'event.created', 'event.changed', 'event.published', 'event.postponed', 'event.republished', 'event.cancelled', 'organiser.created', 'organiser.changed', 'opportunity.assessment_recorded', 'sponsor.created', 'sponsor.changed', 'placement.draft_created', 'placement.draft_changed', 'placement.approved', 'placement.suspended')`,
    ),
    check(
      "audit_events_resource_type_closed",
      sql`${table.resourceType} IN ('publication', 'sport', 'competition', 'team', 'fixture', 'result', 'event', 'organiser', 'opportunity', 'sponsor', 'placement')`,
    ),
    check("audit_events_sponsorship_contract", sql`(
    ((${table.eventType} IN ('sponsor.created','sponsor.changed')) = (${table.resourceType} = 'sponsor'))
    AND ((${table.eventType} IN ('placement.draft_created','placement.draft_changed','placement.approved','placement.suspended')) = (${table.resourceType} = 'placement'))
    AND CASE WHEN ${table.resourceType} IN ('sponsor','placement') THEN
      ${table.resourceVersion} IS NOT NULL AND ${table.resourceVersion} >= 1
      AND jsonb_typeof(${table.eventFacts}) = 'object'
      AND jsonb_typeof(${table.eventFacts}->'version') = 'number'
      AND ${table.eventFacts}->'version' = to_jsonb(${table.resourceVersion})
      AND ${table.eventFacts}->'action' = to_jsonb(split_part(${table.eventType},'.',2))
      AND CASE
        WHEN ${table.eventType} = 'sponsor.created' THEN
          ${table.resourceVersion} = 1 AND ${table.eventFacts} ?& ARRAY['action','version']
          AND ${table.eventFacts} - ARRAY['action','version'] = '{}'::jsonb
        WHEN ${table.eventType} = 'sponsor.changed' THEN
          ${table.resourceVersion} >= 2 AND ${table.eventFacts} ?& ARRAY['action','version']
          AND ${table.eventFacts} - ARRAY['action','version'] = '{}'::jsonb
        WHEN ${table.eventType} = 'placement.draft_created' THEN
          ${table.resourceVersion} = 1 AND ${table.eventFacts} ?& ARRAY['action','version','lifecycle']
          AND ${table.eventFacts} - ARRAY['action','version','lifecycle'] = '{}'::jsonb
          AND ${table.eventFacts}->'lifecycle' = '"draft"'::jsonb
        WHEN ${table.eventType} = 'placement.draft_changed' THEN
          ${table.resourceVersion} >= 2 AND ${table.eventFacts} ?& ARRAY['action','version','lifecycle']
          AND ${table.eventFacts} - ARRAY['action','version','lifecycle'] = '{}'::jsonb
          AND ${table.eventFacts}->'lifecycle' = '"draft"'::jsonb
        WHEN ${table.eventType} = 'placement.approved' THEN
          ${table.resourceVersion} BETWEEN 2 AND 2147483646
          AND ${table.eventFacts} ?& ARRAY['action','version','lifecycle','approvalDraftVersion','policyVersion','complianceAffirmed']
          AND ${table.eventFacts} - ARRAY['action','version','lifecycle','approvalDraftVersion','policyVersion','complianceAffirmed'] = '{}'::jsonb
          AND ${table.eventFacts}->'lifecycle' = '"approved"'::jsonb
          AND jsonb_typeof(${table.eventFacts}->'approvalDraftVersion') = 'number'
          AND ${table.eventFacts}->'approvalDraftVersion' = to_jsonb(${table.resourceVersion}::bigint - 1)
          AND jsonb_typeof(${table.eventFacts}->'policyVersion') = 'string'
          AND ${table.eventFacts}->>'policyVersion' ~ '^[A-Za-z0-9._-]{1,128}$'
          AND ${table.eventFacts}->'complianceAffirmed' = 'true'::jsonb
        WHEN ${table.eventType} = 'placement.suspended' THEN
          ${table.resourceVersion} >= 3
          AND ${table.eventFacts} ?& ARRAY['action','version','lifecycle','approvedVersion']
          AND ${table.eventFacts} - ARRAY['action','version','lifecycle','approvedVersion'] = '{}'::jsonb
          AND ${table.eventFacts}->'lifecycle' = '"suspended"'::jsonb
          AND jsonb_typeof(${table.eventFacts}->'approvedVersion') = 'number'
          AND ${table.eventFacts}->'approvedVersion' = to_jsonb(${table.resourceVersion}::bigint - 1)
        ELSE false END
    ELSE true END
  ) IS TRUE`),
    uniqueIndex("audit_events_sponsorship_revision_once")
      .on(table.tenantId,table.resourceType,table.resourceId,table.resourceVersion)
      .where(sql`${table.eventType} IN ('sponsor.created','sponsor.changed','placement.draft_created','placement.draft_changed','placement.approved','placement.suspended')`),
    // Additive local candidate; the migration must be reviewed and applied explicitly.
    uniqueIndex("audit_events_opportunity_assessment_once")
      .on(table.tenantId, sql`(${table.eventFacts} ->> 'vettingRecordId')`)
      .where(sql`${table.eventType} = 'opportunity.assessment_recorded'`),
    check(
      "audit_events_opportunity_assessment_contract",
      sql`(${table.eventType} = 'opportunity.assessment_recorded') = (${table.resourceType} = 'opportunity')
        AND (${table.eventType} <> 'opportunity.assessment_recorded' OR (
          ${table.resourceVersion} IS NOT NULL AND ${table.eventFacts} ? 'vettingRecordId'
          AND (${table.eventFacts} - 'vettingRecordId') = '{}'::jsonb
          AND jsonb_typeof(${table.eventFacts} -> 'vettingRecordId') = 'string'
          AND (${table.eventFacts} ->> 'vettingRecordId') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        ))`,
    ),
    check(
      "audit_events_resource_version_positive",
      sql`${table.resourceVersion} IS NULL OR ${table.resourceVersion} >= 1`,
    ),
    check(
      "audit_events_event_facts_object",
      sql`jsonb_typeof(${table.eventFacts}) = 'object'`,
    ),
    check(
      "audit_events_hash_shape",
      sql`${table.previousHash} ~ '^[0-9a-f]{64}$' AND ${table.currentHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      "audit_events_key_version_positive",
      sql`${table.keyVersion} >= 1`,
    ),
    check(
      "audit_events_integrity_format_supported",
      sql`${table.integrityFormatVersion} = 1`,
    ),
    check(
      "audit_events_event_contract_supported",
      sql`${table.eventContractVersion} = 1`,
    ),
  ],
);

export type AuditEventRow = typeof auditEvents.$inferSelect;
export type NewAuditEventRow = typeof auditEvents.$inferInsert;
