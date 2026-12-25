import { sql } from "drizzle-orm";
import { boolean, check, date, foreignKey, integer, pgTable, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { memberships } from "./membership";
import { tenants } from "./tenant";
import { xpLedgerEntryTypeEnum, xpSourceKindEnum } from "./xp";

// V1.4 A10 local schema candidate, no producer, route, authority or key provision.
// Column, PK/unique/check and ordinary FK names match the reviewed PostgreSQL
// catalog exactly. The circular and reciprocal DEFERRABLE links below and all
// lifecycle/immutability/receipt triggers are custom SQL ONLY in 0028, following
// the existing 0021 XP reciprocal FK convention. Do not generate replacements
// as immediate constraints or drop these guards in future migration tooling.
//  - quiz_edition_current_snapshot_fk
//  - quiz_current_generation_fk
//  - quiz_completion_sources_tenant_id_membership_id_source_id__fkey
//  - quiz_completion_sources_tenant_id_claim_id_membership_id_l_fkey
// No Global User owner, raw selected answers, receipt fingerprint in ledger or
// live publishing/quiz bank/replacement authority is established by the schema.

export const quizEditions = pgTable(
  "quiz_editions",
  {
    tenantId: uuid("tenant_id").notNull(),
    id: uuid("id").notNull(),
    localDay: date("local_day", { mode: "string" }).notNull(),
    timezone: text("timezone").notNull(),
    opensAt: timestamp("opens_at", { withTimezone: true, mode: "date" }).notNull(),
    closesAt: timestamp("closes_at", { withTimezone: true, mode: "date" }).notNull(),
    currentSnapshotId: uuid("current_snapshot_id").notNull(),
    currentSnapshotRevision: integer("current_snapshot_revision").notNull(),
  },
  (table) => [
    primaryKey({ name: "quiz_editions_pkey", columns: [table.tenantId, table.id] }),
    unique("quiz_editions_tenant_id_id_local_day_key").on(table.tenantId, table.id, table.localDay),
    unique("quiz_editions_tenant_id_local_day_key").on(table.tenantId, table.localDay),
    foreignKey({
      name: "quiz_editions_tenant_id_fkey",
      columns: [table.tenantId],
      foreignColumns: [tenants.id],
    }).onDelete("no action").onUpdate("no action"),
    check(
      "quiz_editions_check",
      sql.raw(`(opens_at = (local_day::timestamp without time zone AT TIME ZONE timezone) AND closes_at = ((local_day + 1)::timestamp without time zone AT TIME ZONE timezone) AND closes_at > opens_at)`),
    ),
    check(
      "quiz_editions_current_snapshot_revision_check",
      sql.raw(`(current_snapshot_revision > 0)`),
    ),
  ],
);

export const quizSnapshots = pgTable(
  "quiz_snapshots",
  {
    tenantId: uuid("tenant_id").notNull(),
    editionId: uuid("edition_id").notNull(),
    id: uuid("id").notNull(),
    revision: integer("revision").notNull(),
  },
  (table) => [
    primaryKey({ name: "quiz_snapshots_pkey", columns: [table.tenantId, table.editionId, table.id] }),
    unique("quiz_snapshots_tenant_id_edition_id_id_revision_key").on(table.tenantId, table.editionId, table.id, table.revision),
    unique("quiz_snapshots_tenant_id_edition_id_revision_key").on(table.tenantId, table.editionId, table.revision),
    foreignKey({
      name: "quiz_snapshots_tenant_id_edition_id_fkey",
      columns: [table.tenantId, table.editionId],
      foreignColumns: [quizEditions.tenantId, quizEditions.id],
    }).onDelete("no action").onUpdate("no action"),
    check(
      "quiz_snapshots_revision_check",
      sql.raw(`(revision > 0)`),
    ),
  ],
);

export const quizSnapshotItems = pgTable(
  "quiz_snapshot_items",
  {
    tenantId: uuid("tenant_id").notNull(),
    editionId: uuid("edition_id").notNull(),
    snapshotId: uuid("snapshot_id").notNull(),
    slot: integer("slot").notNull(),
    sourceQuestionId: uuid("source_question_id").notNull(),
    sourceVersion: integer("source_version").notNull(),
    questionId: uuid("question_id").notNull(),
    questionText: text("question_text").notNull(),
    optionA: uuid("option_a").notNull(),
    optionB: uuid("option_b").notNull(),
    optionC: uuid("option_c").notNull(),
    optionD: uuid("option_d"),
    correctOption: uuid("correct_option").notNull(),
    optionAText: text("option_a_text").notNull(),
    optionBText: text("option_b_text").notNull(),
    optionCText: text("option_c_text").notNull(),
    optionDText: text("option_d_text"),
  },
  (table) => [
    primaryKey({ name: "quiz_snapshot_items_pkey", columns: [table.tenantId, table.editionId, table.snapshotId, table.slot] }),
    unique("quiz_snapshot_items_tenant_id_edition_id_snapshot_id_questi_key").on(table.tenantId, table.editionId, table.snapshotId, table.questionId),
    unique("quiz_snapshot_items_tenant_id_edition_id_snapshot_id_source_key").on(table.tenantId, table.editionId, table.snapshotId, table.sourceQuestionId),
    foreignKey({
      name: "quiz_snapshot_items_tenant_id_edition_id_snapshot_id_fkey",
      columns: [table.tenantId, table.editionId, table.snapshotId],
      foreignColumns: [quizSnapshots.tenantId, quizSnapshots.editionId, quizSnapshots.id],
    }).onDelete("no action").onUpdate("no action"),
    check(
      "quiz_snapshot_items_check",
      sql.raw(`(option_d IS NULL AND option_d_text IS NULL OR option_d IS NOT NULL AND option_d_text IS NOT NULL AND btrim(option_d_text) <> ''::text)`),
    ),
    check(
      "quiz_snapshot_items_check1",
      sql.raw(`(btrim(option_a_text) <> btrim(option_b_text) AND btrim(option_a_text) <> btrim(option_c_text) AND btrim(option_b_text) <> btrim(option_c_text) AND (option_d_text IS NULL OR btrim(option_d_text) <> btrim(option_a_text) AND btrim(option_d_text) <> btrim(option_b_text) AND btrim(option_d_text) <> btrim(option_c_text)))`),
    ),
    check(
      "quiz_snapshot_items_check2",
      sql.raw(`(option_a <> option_b AND option_a <> option_c AND option_b <> option_c AND (option_d IS NULL OR option_d <> option_a AND option_d <> option_b AND option_d <> option_c))`),
    ),
    check(
      "quiz_snapshot_items_check3",
      sql.raw(`(correct_option = option_a OR correct_option = option_b OR correct_option = option_c OR option_d IS NOT NULL AND correct_option = option_d)`),
    ),
    check(
      "quiz_snapshot_items_option_a_text_check",
      sql.raw(`(btrim(option_a_text) <> ''::text)`),
    ),
    check(
      "quiz_snapshot_items_option_b_text_check",
      sql.raw(`(btrim(option_b_text) <> ''::text)`),
    ),
    check(
      "quiz_snapshot_items_option_c_text_check",
      sql.raw(`(btrim(option_c_text) <> ''::text)`),
    ),
    check(
      "quiz_snapshot_items_question_text_check",
      sql.raw(`(btrim(question_text) <> ''::text)`),
    ),
    check(
      "quiz_snapshot_items_slot_check",
      sql.raw(`(slot >= 1 AND slot <= 5)`),
    ),
    check(
      "quiz_snapshot_items_source_version_check",
      sql.raw(`(source_version > 0)`),
    ),
  ],
);

export const quizAttempts = pgTable(
  "quiz_attempts",
  {
    tenantId: uuid("tenant_id").notNull(),
    membershipId: uuid("membership_id").notNull(),
    id: uuid("id").notNull(),
    editionId: uuid("edition_id").notNull(),
    editionDay: date("edition_day", { mode: "string" }).notNull(),
    currentGeneration: integer("current_generation").notNull(),
  },
  (table) => [
    primaryKey({ name: "quiz_attempts_pkey", columns: [table.tenantId, table.membershipId, table.id] }),
    unique("quiz_attempts_tenant_id_membership_id_edition_day_key").on(table.tenantId, table.membershipId, table.editionDay),
    unique("quiz_attempts_tenant_id_membership_id_id_edition_id_key").on(table.tenantId, table.membershipId, table.id, table.editionId),
    foreignKey({
      name: "quiz_attempts_tenant_id_edition_id_edition_day_fkey",
      columns: [table.tenantId, table.editionId, table.editionDay],
      foreignColumns: [quizEditions.tenantId, quizEditions.id, quizEditions.localDay],
    }).onDelete("no action").onUpdate("no action"),
    foreignKey({
      name: "quiz_attempts_tenant_id_membership_id_fkey",
      columns: [table.tenantId, table.membershipId],
      foreignColumns: [memberships.tenantId, memberships.id],
    }).onDelete("no action").onUpdate("no action"),
    check(
      "quiz_attempts_current_generation_check",
      sql.raw(`(current_generation > 0)`),
    ),
  ],
);

export const quizAttemptGenerations = pgTable(
  "quiz_attempt_generations",
  {
    tenantId: uuid("tenant_id").notNull(),
    membershipId: uuid("membership_id").notNull(),
    sourceId: uuid("source_id").notNull(),
    editionId: uuid("edition_id").notNull(),
    generation: integer("generation").notNull(),
    attemptId: uuid("attempt_id").notNull(),
    snapshotId: uuid("snapshot_id").notNull(),
    snapshotRevision: integer("snapshot_revision").notNull(),
    version: integer("version").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true, mode: "date" }).notNull(),
    state: text("state").notNull(),
    snapshotKeyId: uuid("snapshot_key_id").notNull(),
    snapshotMac: text("snapshot_mac").notNull(),
    completedVersion: integer("completed_version"),
    acceptedAt: timestamp("accepted_at", { withTimezone: true, mode: "date" }),
    awardDay: date("award_day", { mode: "string" }),
    correct: integer("correct"),
    potentialXp: integer("potential_xp"),
    creditedXp: integer("credited_xp"),
    receiptIssued: boolean("receipt_issued").notNull().default(false),
  },
  (table) => [
    primaryKey({ name: "quiz_attempt_generations_pkey", columns: [table.tenantId, table.membershipId, table.sourceId, table.generation] }),
    unique("quiz_attempt_generations_tenant_id_membership_id_source_id__key").on(table.tenantId, table.membershipId, table.sourceId, table.editionId, table.generation),
    unique("quiz_attempt_generations_tenant_id_membership_id_source_id_key1").on(table.tenantId, table.membershipId, table.sourceId, table.attemptId),
    unique("quiz_attempt_generations_tenant_id_membership_id_source_id_key2").on(table.tenantId, table.membershipId, table.sourceId, table.generation, table.completedVersion),
    unique("quiz_attempt_generations_tenant_id_membership_id_source_id_key3").on(table.tenantId, table.membershipId, table.sourceId, table.generation, table.completedVersion, table.acceptedAt),
    foreignKey({
      name: "quiz_attempt_generations_tenant_id_edition_id_snapshot_id__fkey",
      columns: [table.tenantId, table.editionId, table.snapshotId, table.snapshotRevision],
      foreignColumns: [quizSnapshots.tenantId, quizSnapshots.editionId, quizSnapshots.id, quizSnapshots.revision],
    }).onDelete("no action").onUpdate("no action"),
    foreignKey({
      name: "quiz_attempt_generations_tenant_id_membership_id_source_id_fkey",
      columns: [table.tenantId, table.membershipId, table.sourceId, table.editionId],
      foreignColumns: [quizAttempts.tenantId, quizAttempts.membershipId, quizAttempts.id, quizAttempts.editionId],
    }).onDelete("no action").onUpdate("no action"),
    check(
      "quiz_attempt_generations_check",
      sql.raw(`(completed_version IS NULL AND accepted_at IS NULL AND award_day IS NULL AND correct IS NULL AND potential_xp IS NULL AND credited_xp IS NULL AND NOT receipt_issued AND state <> 'completed'::text OR completed_version IS NOT NULL AND completed_version > 1 AND completed_version <= version AND accepted_at IS NOT NULL AND award_day IS NOT NULL AND correct IS NOT NULL AND correct >= 0 AND correct <= 5 AND potential_xp IS NOT NULL AND potential_xp = (5 + correct) AND credited_xp IS NOT NULL AND (credited_xp = 0 OR credited_xp = potential_xp) AND state <> 'open'::text AND (state <> 'completed'::text OR completed_version = version))`),
    ),
    check(
      "quiz_attempt_generations_generation_check",
      sql.raw(`(generation > 0)`),
    ),
    check(
      "quiz_attempt_generations_snapshot_mac_check",
      sql.raw(`(snapshot_mac ~ '^[0-9a-f]{64}$'::text)`),
    ),
    check(
      "quiz_attempt_generations_snapshot_revision_check",
      sql.raw(`(snapshot_revision > 0)`),
    ),
    check(
      "quiz_attempt_generations_state_check",
      sql.raw(`(state = ANY (ARRAY['open'::text, 'completed'::text, 'voided'::text]))`),
    ),
    check(
      "quiz_attempt_generations_version_check",
      sql.raw(`(version > 0)`),
    ),
  ],
);

