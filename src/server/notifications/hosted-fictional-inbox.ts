import "server-only";
import { sql } from "drizzle-orm";
import type { CampusHomeRequest } from "@/application/content/campus-home";
import { isUuid } from "@/domain/identifiers/uuid";
import {
  NOTIFICATION_PAGE_SIZE,
  parseNotificationPageCursor,
  type NotificationListView,
} from "@/domain/notifications/local-notification-page";
import { readHostedStudentProofContract } from "@/server/config/hosted-read-proof-contract";
import { db } from "@/server/db/client";
import { createEventServices } from "@/server/events/create-event-services";

type ProofIdentity = Readonly<{ database: string; role: string }>;
type Counts = Readonly<{ total: string; unread: string }>;
type ReceiptRow = Counts & {
  cursor_valid: boolean;
  id: string | null;
  event_id: string | null;
  kind: "event_changed" | "event_cancelled" | null;
  source_version: number | null;
  created_at: Date | string | null;
  read_at: Date | string | null;
};

export type HostedFictionalInbox = Readonly<{
  tenantDisplayName: string;
  tenantTimezone: string;
  total: number;
  unread: number;
  nextAfterId: string | null;
  items: readonly Readonly<{
    id: string;
    kind: NonNullable<ReceiptRow["kind"]>;
    createdAt: Date;
    read: boolean;
    source: Readonly<{ id: string; title: string }> | null;
  }>[];
}>;

/** A new local learner proof must first be admitted by the shared strict contract.
 * The existing local proof and all remote builds stay closed. */
export function hostedFictionalInboxProof(): ProofIdentity | null {
  const proof = readHostedStudentProofContract(process.env);
  return (proof?.mode === "local" && proof.learnerReadOnly === true)||(proof?.mode==="remote"&&(proof.learnerRevision==="fictional-v3"||proof.learnerRevision==="fictional-v4"))
    ? { database: proof.database, role: proof.role }
    : null;
}

function memberIsCurrent(request: CampusHomeRequest, proof: ProofIdentity) {
  const { tenantId, membershipId, identitySubjectId } = request.context;
  return sql`current_database()::text=${proof.database} AND
    current_user::text=${proof.role} AND session_user::text=${proof.role} AND
    inet_server_addr() IS NOT NULL AND
    member.tenant_id=${tenantId} AND member.id=${membershipId} AND
    member.identity_subject_id=${identitySubjectId} AND member.lifecycle='verified' AND
    tenant.status='active'`;
}

function receiptIsOwn(alias: "r" | "b") {
  // Only the closed internal SQL aliases above are allowed; no caller input.
  return alias === "r"
    ? sql`r.tenant_id=member.tenant_id AND r.membership_id=member.id`
    : sql`b.tenant_id=member.tenant_id AND b.membership_id=member.id`;
}

function ownCounts() {
  return sql`SELECT count(*)::text AS total,count(*) FILTER (WHERE r.read_at IS NULL)::text AS unread
    FROM campushub_inbox_proof.receipts r WHERE ${receiptIsOwn("r")}`;
}

function decodeCounts(row: Counts | undefined) {
  if (!row || typeof row.total !== "string" || typeof row.unread !== "string" ||
      !/^(0|[1-9][0-9]*)$/.test(row.total) || !/^(0|[1-9][0-9]*)$/.test(row.unread)) return null;
  const total = Number(row.total), unread = Number(row.unread);
  return Number.isSafeInteger(total) && Number.isSafeInteger(unread) && unread <= total ? { total, unread } : null;
}

/** Called only with the freshly authenticated request for the selected university. */
export async function readHostedFictionalInboxBell(request: CampusHomeRequest): Promise<number | null> {
  const proof = hostedFictionalInboxProof();
  if (!proof) return null;
  try {
    const { rows } = await db.execute<Counts>(sql`
      SELECT counts.total,counts.unread
      FROM memberships member JOIN tenants tenant ON tenant.id=member.tenant_id
      CROSS JOIN LATERAL (${ownCounts()}) counts
      WHERE ${memberIsCurrent(request, proof)}
    `);
    return rows.length === 1 ? decodeCounts(rows[0])?.unread ?? null : null;
  } catch { return null; }
}

