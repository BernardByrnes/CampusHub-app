import "server-only";

import { randomUUID, timingSafeEqual } from "node:crypto";
import { and, asc, desc, eq, gt, sql } from "drizzle-orm";
import { opportunityVettingRecords } from "@/server/db/schema/opportunities";
import { sponsors, sponsorPlacements } from "@/server/db/schema/sponsorship";
import { memberships } from "@/server/db/schema/membership";
import { publications } from "@/server/db/schema/publication";
import { localPublicationFixture } from "@/server/publications/local-publication-fixture";

import {
  AUDIT_EVENT_CONTRACT_VERSION,
  AUDIT_INTEGRITY_FORMAT_VERSION,
  normalizeAuditIntegrityEnvelope,
  normalizeSportsAuditEventFacts,
  normalizeFixtureAuditEventFacts,
  normalizeResultAuditEventFacts,
  normalizeEventAuditEventFacts,
  normalizeOrganiserAuditEventFacts,
  normalizeOpportunityAssessmentAuditFacts,
  normalizeSponsorshipAuditEventFacts,
  canonicalizeAuditIntegrityEnvelope,
  SPONSORSHIP_AUDIT_EVENT_TYPES,
  type SponsorshipAuditEventType,
  type SponsorshipAuditEventFacts,
  SPORTS_AUDIT_EVENT_TYPES,
  FIXTURE_AUDIT_EVENT_TYPES,
  RESULT_AUDIT_EVENT_TYPES,
  EVENT_AUDIT_EVENT_TYPES,
  ORGANISER_AUDIT_EVENT_TYPES,
  type AuditEvent,
  type FixtureAuditEventFacts,
  type FixtureAuditEventType,
  type ResultAuditEventFacts,
  type ResultAuditEventType,
  type EventAuditEventFacts,
  type EventAuditEventType,
  type OrganiserAuditEventFacts,
  type OrganiserAuditEventType,
  type PublicationPublishedAuditEventFacts,
  type PublicationRevisionAuditEventType,
  type PublicationRevisionAuditEventFacts,
  normalizePublicationRevisionAuditEventFacts,
  type SportsAuditEventFacts,
  type SportsAuditEventType,
  type SportsAuditResourceType,
} from "@/domain/audit/audit-event";
import { isUuid } from "@/domain/identifiers/uuid";
import type { CampusHubDatabase } from "@/server/db/client";
import {
  auditEvents,
  type AuditEventRow,
} from "@/server/db/schema/audit";

import {
  auditEventToIntegrityEnvelope,
  computeAuditCurrentHash,
  verifyAuditEvent,
} from "@/domain/audit/audit-integrity";
import type { AuditIntegrityKeyProvider } from "@/domain/audit/audit-integrity-key-provider";

export type PublicationPublishedAuditAppendInput = Readonly<{
  tenantId: string;
  actorMembershipId: string;
  publicationId: string;
  publicationVersion: number;
  occurredAt: Date;
  eventFacts: PublicationPublishedAuditEventFacts;
}>;

export type SportsAuditMutationAppendInput = Readonly<{
  tenantId: string;
  actorMembershipId: string;
  resourceType: SportsAuditResourceType;
  resourceId: string;
  resourceVersion: number;
  occurredAt: Date;
  eventType: SportsAuditEventType;
  eventFacts: SportsAuditEventFacts;
}>;

export type FixtureAuditMutationAppendInput = Readonly<{
  tenantId: string;
  actorMembershipId: string;
  resourceType: "fixture";
  resourceId: string;
  resourceVersion: number;
  occurredAt: Date;
  eventType: FixtureAuditEventType;
  eventFacts: FixtureAuditEventFacts;
}>;

export type ResultAuditMutationAppendInput = Readonly<{
  tenantId: string;
  actorMembershipId: string;
  resourceId: string;
  resourceVersion: number;
  occurredAt: Date;
  eventType: ResultAuditEventType;
  eventFacts: ResultAuditEventFacts;
}>;

export type EventAuditMutationAppendInput = Readonly<{
  tenantId: string;
  actorMembershipId: string;
  resourceId: string;
  resourceVersion: number;
  occurredAt: Date;
  eventType: EventAuditEventType;
  eventFacts: EventAuditEventFacts;
}>;

export type OrganiserAuditMutationAppendInput = Readonly<{
  tenantId: string;
  actorMembershipId: string;
  resourceId: string;
  resourceVersion: number;
  occurredAt: Date;
  eventType: OrganiserAuditEventType;
  eventFacts: OrganiserAuditEventFacts;
}>;

/** Internal closed Sponsorship receipt. No event ID, sequence, integrity hash,
 * key or material returned across the same-transaction business port. */
export type SponsorshipAuditMutationAppendInput = Readonly<{
  tenantId:string; actorMembershipId:string; resourceType:"sponsor"|"placement"; resourceId:string;
  resourceVersion:number; eventType:SponsorshipAuditEventType; occurredAt:string; eventFacts:SponsorshipAuditEventFacts;
}>;
type SponsorshipAuditTransaction = Parameters<Parameters<CampusHubDatabase["transaction"]>[0]>[0];

export type OpportunityAssessmentAuditAppendInput = Readonly<{
  tenantId: string; actorMembershipId: string; opportunityId: string; checkedVersion: number; vettingRecordId: string;
}>;

export type AuditEventTransactionDatabase = Pick<
  CampusHubDatabase,
  "select" | "insert"
>;

export type AuditEventRepositoryDependencies = Readonly<{
  database: Pick<CampusHubDatabase, "select">;
  keyProvider: AuditIntegrityKeyProvider;
  eventIdFactory?: () => string;
}>;

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1;
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

const AUDIT_VERIFICATION_PAGE_SIZE = 500;