export const quizCompletionSources = pgTable(
  "quiz_completion_sources",
  {
    tenantId: uuid("tenant_id").notNull(),
    membershipId: uuid("membership_id").notNull(),
    sourceId: uuid("source_id").notNull(),
    generation: integer("generation").notNull(),
    completedVersion: integer("completed_version").notNull(),
    claimId: uuid("claim_id").notNull(),
    ledgerId: uuid("ledger_id").notNull(),
    entryType: xpLedgerEntryTypeEnum("entry_type").$type<"award" | "capped_award">().notNull(),
    awardedBefore: integer("awarded_before").notNull(),
    ruleId: text("rule_id").notNull().default("quiz.completion"),
    ruleVersion: integer("rule_version").notNull().default(1),
    sourceKind: xpSourceKindEnum("source_kind").$type<"daily_quiz_completion">().notNull(),
    sourceOccurrence: text("source_occurrence").notNull().default("initial_eligible_quiz_day_completion"),
  },
  (table) => [
    primaryKey({ name: "quiz_completion_sources_pkey", columns: [table.tenantId, table.membershipId, table.sourceId] }),
    unique("quiz_completion_sources_tenant_id_claim_id_key").on(table.tenantId, table.claimId),
    unique("quiz_completion_sources_tenant_id_ledger_id_key").on(table.tenantId, table.ledgerId),
    check(
      "quiz_completion_sources_awarded_before_check",
      sql.raw(`(awarded_before >= 0 AND awarded_before <= 50)`),
    ),
    check(
      "quiz_completion_sources_entry_type_check",
      sql.raw(`(entry_type = ANY (ARRAY['award'::xp_ledger_entry_type, 'capped_award'::xp_ledger_entry_type]))`),
    ),
    check(
      "quiz_completion_sources_rule_id_check",
      sql.raw(`(rule_id = 'quiz.completion'::text)`),
    ),
    check(
      "quiz_completion_sources_rule_version_check",
      sql.raw(`(rule_version = 1)`),
    ),
    check(
      "quiz_completion_sources_source_kind_check",
      sql.raw(`(source_kind::text = 'daily_quiz_completion'::text)`),
    ),
    check(
      "quiz_completion_sources_source_occurrence_check",
      sql.raw(`(source_occurrence = 'initial_eligible_quiz_day_completion'::text)`),
    ),
  ],
);

