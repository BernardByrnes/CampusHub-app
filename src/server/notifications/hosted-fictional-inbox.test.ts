import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CampusHomeRequest } from "@/application/content/campus-home";
import {
  hostedFictionalInboxProof,
  readHostedFictionalInbox,
  readHostedFictionalInboxBell,
} from "./hosted-fictional-inbox";

const { readContract, execute, readSources } = vi.hoisted(() => ({
  readContract: vi.fn(), execute: vi.fn(), readSources: vi.fn(),
}));
vi.mock("@/server/config/hosted-read-proof-contract", () => ({ readHostedStudentProofContract: readContract }));
vi.mock("@/server/db/client", () => ({ db: { execute } }));
vi.mock("@/server/events/create-event-services", () => ({
  createEventServices: () => ({ reads: { getNotificationEventSources: readSources } }),
}));

const uuid = (i: number) => "00000000-0000-4000-8000-" + String(i).padStart(12, "0");
const proof = { mode: "local", learnerReadOnly: true, database: "campushub_hosted_local_1020304050607080_auth_test",
  role: "campushub_hosted_student_1020304050607080" };
const request = {
  context: { tenantId: uuid(1), membershipId: uuid(2), identitySubjectId: uuid(3) },
  tenantFacts: { tenantId: uuid(1) }, tenantDisplayName: "Fictional Campus One", tenantTimezone: "Africa/Kampala",
} as CampusHomeRequest;
const normalRow = {
  cursor_valid: true, id: uuid(4), event_id: uuid(10), kind: "event_changed", source_version: 1,
  created_at: new Date("2026-12-27T10:00:00Z"), read_at: null, unread: "23", total: "31",
};
const emptyRow = {
  cursor_valid: true, id: null, event_id: null, kind: null, source_version: null, created_at: null, read_at: null,
  total: "0", unread: "0",
};
const expand = () => new PgDialect().sqlToQuery(execute.mock.lastCall![0] as SQL);

beforeEach(() => {
  readContract.mockReset().mockReturnValue(proof);
  execute.mockReset();
  readSources.mockReset().mockResolvedValue([]);
});