function toAuditEvent(row: AuditEventRow): AuditEvent | null {
  if (
    !(row.occurredAt instanceof Date) ||
    Number.isNaN(row.occurredAt.getTime())
  ) {
    return null;
  }

  const candidate = {
    id: row.id,
    tenantId: row.tenantId,
    sequence: row.sequence,
    eventType: row.eventType,
    actorMembershipId: row.actorMembershipId,
    resourceType: row.resourceType,
    resourceId: row.resourceId,
    resourceVersion: row.resourceVersion,
    occurredAt: row.occurredAt,
    eventFacts: row.eventFacts,
    previousHash: row.previousHash,
    currentHash: row.currentHash,
    keyVersion: row.keyVersion,
    integrityFormatVersion: row.integrityFormatVersion,
    eventContractVersion: row.eventContractVersion,
  };
  const envelope = normalizeAuditIntegrityEnvelope({
    integrityFormatVersion: candidate.integrityFormatVersion,
    eventContractVersion: candidate.eventContractVersion,
    tenantId: candidate.tenantId,
    sequence: candidate.sequence,
    eventId: candidate.id,
    eventType: candidate.eventType,
    actorMembershipId: candidate.actorMembershipId,
    resourceType: candidate.resourceType,
    resourceId: candidate.resourceId,
    resourceVersion: candidate.resourceVersion,
    occurredAt: candidate.occurredAt.toISOString(),
    eventFacts: candidate.eventFacts,
    previousHash: candidate.previousHash,
    keyVersion: candidate.keyVersion,
  });

  if (
    envelope === null ||
    !isUuid(candidate.id) ||
    !/^[0-9a-f]{64}$/.test(candidate.currentHash)
  ) {
    return null;
  }

  return {
    id: envelope.eventId,
    tenantId: envelope.tenantId,
    sequence: envelope.sequence,
    eventType: envelope.eventType,
    actorMembershipId: envelope.actorMembershipId,
    resourceType: envelope.resourceType,
    resourceId: envelope.resourceId,
    resourceVersion: envelope.resourceVersion,
    occurredAt: candidate.occurredAt,
    eventFacts: envelope.eventFacts,
    previousHash: envelope.previousHash,
    currentHash: candidate.currentHash,
    keyVersion: envelope.keyVersion,
    integrityFormatVersion: envelope.integrityFormatVersion,
    eventContractVersion: envelope.eventContractVersion,
  };
}

export class DrizzleAuditEventRepository {
  public constructor(
    private readonly dependencies: AuditEventRepositoryDependencies,
  ) {}

  /**
   * Appends the closed publication.published contract to the transaction that
   * already holds the authoritative Tenant lock. There are intentionally no
   * update/delete/truncate methods on this repository.
   */
  public async appendPublicationPublishedInTransaction(
    transaction: AuditEventTransactionDatabase,
    input: PublicationPublishedAuditAppendInput,
  ): Promise<AuditEvent> {
    if (
      !isUuid(input.tenantId) ||
      !isUuid(input.actorMembershipId) ||
      !isUuid(input.publicationId) ||
      !isPositiveInteger(input.publicationVersion) ||
      !(input.occurredAt instanceof Date) ||
      Number.isNaN(input.occurredAt.getTime()) ||
      !isNonNegativeInteger(input.eventFacts.confirmedRecipientCount) ||
      input.eventFacts.audienceMode !== input.eventFacts.audienceSnapshot.mode
    ) {
      throw new Error("Invalid publication.published audit input.");
    }

    const latestRows = await transaction
      .select({
        sequence: auditEvents.sequence,
        currentHash: auditEvents.currentHash,
      })
      .from(auditEvents)
      .where(eq(auditEvents.tenantId, input.tenantId))
      .orderBy(desc(auditEvents.sequence))
      .limit(1);
    const latest = latestRows[0];
    const sequence = latest === undefined ? 1 : latest.sequence + 1;
    const previousHash = latest?.currentHash ?? "0".repeat(64);
    if (!isPositiveInteger(sequence) || !/^[0-9a-f]{64}$/.test(previousHash)) {
      throw new Error("Invalid prior Tenant audit chain state.");
    }

    const signingKey = this.dependencies.keyProvider.getActiveSigningKey();
    if (signingKey === null) {
      throw new Error("No active AuditEvent signing key is configured.");
    }

    const event: AuditEvent = {
      id: (this.dependencies.eventIdFactory ?? randomUUID)(),
      tenantId: input.tenantId.toLowerCase(),
      sequence,
      eventType: "publication.published",
      actorMembershipId: input.actorMembershipId.toLowerCase(),
      resourceType: "publication",
      resourceId: input.publicationId.toLowerCase(),
      resourceVersion: input.publicationVersion,
      occurredAt: input.occurredAt,
      eventFacts: input.eventFacts,
      previousHash,
      currentHash: "",
      keyVersion: signingKey.keyVersion,
      integrityFormatVersion: AUDIT_INTEGRITY_FORMAT_VERSION,
      eventContractVersion: AUDIT_EVENT_CONTRACT_VERSION,
    };
    const currentHash = computeAuditCurrentHash(
      auditEventToIntegrityEnvelope(event),
      signingKey.key,
    );
    const signedEvent = { ...event, currentHash };
    const rows = await transaction
      .insert(auditEvents)
      .values({
        id: signedEvent.id,
        tenantId: signedEvent.tenantId,
        sequence: signedEvent.sequence,
        eventType: signedEvent.eventType,
        actorMembershipId: signedEvent.actorMembershipId,
        resourceType: signedEvent.resourceType,
        resourceId: signedEvent.resourceId,
        resourceVersion: signedEvent.resourceVersion,
        occurredAt: signedEvent.occurredAt,
        eventFacts: signedEvent.eventFacts,
        previousHash: signedEvent.previousHash,
        currentHash: signedEvent.currentHash,
        keyVersion: signedEvent.keyVersion,
        integrityFormatVersion: signedEvent.integrityFormatVersion,
        eventContractVersion: signedEvent.eventContractVersion,
      })
      .returning();
    const persisted = rows[0] ? toAuditEvent(rows[0]) : null;
    if (persisted === null || persisted.currentHash !== currentHash) {
      throw new Error("AuditEvent append returned an invalid persisted row.");
    }
    return persisted;
  }

