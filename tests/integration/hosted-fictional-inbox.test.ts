import { afterAll, describe, expect, it, vi } from "vitest";
import { Client } from "pg";
import { PgDialect } from "drizzle-orm/pg-core";
import type { CampusHomeRequest } from "@/application/content/campus-home";
import type { SQL } from "drizzle-orm";
import { readHostedFictionalInbox, readHostedFictionalInboxBell } from "@/server/notifications/hosted-fictional-inbox";

const { contract, execute } = vi.hoisted(() => ({ contract: vi.fn(), execute: vi.fn() }));
vi.mock("@/server/config/hosted-read-proof-contract", () => ({ readHostedStudentProofContract: contract }));
vi.mock("@/server/db/client", () => ({ db: { execute } }));
vi.mock("@/server/events/create-event-services", () => ({
  createEventServices: () => ({ reads: { getNotificationEventSources: async () => [] } }),
}));

const run = process.env.CAMPUSHUB_INBOX_QA_RUN ?? "";
const port = Number(process.env.CAMPUSHUB_INBOX_QA_PORT ?? 0);
const ownerSecret = process.env.CAMPUSHUB_INBOX_QA_ADMIN ?? "";
const appSecret = process.env.CAMPUSHUB_INBOX_QA_RUNTIME ?? "";
const armed = /^[a-f0-9]{16}$/.test(run) && Number.isInteger(port) && port >= 1024 && port <= 65535 &&
  port !== 5432 && port !== 55435 && /^[a-f0-9]{64}$/.test(ownerSecret) &&
  /^[a-f0-9]{64}$/.test(appSecret) && ownerSecret !== appSecret;
const uuid = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const request = (member: number, tenant: number) => ({
  context: { tenantId: uuid(tenant), membershipId: uuid(10 + member), identitySubjectId: uuid(20 + member) },
  tenantFacts: { tenantId: uuid(tenant) }, tenantDisplayName: "Fictional campus", tenantTimezone: "Africa/Kampala",
}) as CampusHomeRequest;
const dialect = new PgDialect();
let admin: Client | undefined, app: Client | undefined;

describe.runIf(armed)("actual disposable PG17 inbox SQL under a SELECT-only role", () => {
  afterAll(async () => { await app?.end(); await admin?.end(); });
  it("preserves both complete inboxes, denies unauthorized scope and performs no writes", async () => {
    const database = "campushub_hosted_local_" + run + "_auth_test", role = "campushub_hosted_student_" + run;
    const connect = { host: "127.0.0.1", port, database, connectionTimeoutMillis: 2000, statement_timeout: 5000 };
    admin = new Client({ ...connect, user: "postgres", password: ownerSecret });
    app = new Client({ ...connect, user: role, password: appSecret });
    await Promise.all([admin.connect(), app.connect()]);
    const actual = (await admin.query("SELECT current_database() AS db,current_user::text AS login")).rows[0];
    const restricted = (await app.query("SELECT current_database() AS db,current_user::text AS login")).rows[0];
    expect(actual).toEqual({ db: database, login: "postgres" });
    expect(restricted).toEqual({ db: database, login: role });
    contract.mockReturnValue({ mode: "local", learnerReadOnly: true, database, role });
    execute.mockImplementation((query: SQL) => {
      const { params, sql } = dialect.sqlToQuery(query);
      return app!.query({ text: sql, values: params });
    });
    const schema = "campushub_inbox_proof";
    const inbox = schema + ".receipts";
    const grants = (await admin.query(`SELECT
      has_schema_privilege($1,$2,'USAGE') AS usage,
      has_schema_privilege($1,$2,'CREATE') AS create,
      has_table_privilege($1,$3,'SELECT') AS read,
      has_table_privilege($1,$3,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') AS any_write,
      (SELECT relrowsecurity FROM pg_class WHERE oid=$3::regclass) AS rls,
      (SELECT polname FROM pg_policy WHERE polrelid=$3::regclass) AS policy,
      (SELECT count(*)::int FROM pg_auth_members WHERE member=$1::regrole) AS inherited`, [role, schema, inbox])).rows[0];
    expect(grants).toEqual({ usage: true, create: false, read: true, any_write: false, rls: true,
      policy: "fictional_inbox_runtime_select", inherited: 0 });
    await expect(app.query("UPDATE campushub_inbox_proof.receipts SET read_at=now() WHERE FALSE")).rejects.toMatchObject({ code: "42501" });
    let snapshot = "";
    for (const [member, tenant] of [[1,1], [2,2]]) {
      const own = request(member, tenant);
      const ordered = (await admin.query("SELECT id, read_at FROM campushub_inbox_proof.receipts WHERE tenant_id=$1 AND membership_id=$2 ORDER BY created_at DESC,id DESC",
        [uuid(tenant), uuid(10 + member)])).rows;
      snapshot += JSON.stringify(ordered);
      expect(await readHostedFictionalInboxBell(own)).toBe(43);
      for (const [view, lengths] of [["all", [20,20,20,5]], ["unread", [20,20,3]]] as const) {
        const ids: string[] = [];
        let cursor: string | undefined;
        for (const size of lengths) {
          const page = await readHostedFictionalInbox(own, view, cursor);
          expect(page).toMatchObject({ total: 65, unread: 43, items: expect.any(Array) });
          expect(page!.items).toHaveLength(size);
          ids.push(...page!.items.map(({ id }) => id));
          cursor = page!.nextAfterId ?? undefined;
        }
        expect(cursor).toBeUndefined();
        expect(ids).toEqual(ordered.filter((r) => view === "all" || r.read_at === null).map((r) => r.id));
        expect(new Set(ids).size).toBe(ids.length);
      }
    }
    const first = request(1,1);
    for (const other of [uuid(2001), uuid(3001), uuid(9999)]) {
      expect(await readHostedFictionalInbox(first, "all", other)).toBeNull();
    }
    expect(await readHostedFictionalInbox(request(1,2), "all")).toBeNull();
    expect(await readHostedFictionalInbox({ ...first, context: { ...first.context, identitySubjectId: uuid(22) } }, "all")).toBeNull();
    contract.mockReturnValueOnce({ mode: "local", learnerReadOnly: true, database, role: "not_the_runtime" });
    expect(await readHostedFictionalInboxBell(first)).toBeNull();
    await admin.query("UPDATE memberships SET lifecycle='revoked' WHERE id=$1", [uuid(11)]);
    expect(await readHostedFictionalInbox(first, "all")).toBeNull();
    expect(await readHostedFictionalInboxBell(first)).toBeNull();
    expect(await readHostedFictionalInboxBell(request(2,2))).toBe(43);
    {
      let after = "";
      for (const [member, tenant] of [[1,1], [2,2]]) after += JSON.stringify((await admin.query(
        "SELECT id,read_at FROM campushub_inbox_proof.receipts WHERE tenant_id=$1 AND membership_id=$2 ORDER BY created_at DESC,id DESC",
        [uuid(tenant), uuid(10 + member)],
      )).rows);
      expect(after).toBe(snapshot);
    }
  });
});