describe("fictional hosted inbox admission, SQL and source projection", () => {
  it.each([null, { ...proof, mode: "remote" }, { ...proof, learnerReadOnly: undefined }, { ...proof, learnerReadOnly: "true" }])(
    "does not query or read a notification source without local learner admission", async (contract) => {
      readContract.mockReturnValue(contract);
      expect(hostedFictionalInboxProof()).toBeNull();
      expect(await readHostedFictionalInboxBell(request)).toBeNull();
      expect(await readHostedFictionalInbox(request, "all")).toBeNull();
      expect(execute).not.toHaveBeenCalled();
      expect(readSources).not.toHaveBeenCalled();
    },
  );

  it("binds exact login, active tenant, current verified membership and identity in one bell count", async () => {
    execute.mockResolvedValue({ rows: [{ total: "65", unread: "43" }] });
    expect(await readHostedFictionalInboxBell(request)).toBe(43);
    const { sql, params } = expand();
    expect(execute).toHaveBeenCalledTimes(1);
    expect(sql).toContain("inet_server_addr() IS NOT NULL");
    expect(sql).toContain("current_database()::text=");
    expect(sql).toContain("current_user::text=");
    expect(sql).toContain("session_user::text=");
    expect(sql).toContain("member.identity_subject_id=");
    expect(sql).toContain("member.lifecycle='verified'");
    expect(sql).toContain("tenant.status='active'");
    expect(sql).toContain("r.membership_id=member.id");
    expect(params).toEqual([proof.database, proof.role, proof.role, uuid(1), uuid(2), uuid(3)]);
    expect(readSources).not.toHaveBeenCalled();
  });

  it("bounds and orders results before transfer, retains a whole-inbox count, and batches distinct visible sources", async () => {
    const rows = Array.from({ length: 21 }, (_, i) => ({ ...normalRow,
      id: uuid(80 - i), event_id: i === 20 ? uuid(50) : i === 0 ? uuid(11) : uuid(10) }));
    execute.mockResolvedValue({ rows });
    readSources.mockResolvedValue([{ id: uuid(10), tenantId: uuid(1), version: 1, title: "Current fictional culture fair" }]);
    const inbox = await readHostedFictionalInbox(request, "unread", uuid(90));
    expect(inbox?.items).toHaveLength(20);
    expect(inbox?.nextAfterId).toBe(uuid(61));
    expect(inbox?.unread).toBe(23);
    expect(inbox?.items[0]?.source).toBeNull();
    expect(inbox?.items[1]?.source?.title).toBe("Current fictional culture fair");
    expect(execute).toHaveBeenCalledTimes(1);
    expect(readSources).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      tenantId: uuid(1), eventIds: [uuid(11), uuid(10)], viewer: { kind: "membership", context: request.context },
    }));
    const { sql, params } = expand();
    expect(sql).toContain("b.tenant_id=member.tenant_id AND b.membership_id=member.id");
    expect(sql).toContain("r.read_at IS NULL AND (r.created_at,r.id) <");
    expect(sql).toContain("ORDER BY r.created_at DESC,r.id DESC LIMIT");
    expect(params).toContain(21);
    expect(params.filter((v) => v === uuid(90))).toHaveLength(2);
  });

  it("rejects invalid, missing, foreign or revoked boundaries without exposing a source", async () => {
    expect(await readHostedFictionalInbox(request, "all", [uuid(4), uuid(5)])).toBeNull();
    expect(execute).not.toHaveBeenCalled();
    execute.mockResolvedValueOnce({ rows: [{ ...emptyRow, cursor_valid: false }] }).mockResolvedValueOnce({ rows: [] });
    expect(await readHostedFictionalInbox(request, "all", uuid(4))).toBeNull();
    expect(await readHostedFictionalInbox(request, "all")).toBeNull();
    expect(readSources).not.toHaveBeenCalled();
  });

  it("preserves genuine empty, not-received state separately from unavailable", async () => {
    execute.mockResolvedValue({ rows: [emptyRow] });
    expect(await readHostedFictionalInbox(request, "all")).toMatchObject({ total: 0, unread: 0, items: [], nextAfterId: null });
    execute.mockRejectedValueOnce(new Error("no fixture relation"));
    expect(await readHostedFictionalInbox(request, "all")).toBeNull();
    expect(readSources).not.toHaveBeenCalled();
  });

  it.each([
    { ...normalRow, unread: "32" },
    { ...normalRow, total: "9007199254740992" },
    { ...normalRow, id: "not-an-id" },
    { ...normalRow, read_at: "2020-01-01T00:00:00Z" },
    { ...normalRow, source_version: 0 },
    { ...normalRow, kind: "manufactured" },
  ])("fails closed on malformed counts and rows", async (row) => {
    execute.mockResolvedValue({ rows: [row] });
    expect(await readHostedFictionalInbox(request, "all")).toBeNull();
    expect(readSources).not.toHaveBeenCalled();
  });

  it("withholds title and source ID after an eligibility problem, foreign result or stale version", async () => {
    execute.mockResolvedValue({ rows: [{ ...normalRow, source_version: 2 }] });
    readSources.mockResolvedValueOnce([{ id: uuid(10), tenantId: uuid(1), version: 1, title: "obsolete" }])
      .mockResolvedValueOnce([{ id: uuid(10), tenantId: uuid(99), version: 2, title: "foreign" }])
      .mockRejectedValueOnce(new Error("audience unavailable"));
    for (let pass = 0; pass < 3; pass++) {
      expect((await readHostedFictionalInbox(request, "all"))?.items).toEqual([{
        id: uuid(4), kind: "event_changed", createdAt: normalRow.created_at, read: false, source: null,
      }]);
    }
  });
});