  /**
   * Appends one minimized Sports configuration event to the same transaction
   * as its resource mutation. The closed event/resource pairs are validated
   * again here so callers cannot turn the audit repository into a generic
   * event-writing escape hatch.
   */
  public async appendSportsMutationInTransaction(
    transaction: AuditEventTransactionDatabase,
    input: SportsAuditMutationAppendInput,
  ): Promise<AuditEvent> {
    const eventFacts = normalizeSportsAuditEventFacts(
      input.eventFacts,
      input.eventType,
      input.resourceType,
    );
    if (
      !isUuid(input.tenantId) ||
      !isUuid(input.actorMembershipId) ||
      !isUuid(input.resourceId) ||
      !isPositiveInteger(input.resourceVersion) ||
      !(input.occurredAt instanceof Date) ||
      Number.isNaN(input.occurredAt.getTime()) ||
      !SPORTS_AUDIT_EVENT_TYPES.includes(input.eventType) ||
      eventFacts === null
    ) {
      throw new Error("Invalid Sports audit input.");
    }

    const latestRows = await transaction
      .select({
        sequence: auditEvents.sequence,
        currentHash: auditEvents.currentHash,
      })
      .from(auditEvents)
      .where(eq(auditEvents.tenantId, input.tenantId))
      .orderBy(desc(auditEvents.sequence))
      .limit(1);
    const latest = latestRows[0];
    const sequence = latest === undefined ? 1 : latest.sequence + 1;
    const previousHash = latest?.currentHash ?? "0".repeat(64);
    if (!isPositiveInteger(sequence) || !/^[0-9a-f]{64}$/.test(previousHash)) {
      throw new Error("Invalid prior Tenant audit chain state.");
    }

    const signingKey = this.dependencies.keyProvider.getActiveSigningKey();
    if (signingKey === null) {
      throw new Error("No active AuditEvent signing key is configured.");
    }

    const event: AuditEvent = {
      id: (this.dependencies.eventIdFactory ?? randomUUID)(),
      tenantId: input.tenantId.toLowerCase(),
      sequence,
      eventType: input.eventType,
      actorMembershipId: input.actorMembershipId.toLowerCase(),
      resourceType: input.resourceType,
      resourceId: input.resourceId.toLowerCase(),
      resourceVersion: input.resourceVersion,
      occurredAt: input.occurredAt,
      eventFacts,
      previousHash,
      currentHash: "",
      keyVersion: signingKey.keyVersion,
      integrityFormatVersion: AUDIT_INTEGRITY_FORMAT_VERSION,
      eventContractVersion: AUDIT_EVENT_CONTRACT_VERSION,
    };
    const currentHash = computeAuditCurrentHash(
      auditEventToIntegrityEnvelope(event),
      signingKey.key,
    );
    const signedEvent = { ...event, currentHash };
    const rows = await transaction
      .insert(auditEvents)
      .values({
        id: signedEvent.id,
        tenantId: signedEvent.tenantId,
        sequence: signedEvent.sequence,
        eventType: signedEvent.eventType,
        actorMembershipId: signedEvent.actorMembershipId,
        resourceType: signedEvent.resourceType,
        resourceId: signedEvent.resourceId,
        resourceVersion: signedEvent.resourceVersion,
        occurredAt: signedEvent.occurredAt,
        eventFacts: signedEvent.eventFacts,
        previousHash: signedEvent.previousHash,
        currentHash: signedEvent.currentHash,
        keyVersion: signedEvent.keyVersion,
        integrityFormatVersion: signedEvent.integrityFormatVersion,
        eventContractVersion: signedEvent.eventContractVersion,
      })
      .returning();
    const persisted = rows[0] ? toAuditEvent(rows[0]) : null;
    if (
      persisted === null ||
      persisted.currentHash !== currentHash ||
      persisted.eventType !== input.eventType ||
      persisted.resourceType !== input.resourceType
    ) {
      throw new Error("Sports audit append returned an invalid persisted row.");
    }
    return persisted;
  }

  /** Appends a closed Fixture lifecycle event to the same transaction as the
   * Fixture mutation. The append-only repository deliberately exposes no
   * update, delete, truncate, or generic event-writing operation. */
  public async appendFixtureMutationInTransaction(
    transaction: AuditEventTransactionDatabase,
    input: FixtureAuditMutationAppendInput,
  ): Promise<AuditEvent> {
    const eventFacts = normalizeFixtureAuditEventFacts(
      input.eventFacts,
      input.eventType,
    );
    if (
      !isUuid(input.tenantId) ||
      !isUuid(input.actorMembershipId) ||
      !isUuid(input.resourceId) ||
      !isPositiveInteger(input.resourceVersion) ||
      !(input.occurredAt instanceof Date) ||
      Number.isNaN(input.occurredAt.getTime()) ||
      !FIXTURE_AUDIT_EVENT_TYPES.includes(input.eventType) ||
      eventFacts === null
    ) {
      throw new Error("Invalid Fixture audit input.");
    }

    const latestRows = await transaction
      .select({ sequence: auditEvents.sequence, currentHash: auditEvents.currentHash })
      .from(auditEvents)
      .where(eq(auditEvents.tenantId, input.tenantId))
      .orderBy(desc(auditEvents.sequence))
      .limit(1);
    const latest = latestRows[0];
    const sequence = latest === undefined ? 1 : latest.sequence + 1;
    const previousHash = latest?.currentHash ?? "0".repeat(64);
    if (!isPositiveInteger(sequence) || !/^[0-9a-f]{64}$/.test(previousHash)) {
      throw new Error("Invalid prior Tenant audit chain state.");
    }

    const signingKey = this.dependencies.keyProvider.getActiveSigningKey();
    if (signingKey === null) {
      throw new Error("No active AuditEvent signing key is configured.");
    }

    const event: AuditEvent = {
      id: (this.dependencies.eventIdFactory ?? randomUUID)(),
      tenantId: input.tenantId.toLowerCase(),
      sequence,
      eventType: input.eventType,
      actorMembershipId: input.actorMembershipId.toLowerCase(),
      resourceType: "fixture",
      resourceId: input.resourceId.toLowerCase(),
      resourceVersion: input.resourceVersion,
      occurredAt: input.occurredAt,
      eventFacts,
      previousHash,
      currentHash: "",
      keyVersion: signingKey.keyVersion,
      integrityFormatVersion: AUDIT_INTEGRITY_FORMAT_VERSION,
      eventContractVersion: AUDIT_EVENT_CONTRACT_VERSION,
    };
    const currentHash = computeAuditCurrentHash(
      auditEventToIntegrityEnvelope(event),
      signingKey.key,
    );
    const signedEvent = { ...event, currentHash };
    const rows = await transaction
      .insert(auditEvents)
      .values({
        id: signedEvent.id,
        tenantId: signedEvent.tenantId,
        sequence: signedEvent.sequence,
        eventType: signedEvent.eventType,
        actorMembershipId: signedEvent.actorMembershipId,
        resourceType: signedEvent.resourceType,
        resourceId: signedEvent.resourceId,
        resourceVersion: signedEvent.resourceVersion,
        occurredAt: signedEvent.occurredAt,
        eventFacts: signedEvent.eventFacts,
        previousHash: signedEvent.previousHash,
        currentHash: signedEvent.currentHash,
        keyVersion: signedEvent.keyVersion,
        integrityFormatVersion: signedEvent.integrityFormatVersion,
        eventContractVersion: signedEvent.eventContractVersion,
      })
      .returning();
    const persisted = rows[0] ? toAuditEvent(rows[0]) : null;
    if (
      persisted === null ||
      persisted.currentHash !== currentHash ||
      persisted.eventType !== input.eventType ||
      persisted.resourceType !== "fixture"
    ) {
      throw new Error("Fixture audit append returned an invalid persisted row.");
    }
    return persisted;
  }