export async function readHostedFictionalInbox(
  request: CampusHomeRequest, view: NotificationListView, cursor?: unknown,
): Promise<HostedFictionalInbox | null> {
  const proof = hostedFictionalInboxProof();
  const parsed = parseNotificationPageCursor(cursor);
  if (!proof || !parsed.valid || (view !== "all" && view !== "unread")) return null;
  const after = parsed.afterId === null ? sql`TRUE` : sql`(r.created_at,r.id) < (SELECT b.created_at,b.id
    FROM campushub_inbox_proof.receipts b WHERE ${receiptIsOwn("b")} AND b.id=${parsed.afterId}::uuid)`;
  const boundary = parsed.afterId === null ? sql`TRUE` : sql`EXISTS(SELECT 1
    FROM campushub_inbox_proof.receipts b WHERE ${receiptIsOwn("b")} AND b.id=${parsed.afterId}::uuid)`;
  try {
    const { rows } = await db.execute<ReceiptRow>(sql`
      SELECT receipt.id,receipt.event_id,receipt.kind,receipt.source_version,receipt.created_at,receipt.read_at,
        counts.total,counts.unread,${boundary} AS cursor_valid
      FROM memberships member JOIN tenants tenant ON tenant.id=member.tenant_id
      CROSS JOIN LATERAL (${ownCounts()}) counts
      LEFT JOIN LATERAL (
        SELECT r.id,r.event_id,r.kind,r.source_version,r.created_at,r.read_at
        FROM campushub_inbox_proof.receipts r
        WHERE ${receiptIsOwn("r")} AND ${view === "unread" ? sql`r.read_at IS NULL` : sql`TRUE`} AND ${after}
        ORDER BY r.created_at DESC,r.id DESC LIMIT ${NOTIFICATION_PAGE_SIZE + 1}
      ) receipt ON true
      WHERE ${memberIsCurrent(request, proof)}
      ORDER BY receipt.created_at DESC,receipt.id DESC
    `);
    const first = rows[0], counts = decodeCounts(first);
    if (!first || !counts || rows.length > NOTIFICATION_PAGE_SIZE + 1 || rows.some((row) => row.cursor_valid !== true ||
        row.total !== first.total || row.unread !== first.unread)) return null;
    const seen = new Set<string>();
    const receipts = [];
    for (const row of rows) {
      if (row.id === null) {
        if (rows.length !== 1 || row.event_id !== null || row.kind !== null || row.source_version !== null ||
            row.created_at !== null || row.read_at !== null) return null;
        continue;
      }
      const { id, event_id, kind, source_version, created_at, read_at } = row;
      if (!isUuid(id) || seen.has(id) || !isUuid(event_id) || (kind !== "event_changed" && kind !== "event_cancelled") ||
          source_version === null || !Number.isSafeInteger(source_version) || source_version < 1 ||
          created_at === null || (view === "unread" && read_at !== null)) return null;
      const createdAt = new Date(created_at);
      if (!Number.isFinite(createdAt.getTime()) || (read_at !== null &&
          (!Number.isFinite(new Date(read_at).getTime()) || new Date(read_at) < createdAt))) return null;
      seen.add(id);
      receipts.push({ id, eventId: event_id, kind, sourceVersion: source_version, createdAt, read: read_at !== null });
    }
    const page = receipts.slice(0, NOTIFICATION_PAGE_SIZE);
    const eventIds = [...new Set(page.map((receipt) => receipt.eventId))];
    const sources = eventIds.length === 0 ? [] : await createEventServices().reads.getNotificationEventSources({
      eventIds, tenantId: request.context.tenantId, viewer: { kind: "membership", context: request.context },
      tenantFacts: request.tenantFacts, now: new Date(),
    }).catch(() => []);
    const byId = new Map(sources.map((source) => [source.id, source]));
    const items = page.map(({ id, eventId, kind, sourceVersion, createdAt, read }) => {
      const source = byId.get(eventId);
      return { id, kind, createdAt, read, source: source && source.tenantId === request.context.tenantId &&
        source.version >= sourceVersion ? { id: source.id, title: source.title } : null };
    });
    return { ...counts, tenantDisplayName: request.tenantDisplayName, tenantTimezone: request.tenantTimezone,
      nextAfterId: receipts.length > NOTIFICATION_PAGE_SIZE ? page.at(-1)!.id : null, items };
  } catch { return null; }
}