export const quizRetryReceipts = pgTable(
  "quiz_retry_receipts",
  {
    tenantId: uuid("tenant_id").notNull(),
    membershipId: uuid("membership_id").notNull(),
    sourceId: uuid("source_id").notNull(),
    generation: integer("generation").notNull(),
    completedVersion: integer("completed_version").notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true, mode: "date" }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    receiptKey: uuid("receipt_key").notNull(),
    receiptKeyId: uuid("receipt_key_id").notNull(),
    intentMac: text("intent_mac").notNull(),
  },
  (table) => [
    primaryKey({ name: "quiz_retry_receipts_pkey", columns: [table.tenantId, table.membershipId, table.sourceId, table.generation] }),
    foreignKey({
      name: "quiz_retry_receipts_tenant_id_membership_id_source_id_gene_fkey",
      columns: [table.tenantId, table.membershipId, table.sourceId, table.generation, table.completedVersion, table.acceptedAt],
      foreignColumns: [quizAttemptGenerations.tenantId, quizAttemptGenerations.membershipId, quizAttemptGenerations.sourceId, quizAttemptGenerations.generation, quizAttemptGenerations.completedVersion, quizAttemptGenerations.acceptedAt],
    }).onDelete("no action").onUpdate("no action"),
    check(
      "quiz_retry_receipts_check",
      sql.raw(`(expires_at = (accepted_at + '48:00:00'::interval))`),
    ),
    check(
      "quiz_retry_receipts_intent_mac_check",
      sql.raw(`(intent_mac ~ '^[0-9a-f]{64}$'::text)`),
    ),
  ],
);