  /** Appends one closed Result lifecycle event atomically with the Result
   * mutation. Result revisions themselves are append-only database rows; the
   * audit chain records the aggregate transition without exposing actor IDs to
   * student read models. */
  public async appendResultMutationInTransaction(
    transaction: AuditEventTransactionDatabase,
    input: ResultAuditMutationAppendInput,
  ): Promise<AuditEvent> {
    const eventFacts = normalizeResultAuditEventFacts(
      input.eventFacts,
      input.eventType,
    );
    if (
      !isUuid(input.tenantId) ||
      !isUuid(input.actorMembershipId) ||
      !isUuid(input.resourceId) ||
      !isPositiveInteger(input.resourceVersion) ||
      !(input.occurredAt instanceof Date) ||
      Number.isNaN(input.occurredAt.getTime()) ||
      !RESULT_AUDIT_EVENT_TYPES.includes(input.eventType) ||
      eventFacts === null
    ) {
      throw new Error("Invalid Result audit input.");
    }

    const latestRows = await transaction
      .select({ sequence: auditEvents.sequence, currentHash: auditEvents.currentHash })
      .from(auditEvents)
      .where(eq(auditEvents.tenantId, input.tenantId))
      .orderBy(desc(auditEvents.sequence))
      .limit(1);
    const latest = latestRows[0];
    const sequence = latest === undefined ? 1 : latest.sequence + 1;
    const previousHash = latest?.currentHash ?? "0".repeat(64);
    if (!isPositiveInteger(sequence) || !/^[0-9a-f]{64}$/.test(previousHash)) {
      throw new Error("Invalid prior Tenant audit chain state.");
    }

    const signingKey = this.dependencies.keyProvider.getActiveSigningKey();
    if (signingKey === null) {
      throw new Error("No active AuditEvent signing key is configured.");
    }

    const event: AuditEvent = {
      id: (this.dependencies.eventIdFactory ?? randomUUID)(),
      tenantId: input.tenantId.toLowerCase(),
      sequence,
      eventType: input.eventType,
      actorMembershipId: input.actorMembershipId.toLowerCase(),
      resourceType: "result",
      resourceId: input.resourceId.toLowerCase(),
      resourceVersion: input.resourceVersion,
      occurredAt: input.occurredAt,
      eventFacts,
      previousHash,
      currentHash: "",
      keyVersion: signingKey.keyVersion,
      integrityFormatVersion: AUDIT_INTEGRITY_FORMAT_VERSION,
      eventContractVersion: AUDIT_EVENT_CONTRACT_VERSION,
    };
    const currentHash = computeAuditCurrentHash(
      auditEventToIntegrityEnvelope(event),
      signingKey.key,
    );
    const signedEvent = { ...event, currentHash };
    const rows = await transaction
      .insert(auditEvents)
      .values({
        id: signedEvent.id,
        tenantId: signedEvent.tenantId,
        sequence: signedEvent.sequence,
        eventType: signedEvent.eventType,
        actorMembershipId: signedEvent.actorMembershipId,
        resourceType: signedEvent.resourceType,
        resourceId: signedEvent.resourceId,
        resourceVersion: signedEvent.resourceVersion,
        occurredAt: signedEvent.occurredAt,
        eventFacts: signedEvent.eventFacts,
        previousHash: signedEvent.previousHash,
        currentHash: signedEvent.currentHash,
        keyVersion: signedEvent.keyVersion,
        integrityFormatVersion: signedEvent.integrityFormatVersion,
        eventContractVersion: signedEvent.eventContractVersion,
      })
      .returning();
    const persisted = rows[0] ? toAuditEvent(rows[0]) : null;
    if (
      persisted === null ||
      persisted.currentHash !== currentHash ||
      persisted.eventType !== input.eventType ||
      persisted.resourceType !== "result"
    ) {
      throw new Error("Result audit append returned an invalid persisted row.");
    }
    return persisted;
  }

  /** Appends one closed Event Core lifecycle event atomically with the Event
   * mutation. Event facts intentionally contain no content or audience data. */
  public async appendEventMutationInTransaction(
    transaction: AuditEventTransactionDatabase,
    input: EventAuditMutationAppendInput,
  ): Promise<AuditEvent> {
    const eventFacts = normalizeEventAuditEventFacts(
      input.eventFacts,
      input.eventType,
    );
    if (
      !isUuid(input.tenantId) ||
      !isUuid(input.actorMembershipId) ||
      !isUuid(input.resourceId) ||
      !isPositiveInteger(input.resourceVersion) ||
      !(input.occurredAt instanceof Date) ||
      Number.isNaN(input.occurredAt.getTime()) ||
      !EVENT_AUDIT_EVENT_TYPES.includes(input.eventType) ||
      eventFacts === null
    ) {
      throw new Error("Invalid Event audit input.");
    }

    const latestRows = await transaction
      .select({ sequence: auditEvents.sequence, currentHash: auditEvents.currentHash })
      .from(auditEvents)
      .where(eq(auditEvents.tenantId, input.tenantId))
      .orderBy(desc(auditEvents.sequence))
      .limit(1);
    const latest = latestRows[0];
    const sequence = latest === undefined ? 1 : latest.sequence + 1;
    const previousHash = latest?.currentHash ?? "0".repeat(64);
    if (!isPositiveInteger(sequence) || !/^[0-9a-f]{64}$/.test(previousHash)) {
      throw new Error("Invalid prior Tenant audit chain state.");
    }

    const signingKey = this.dependencies.keyProvider.getActiveSigningKey();
    if (signingKey === null) {
      throw new Error("No active AuditEvent signing key is configured.");
    }

    const event: AuditEvent = {
      id: (this.dependencies.eventIdFactory ?? randomUUID)(),
      tenantId: input.tenantId.toLowerCase(),
      sequence,
      eventType: input.eventType,
      actorMembershipId: input.actorMembershipId.toLowerCase(),
      resourceType: "event",
      resourceId: input.resourceId.toLowerCase(),
      resourceVersion: input.resourceVersion,
      occurredAt: input.occurredAt,
      eventFacts,
      previousHash,
      currentHash: "",
      keyVersion: signingKey.keyVersion,
      integrityFormatVersion: AUDIT_INTEGRITY_FORMAT_VERSION,
      eventContractVersion: AUDIT_EVENT_CONTRACT_VERSION,
    };
    const currentHash = computeAuditCurrentHash(
      auditEventToIntegrityEnvelope(event),
      signingKey.key,
    );
    const signedEvent = { ...event, currentHash };
    const rows = await transaction
      .insert(auditEvents)
      .values({
        id: signedEvent.id,
        tenantId: signedEvent.tenantId,
        sequence: signedEvent.sequence,
        eventType: signedEvent.eventType,
        actorMembershipId: signedEvent.actorMembershipId,
        resourceType: signedEvent.resourceType,
        resourceId: signedEvent.resourceId,
        resourceVersion: signedEvent.resourceVersion,
        occurredAt: signedEvent.occurredAt,
        eventFacts: signedEvent.eventFacts,
        previousHash: signedEvent.previousHash,
        currentHash: signedEvent.currentHash,
        keyVersion: signedEvent.keyVersion,
        integrityFormatVersion: signedEvent.integrityFormatVersion,
        eventContractVersion: signedEvent.eventContractVersion,
      })
      .returning();
    const persisted = rows[0] ? toAuditEvent(rows[0]) : null;
    if (
      persisted === null ||
      persisted.currentHash !== currentHash ||
      persisted.eventType !== input.eventType ||
      persisted.resourceType !== "event"
    ) {
      throw new Error("Event audit append returned an invalid persisted row.");
    }
    return persisted;
  }

  /** Appends one minimized Organiser lifecycle event atomically with the
   * Organiser mutation. The append-only repository exposes no generic writer. */
  public async appendOrganiserMutationInTransaction(
    transaction: AuditEventTransactionDatabase,
    input: OrganiserAuditMutationAppendInput,
  ): Promise<AuditEvent> {
    const eventFacts = normalizeOrganiserAuditEventFacts(
      input.eventFacts,
      input.eventType,
    );
    if (
      !isUuid(input.tenantId) ||
      !isUuid(input.actorMembershipId) ||
      !isUuid(input.resourceId) ||
      !isPositiveInteger(input.resourceVersion) ||
      !(input.occurredAt instanceof Date) ||
      Number.isNaN(input.occurredAt.getTime()) ||
      !ORGANISER_AUDIT_EVENT_TYPES.includes(input.eventType) ||
      eventFacts === null
    ) {
      throw new Error("Invalid Organiser audit input.");
    }

    const latestRows = await transaction
      .select({ sequence: auditEvents.sequence, currentHash: auditEvents.currentHash })
      .from(auditEvents)
      .where(eq(auditEvents.tenantId, input.tenantId))
      .orderBy(desc(auditEvents.sequence))
      .limit(1);
    const latest = latestRows[0];
    const sequence = latest === undefined ? 1 : latest.sequence + 1;
    const previousHash = latest?.currentHash ?? "0".repeat(64);
    if (!isPositiveInteger(sequence) || !/^[0-9a-f]{64}$/.test(previousHash)) {
      throw new Error("Invalid prior Tenant audit chain state.");
    }

    const signingKey = this.dependencies.keyProvider.getActiveSigningKey();
    if (signingKey === null) {
      throw new Error("No active AuditEvent signing key is configured.");
    }

    const event: AuditEvent = {
      id: (this.dependencies.eventIdFactory ?? randomUUID)(),
      tenantId: input.tenantId.toLowerCase(),
      sequence,
      eventType: input.eventType,
      actorMembershipId: input.actorMembershipId.toLowerCase(),
      resourceType: "organiser",
      resourceId: input.resourceId.toLowerCase(),
      resourceVersion: input.resourceVersion,
      occurredAt: input.occurredAt,
      eventFacts,
      previousHash,
      currentHash: "",
      keyVersion: signingKey.keyVersion,
      integrityFormatVersion: AUDIT_INTEGRITY_FORMAT_VERSION,
      eventContractVersion: AUDIT_EVENT_CONTRACT_VERSION,
    };
    const currentHash = computeAuditCurrentHash(
      auditEventToIntegrityEnvelope(event),
      signingKey.key,
    );
    const signedEvent = { ...event, currentHash };
    const rows = await transaction
      .insert(auditEvents)
      .values({
        id: signedEvent.id,
        tenantId: signedEvent.tenantId,
        sequence: signedEvent.sequence,
        eventType: signedEvent.eventType,
        actorMembershipId: signedEvent.actorMembershipId,
        resourceType: signedEvent.resourceType,
        resourceId: signedEvent.resourceId,
        resourceVersion: signedEvent.resourceVersion,
        occurredAt: signedEvent.occurredAt,
        eventFacts: signedEvent.eventFacts,
        previousHash: signedEvent.previousHash,
        currentHash: signedEvent.currentHash,
        keyVersion: signedEvent.keyVersion,
        integrityFormatVersion: signedEvent.integrityFormatVersion,
        eventContractVersion: signedEvent.eventContractVersion,
      })
      .returning();
    const persisted = rows[0] ? toAuditEvent(rows[0]) : null;
    if (
      persisted === null ||
      persisted.currentHash !== currentHash ||
      persisted.eventType !== input.eventType ||
      persisted.resourceType !== "organiser"
    ) {
      throw new Error("Organiser audit append returned an invalid persisted row.");
    }
    return persisted;
  }

  /** The caller holds the existing tenant and mutation locks. Only the exact, newly
   * persisted assessment row is referenced. No URL or evidence contents are copied. */
  public async appendOpportunityAssessmentInTransaction(
    transaction: AuditEventTransactionDatabase, input: OpportunityAssessmentAuditAppendInput,
  ): Promise<AuditEvent> {
    if (!input || !isUuid(input.tenantId) || !isUuid(input.actorMembershipId) ||
        !isUuid(input.opportunityId) || !isUuid(input.vettingRecordId) ||
        !isPositiveInteger(input.checkedVersion) || input.checkedVersion > 2147483647) {
      throw new Error("Invalid Opportunity assessment audit input.");
    }
    const eventFacts = normalizeOpportunityAssessmentAuditFacts({ vettingRecordId: input.vettingRecordId });
    if (!eventFacts) throw new Error("Invalid Opportunity assessment audit facts.");
    const records = await transaction.select({
      id: opportunityVettingRecords.id, tenantId: opportunityVettingRecords.tenantId,
      actorMembershipId: opportunityVettingRecords.actorMembershipId, opportunityId: opportunityVettingRecords.opportunityId,
      checkedVersion: opportunityVettingRecords.checkedVersion, checkedAt: opportunityVettingRecords.checkedAt,
    }).from(opportunityVettingRecords).where(and(
      eq(opportunityVettingRecords.tenantId, input.tenantId), eq(opportunityVettingRecords.id, input.vettingRecordId),
      eq(opportunityVettingRecords.opportunityId, input.opportunityId),
      eq(opportunityVettingRecords.actorMembershipId, input.actorMembershipId),
      eq(opportunityVettingRecords.checkedVersion, input.checkedVersion),
    )).limit(2);
    const record = records[0];
    if (records.length !== 1 || !record || record.id !== input.vettingRecordId ||
        record.tenantId !== input.tenantId || record.opportunityId !== input.opportunityId ||
        record.actorMembershipId !== input.actorMembershipId || record.checkedVersion !== input.checkedVersion ||
        !(record.checkedAt instanceof Date) || !Number.isFinite(record.checkedAt.getTime())) {
      throw new Error("Opportunity assessment audit record mismatch.");
    }

    const latestRows = await transaction.select({ sequence: auditEvents.sequence, currentHash: auditEvents.currentHash })
      .from(auditEvents).where(eq(auditEvents.tenantId, input.tenantId)).orderBy(desc(auditEvents.sequence)).limit(1);
    const latest = latestRows[0];
    const sequence = latest === undefined ? 1 : latest.sequence + 1;
    const previousHash = latest?.currentHash ?? "0".repeat(64);
    if (!isPositiveInteger(sequence) || sequence > 2147483647 || !/^[0-9a-f]{64}$/.test(previousHash)) {
      throw new Error("Invalid prior Tenant audit chain state.");
    }
    const key = this.dependencies.keyProvider.getActiveSigningKey();
    if (!key) throw new Error("No active AuditEvent signing key is configured.");
    const event: AuditEvent = {
      id: (this.dependencies.eventIdFactory ?? randomUUID)(), tenantId: input.tenantId,
      sequence, eventType: "opportunity.assessment_recorded", actorMembershipId: input.actorMembershipId,
      resourceType: "opportunity", resourceId: input.opportunityId, resourceVersion: input.checkedVersion,
      occurredAt: record.checkedAt, eventFacts, previousHash, currentHash: "", keyVersion: key.keyVersion,
      integrityFormatVersion: AUDIT_INTEGRITY_FORMAT_VERSION, eventContractVersion: AUDIT_EVENT_CONTRACT_VERSION,
    };
    const currentHash = computeAuditCurrentHash(auditEventToIntegrityEnvelope(event), key.key);
    const rows = await transaction.insert(auditEvents).values({ ...event, currentHash }).returning();
    const persisted = rows.length === 1 ? toAuditEvent(rows[0]) : null;
    if (!persisted || persisted.currentHash !== currentHash ||
        !verifyAuditEvent(persisted, this.dependencies.keyProvider)) {
      throw new Error("Opportunity assessment audit append did not persist the signed event.");
    }
    return persisted;
  }

  /** Internal closed Sponsor/Placement append. The current synthetic business
   * authority and exclusive Tenant/resource locks are held by the caller's
   * transaction; call immediately after its verified write. This method does
   * not create a grant, an authority permit, or prove an editor from a row. */
  public async appendSponsorshipMutationInTransaction(
    transaction:SponsorshipAuditTransaction,input:SponsorshipAuditMutationAppendInput,
  ):Promise<SponsorshipAuditMutationAppendInput>{
    const keys=["tenantId","actorMembershipId","resourceType","resourceId","resourceVersion","eventType","occurredAt","eventFacts"];
    if(!input||typeof input!=="object"||Array.isArray(input)||Object.keys(input).length!==keys.length||
      !keys.every(k=>Object.prototype.hasOwnProperty.call(input,k))||
      !isUuid(input.tenantId)||!isUuid(input.actorMembershipId)||!isUuid(input.resourceId)||
      !isPositiveInteger(input.resourceVersion)||input.resourceVersion>2147483647||
      !SPONSORSHIP_AUDIT_EVENT_TYPES.includes(input.eventType)||typeof input.occurredAt!=="string"||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(input.occurredAt))
      throw new Error("Invalid Sponsorship audit input.");
    const occurredAt=new Date(input.occurredAt);
    const expected=normalizeSponsorshipAuditEventFacts(input.eventFacts,input.eventType,input.resourceType,input.resourceVersion);
    if(!Number.isFinite(occurredAt.getTime())||occurredAt.toISOString()!==input.occurredAt||!expected)
      throw new Error("Invalid Sponsorship audit facts.");
    const sameTime=(at:Date|null|undefined)=>at instanceof Date&&at.getTime()===occurredAt.getTime();
    // This is actor identity/ownership only, not a real role or grant decision.
    const actors=await transaction.select({id:memberships.id,tenantId:memberships.tenantId,lifecycle:memberships.lifecycle})
      .from(memberships).where(and(eq(memberships.tenantId,input.tenantId),eq(memberships.id,input.actorMembershipId))).limit(2);
    if(actors.length!==1||actors[0]?.id!==input.actorMembershipId||actors[0].tenantId!==input.tenantId||actors[0].lifecycle!=="verified")
      throw new Error("Sponsorship audit actor mismatch.");
    let derived:unknown=null;
    if(input.resourceType==="sponsor"){
      const rows=await transaction.select({id:sponsors.id,tenantId:sponsors.tenantId,version:sponsors.version,createdAt:sponsors.createdAt,updatedAt:sponsors.updatedAt,
        createdPrecise:sql<boolean>`${sponsors.createdAt}=date_trunc('milliseconds',${sponsors.createdAt})`,
        updatedPrecise:sql<boolean>`${sponsors.updatedAt}=date_trunc('milliseconds',${sponsors.updatedAt})`})
        .from(sponsors).where(and(eq(sponsors.tenantId,input.tenantId),eq(sponsors.id,input.resourceId))).limit(2);
      const row=rows[0];
      if(rows.length!==1||!row||row.id!==input.resourceId||row.tenantId!==input.tenantId||
        row.version!==input.resourceVersion||!sameTime(row.updatedAt)||row.updatedPrecise!==true)
        throw new Error("Sponsorship audit Sponsor revision mismatch.");
      if(input.eventType==="sponsor.created"&&row.version===1&&row.createdPrecise===true&&sameTime(row.createdAt))
        derived={action:"created",version:row.version};
      if(input.eventType==="sponsor.changed"&&row.version>=2)
        derived={action:"changed",version:row.version};
      // Sponsor actor and draft editor are intentionally not duplicated on the
      // resource record; the trusted business port supplies current actor proof.
    }else{
      const rows=await transaction.select({id:sponsorPlacements.id,tenantId:sponsorPlacements.tenantId,version:sponsorPlacements.version,
        lifecycle:sponsorPlacements.lifecycle,creator:sponsorPlacements.creatorMembershipId,approver:sponsorPlacements.approvedByMembershipId,
        suspender:sponsorPlacements.suspendedByMembershipId,draftVersion:sponsorPlacements.approvalDraftVersion,approvedVersion:sponsorPlacements.approvedVersion,
        policyVersion:sponsorPlacements.approvalPolicyVersion,affirmed:sponsorPlacements.complianceAffirmed,
        createdAt:sponsorPlacements.createdAt,updatedAt:sponsorPlacements.updatedAt,approvedAt:sponsorPlacements.approvedAt,suspendedAt:sponsorPlacements.suspendedAt,
        createdPrecise:sql<boolean>`${sponsorPlacements.createdAt}=date_trunc('milliseconds',${sponsorPlacements.createdAt})`,
        updatedPrecise:sql<boolean>`${sponsorPlacements.updatedAt}=date_trunc('milliseconds',${sponsorPlacements.updatedAt})`,
        approvedPrecise:sql<boolean|null>`${sponsorPlacements.approvedAt}=date_trunc('milliseconds',${sponsorPlacements.approvedAt})`,
        suspendedPrecise:sql<boolean|null>`${sponsorPlacements.suspendedAt}=date_trunc('milliseconds',${sponsorPlacements.suspendedAt})`})
        .from(sponsorPlacements).where(and(eq(sponsorPlacements.tenantId,input.tenantId),eq(sponsorPlacements.id,input.resourceId))).limit(2);
      const row=rows[0];
      if(rows.length!==1||!row||row.id!==input.resourceId||row.tenantId!==input.tenantId||row.version!==input.resourceVersion||
        !sameTime(row.updatedAt)||row.updatedPrecise!==true)
        throw new Error("Sponsorship audit Placement revision mismatch.");
      if(row.lifecycle==="draft"&&row.approver===null&&row.approvedVersion===null&&row.draftVersion===null&&row.policyVersion===null&&
        row.approvedAt===null&&!row.affirmed&&row.suspender===null&&row.suspendedAt===null){
        if(input.eventType==="placement.draft_created"&&row.creator===input.actorMembershipId&&row.version===1&&row.createdPrecise===true&&sameTime(row.createdAt))
          derived={action:"draft_created",version:row.version,lifecycle:"draft"};
        if(input.eventType==="placement.draft_changed"&&row.version>=2)
          derived={action:"draft_changed",version:row.version,lifecycle:"draft"};
      }
      if(input.eventType==="placement.approved"&&row.lifecycle==="approved"&&row.approver===input.actorMembershipId&&
        row.approvedVersion===row.version&&row.approvedPrecise===true&&sameTime(row.approvedAt)&&row.suspender===null&&row.suspendedAt===null)
        derived={action:"approved",lifecycle:"approved",version:row.version,approvalDraftVersion:row.draftVersion,
          policyVersion:row.policyVersion,complianceAffirmed:row.affirmed};
      if(input.eventType==="placement.suspended"&&row.lifecycle==="suspended"&&row.suspender===input.actorMembershipId&&
        row.suspendedPrecise===true&&sameTime(row.suspendedAt))
        derived={action:"suspended",lifecycle:"suspended",version:row.version,approvedVersion:row.approvedVersion};
    }
    const eventFacts=normalizeSponsorshipAuditEventFacts(derived,input.eventType,input.resourceType,input.resourceVersion);
    if(!eventFacts||JSON.stringify(eventFacts)!==JSON.stringify(expected))
      throw new Error("Sponsorship audit exact persisted facts mismatch.");

    // Existing Tenant exclusive chain lock is held by the verified business
    // transaction. Validate its latest signed head before extending; merely
    // signing and verifying the new row with the same wrong key is insufficient.
    const keyProvider=this.dependencies.keyProvider;
    const validKey=(key:unknown):key is Uint8Array=>key instanceof Uint8Array&&key.byteLength>=32;
    const latestRows=await transaction.select().from(auditEvents).where(eq(auditEvents.tenantId,input.tenantId)).orderBy(desc(auditEvents.sequence)).limit(1);
    if(latestRows.length>1)throw new Error("Sponsorship audit ambiguous Tenant head.");
    const previous=latestRows[0]?toAuditEvent(latestRows[0]):null;
    const genesis="0".repeat(64);
    if(latestRows.length===1&&(!previous||previous.tenantId!==input.tenantId||
      !isPositiveInteger(previous.sequence)||previous.sequence>=2147483647||
      (previous.sequence===1&&previous.previousHash!==genesis)||
      !isPositiveInteger(previous.keyVersion)||previous.keyVersion>2147483647||
      !validKey(keyProvider.getVerificationKey(previous.keyVersion))||!verifyAuditEvent(previous,keyProvider)))
      throw new Error("Sponsorship audit invalid Tenant head.");
    const key=keyProvider.getActiveSigningKey();
    if(!key||!isPositiveInteger(key.keyVersion)||key.keyVersion>2147483647||!validKey(key.key))
      throw new Error("Sponsorship audit signing key unavailable.");
    const currentVerificationKey=keyProvider.getVerificationKey(key.keyVersion);
    if(!validKey(currentVerificationKey)||currentVerificationKey.byteLength!==key.key.byteLength||
      !timingSafeEqual(currentVerificationKey,key.key))
      throw new Error("Sponsorship audit verification key mismatch.");
    const signed:AuditEvent={
      id:(this.dependencies.eventIdFactory??randomUUID)(),tenantId:input.tenantId,sequence:previous?previous.sequence+1:1,
      eventType:input.eventType,actorMembershipId:input.actorMembershipId,resourceType:input.resourceType,resourceId:input.resourceId,
      resourceVersion:input.resourceVersion,occurredAt,eventFacts,previousHash:previous?.currentHash??genesis,currentHash:"",
      keyVersion:key.keyVersion,integrityFormatVersion:AUDIT_INTEGRITY_FORMAT_VERSION,eventContractVersion:AUDIT_EVENT_CONTRACT_VERSION,
    };
    const envelope=auditEventToIntegrityEnvelope(signed);
    const currentHash=computeAuditCurrentHash(envelope,key.key);
    const rows=await transaction.insert(auditEvents).values({...signed,currentHash}).returning();
    const persisted=rows.length===1?toAuditEvent(rows[0]!):null;
    if(!persisted||persisted.currentHash!==currentHash||
      canonicalizeAuditIntegrityEnvelope(auditEventToIntegrityEnvelope(persisted))!==canonicalizeAuditIntegrityEnvelope(envelope)||
      !verifyAuditEvent(persisted,keyProvider))
      throw new Error("Sponsorship audit exact signed append mismatch.");
    // Only the existing opaque business receipt fields; no key/hash/chain ID.
    return Object.freeze({tenantId:input.tenantId,actorMembershipId:input.actorMembershipId,resourceType:input.resourceType,
      resourceId:input.resourceId,resourceVersion:input.resourceVersion,eventType:input.eventType,occurredAt:input.occurredAt,eventFacts});
  }

  /** Local ordinary correction; exact existing Tenant transaction is already locked.
   * The application calls only from the independently admitted disposable mutation. */
  public async appendLocalPublicationRevisionInTransaction(
    transaction: Parameters<Parameters<CampusHubDatabase["transaction"]>[0]>[0],
    input: Readonly<{tenantId:string;actorMembershipId:string;publicationId:string;
      publicationVersion:number;occurredAt:Date;eventType:PublicationRevisionAuditEventType;
      eventFacts:PublicationRevisionAuditEventFacts}>,
  ):Promise<void> {
    const facts=normalizePublicationRevisionAuditEventFacts(input.eventFacts,input.eventType,input.publicationVersion);
    const fixture=localPublicationFixture(),retract=input.eventType==="publication.retracted";
    if(!fixture?.revisionEnabled||(retract&&(!fixture.retractionEnabled||!fixture.plans.some(plan=>
         plan.tenantId===input.tenantId&&plan.publisherMembershipId===input.actorMembershipId)))||!facts||!isUuid(input.tenantId)||
       !isUuid(input.actorMembershipId)||!isUuid(input.publicationId)||
       !(input.occurredAt instanceof Date)||!Number.isFinite(input.occurredAt.getTime()))
      throw new Error("Invalid local publication revision audit input.");
    const rows=await transaction.select({version:publications.version,lifecycle:publications.lifecycle,updatedAt:publications.updatedAt})
      .from(publications).where(and(eq(publications.tenantId,input.tenantId),eq(publications.id,input.publicationId))).limit(1);
    const resource=rows[0];
    if(!resource||resource.version!==facts.newVersion||resource.lifecycle!==facts.lifecycle||
        resource.updatedAt.getTime()!==input.occurredAt.getTime())throw new Error("Publication revision resource mismatch.");
    const recorded=await transaction.execute<{present:boolean}>(sql`
      SELECT EXISTS(SELECT 1 FROM local_publication_revisions WHERE tenant_id=${input.tenantId}
        AND publication_id=${input.publicationId} AND previous_version=${facts.previousVersion}
        AND new_version=${facts.newVersion} AND mutation=${retract?'retract':'correct'}
        AND actor_membership_id=${input.actorMembershipId} AND recorded_at=${input.occurredAt}) AS present
    `);
    if(recorded.rows[0]?.present!==true)throw new Error("Publication revision history mismatch.");
    const keyProvider=this.dependencies.keyProvider;
    const latestRows=await transaction.select().from(auditEvents).where(eq(auditEvents.tenantId,input.tenantId)).orderBy(desc(auditEvents.sequence)).limit(1);
    const previous=latestRows[0]?toAuditEvent(latestRows[0]):null,genesis="0".repeat(64);
    if(latestRows.length===1&&(!previous||previous.tenantId!==input.tenantId||
      !isPositiveInteger(previous.sequence)||previous.sequence>=2147483647||
      (previous.sequence===1&&previous.previousHash!==genesis)||!verifyAuditEvent(previous,keyProvider)))
      throw new Error("Invalid publication audit chain head.");
    const key=keyProvider.getActiveSigningKey();
    if(!key||!isPositiveInteger(key.keyVersion)||key.keyVersion>2147483647||key.key.byteLength<32)
      throw new Error("Publication revision audit key unavailable.");
    const verification=keyProvider.getVerificationKey(key.keyVersion);
    if(!verification||verification.byteLength!==key.key.byteLength||!timingSafeEqual(verification,key.key))
      throw new Error("Publication revision audit verification key mismatch.");
    const event:AuditEvent={
      id:(this.dependencies.eventIdFactory??randomUUID)(),tenantId:input.tenantId,
      sequence:previous?previous.sequence+1:1,eventType:input.eventType,actorMembershipId:input.actorMembershipId,
      resourceType:"publication",resourceId:input.publicationId,resourceVersion:facts.newVersion,
      occurredAt:input.occurredAt,eventFacts:facts,previousHash:previous?.currentHash??genesis,currentHash:"",
      keyVersion:key.keyVersion,integrityFormatVersion:AUDIT_INTEGRITY_FORMAT_VERSION,eventContractVersion:AUDIT_EVENT_CONTRACT_VERSION,
    };
    const envelope=auditEventToIntegrityEnvelope(event),currentHash=computeAuditCurrentHash(envelope,key.key);
    const inserted=await transaction.insert(auditEvents).values({...event,currentHash}).returning();
    const persisted=inserted.length===1?toAuditEvent(inserted[0]!):null;
    if(!persisted||persisted.currentHash!==currentHash||
      canonicalizeAuditIntegrityEnvelope(auditEventToIntegrityEnvelope(persisted))!==canonicalizeAuditIntegrityEnvelope(envelope)||
      !verifyAuditEvent(persisted,keyProvider))throw new Error("Local publication revision audit did not persist exactly.");
  }

  public async findAuditEventByIdForTenant(
    tenantId: string,
    eventId: string,
  ): Promise<AuditEvent | null> {
    if (!isUuid(tenantId) || !isUuid(eventId)) {
      return null;
    }

    const rows = await this.dependencies.database
      .select()
      .from(auditEvents)
      .where(and(eq(auditEvents.tenantId, tenantId), eq(auditEvents.id, eventId)))
      .limit(1);
    return rows[0] ? toAuditEvent(rows[0]) : null;
  }

  public async listAuditEventsForTenant(
    tenantId: string,
    limit = 100,
  ): Promise<readonly AuditEvent[]> {
    if (!isUuid(tenantId) || !Number.isInteger(limit) || limit < 1 || limit > 1000) {
      return [];
    }

    const rows = await this.dependencies.database
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.tenantId, tenantId))
      .orderBy(asc(auditEvents.sequence))
      .limit(limit);
    return rows.flatMap((row) => {
      const event = toAuditEvent(row);
      return event === null ? [] : [event];
    });
  }

  public async verifyAuditChainForTenant(tenantId: string): Promise<boolean> {
    if (!isUuid(tenantId)) {
      return false;
    }

    try {
      let afterSequence: number | undefined;
      let expectedSequence = 1;
      let previousHash = "0".repeat(64);

      while (true) {
        const scope =
          afterSequence === undefined
            ? eq(auditEvents.tenantId, tenantId)
            : and(
                eq(auditEvents.tenantId, tenantId),
                gt(auditEvents.sequence, afterSequence),
              );
        const rows = await this.dependencies.database
          .select()
          .from(auditEvents)
          .where(scope)
          .orderBy(asc(auditEvents.sequence))
          .limit(AUDIT_VERIFICATION_PAGE_SIZE);

        if (rows.length === 0) {
          return true;
        }

        for (const row of rows) {
          if (row.tenantId !== tenantId) {
            return false;
          }

          const event = toAuditEvent(row);
          if (
            event === null ||
            event.tenantId !== tenantId ||
            event.sequence !== expectedSequence ||
            event.previousHash !== previousHash ||
            !verifyAuditEvent(event, this.dependencies.keyProvider)
          ) {
            return false;
          }

          expectedSequence += 1;
          previousHash = event.currentHash;
          afterSequence = event.sequence;
        }
      }
    } catch {
      return false;
    }
  }
}
