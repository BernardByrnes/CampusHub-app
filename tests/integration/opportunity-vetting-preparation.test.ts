import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { describe, expect, it } from "vitest";
import * as schema from "@/server/db/schema";
import {
  createOpportunityDraftInTransaction,
  prepareOpportunityVettingAppendInTransaction as prepare,
} from "@/server/repositories/opportunity-repository";

const connectionString = process.env.CAMPUSHUB_AUTH_TEST_DATABASE_URL;
const disposableName = process.env.CAMPUSHUB_OPPORTUNITY_DISPOSABLE_DB;
if (disposableName !== undefined && !/^campushub_assessment_[a-f0-9]{16}_auth_test$/.test(disposableName)) throw new Error("Invalid explicit disposable database name");
const expectedDatabase = disposableName ?? "campushub_auth_test";
const target = connectionString && new URL(connectionString);
if (process.env.CAMPUSHUB_DB_INTEGRATION !== "1" || !target ||
    process.env.DATABASE_URL !== connectionString ||
    target.hostname !== "127.0.0.1" || target.port !== "55435" ||
    target.pathname !== "/" + expectedDatabase) throw new Error("Dedicated test database required");

async function openFixture() {
  const pool = new Pool({ connectionString, max: 4 });
  const db = drizzle({ client: pool, schema });
  const tenantId = randomUUID(), actor = randomUUID();
  try {
    expect((await pool.query("select current_database() as name")).rows[0]?.name).toBe(expectedDatabase);
    const opportunityId = await db.transaction(async tx => {
      await tx.insert(schema.tenants).values({ id: tenantId, slug: "opp-prep-" + tenantId, displayName: "Synthetic checklist", timezone: "Africa/Kampala", status: "active" });
      await tx.insert(schema.memberships).values({ id: actor, tenantId, identitySubjectId: "opp-prep-" + actor, lifecycle: "verified", assuranceLevel: "L2" });
      const row = await createOpportunityDraftInTransaction(tx, tenantId, {
        type: "internship", title: "Synthetic draft", description: "Description", providerName: "Synthetic provider",
        eligibility: "Students", deadline: new Date(Date.now() + 86400000), applicationMethod: "Online",
        applicationUrl: "https://example.org/apply", visibility: "MEMBERS", audienceMode: "entire_tenant", audienceGroups: [],
      });
      if (!row) throw new Error("Synthetic draft setup failed");
      return row.id;
    });
    const scope = { tenantId, opportunityId, actorMembershipId: actor, expectedVersion: 1 };
    const facts = { tenantId, opportunityId, checkedVersion: 1, checkedUrl: "https://example.org/apply",
      providerIdentity: "weak", paymentRequirement: "required", contactDetails: "unknown", awardingBody: "unknown",
      domainMismatch: true, redirect: false, prohibitedDomain: null, prohibitedCategory: false, prohibitedBehaviour: null };
    const ownedHistory = and(eq(schema.opportunityVettingRecords.tenantId, tenantId), eq(schema.opportunityVettingRecords.opportunityId, opportunityId));
    const history = () => db.select().from(schema.opportunityVettingRecords).where(ownedHistory);
    const close = async () => {
      try {
        await db.transaction(async tx => {
          await tx.delete(schema.opportunityVettingRecords).where(ownedHistory);
          await tx.delete(schema.opportunities).where(and(eq(schema.opportunities.tenantId, tenantId), eq(schema.opportunities.id, opportunityId)));
          await tx.delete(schema.memberships).where(and(eq(schema.memberships.tenantId, tenantId), eq(schema.memberships.id, actor)));
          await tx.delete(schema.tenants).where(eq(schema.tenants.id, tenantId));
        });
        expect(await db.select({ id: schema.tenants.id }).from(schema.tenants).where(eq(schema.tenants.id, tenantId))).toHaveLength(0);
      } finally { await pool.end(); }
    };
    return { pool, db, scope, facts, actor, history, ownedHistory, close };
  } catch (error) { await pool.end(); throw error; }
}

describe("historical Opportunity checklist preparation (not completion or publish authority)", () => {
  it("takes both locks without inserting, writes only for the bound actor once, and rolls back a later failure", async () => {
    expect(typeof prepare).toBe("function");
    const f = await openFixture();
    const lateFailure = new Error("Synthetic later operation failed; roll back the whole transaction");
    try {
      await expect(f.db.transaction(async tx => {
        expect(await prepare(tx, { ...f.scope, expectedVersion: 2 }, f.facts)).toBeNull();
        expect(await prepare(tx, f.scope, { ...f.facts, checkedUrl: "https://example.org/different" })).toBeNull();
        expect(await prepare(tx, { ...f.scope, actorMembershipId: randomUUID() }, f.facts)).toBeNull();
        const wrongActor = await prepare(tx, f.scope, f.facts);
        expect(wrongActor).not.toBeNull();
        await expect(wrongActor!(tx, randomUUID())).rejects.toThrow();
        const input = { ...f.facts };
        const write = await prepare(tx, f.scope, input);
        expect(write).not.toBeNull();
        expect(await tx.select().from(schema.opportunityVettingRecords).where(f.ownedHistory)).toHaveLength(0);
        // A distinct PostgreSQL session proves the resource and membership locks already exist.
        await expect(f.pool.query("select id from opportunities where tenant_id=$1 and id=$2 for update nowait", [f.scope.tenantId, f.scope.opportunityId])).rejects.toMatchObject({ code: "55P03" });
        await expect(f.pool.query("select id from memberships where tenant_id=$1 and id=$2 for update nowait", [f.scope.tenantId, f.actor])).rejects.toMatchObject({ code: "55P03" });
        input.paymentRequirement = "none"; // A caller cannot replace the validated snapshot after preparation.
        const before = (await tx.execute(sql`select clock_timestamp()::text as stamp`)).rows[0].stamp;
        const saved = await write!(tx, f.actor);
        expect(saved).toMatchObject({ ...f.facts, actorMembershipId: f.actor });
        const bounds = await tx.execute(sql`select checked_at >= ${before}::timestamptz and checked_at <= clock_timestamp() as exact_db_time from opportunity_vetting_records where id = ${saved.id}`);
        expect(bounds.rows).toEqual([{ exact_db_time: true }]);
        await expect(write!(tx, f.actor)).rejects.toThrow();
        expect(await tx.select().from(schema.opportunityVettingRecords).where(f.ownedHistory)).toHaveLength(1);
        throw lateFailure;
      })).rejects.toBe(lateFailure);
      expect(await f.history()).toHaveLength(0);
    } finally { await f.close(); }
  });

  it("rejects a changed draft in its own transaction and cannot reuse a prepared write in autocommit or a later transaction", async () => {
    expect(typeof prepare).toBe("function");
    const f = await openFixture();
    const pinned = await f.pool.connect();
    const pinnedDb = drizzle({ client: pinned, schema });
    try {
      const escaped: { autocommit?: () => Promise<unknown>; next?: () => Promise<unknown> } = {};
      await pinnedDb.transaction(async tx => {
        const first = await prepare(tx, f.scope, f.facts), second = await prepare(tx, f.scope, f.facts);
        if (!first || !second) throw new Error("Missing synthetic preparation");
        escaped.autocommit = () => first(tx, f.actor);
        escaped.next = () => second(tx, f.actor);
      });
      await expect(escaped.autocommit!()).rejects.toThrow();
      await pinnedDb.transaction(async () => { await expect(escaped.next!()).rejects.toThrow(); });
      await pinnedDb.transaction(async tx => {
        const write = await prepare(tx, f.scope, f.facts);
        if (!write) throw new Error("Missing synthetic preparation");
        await tx.update(schema.opportunities).set({ version: 2, applicationUrl: "https://example.org/new" })
          .where(and(eq(schema.opportunities.id, f.scope.opportunityId), eq(schema.opportunities.tenantId, f.scope.tenantId)));
        await expect(write(tx, f.actor)).rejects.toThrow();
      });
      expect(await f.history()).toHaveLength(0);
    } finally { pinned.release(); await f.close(); }
  });

  it("drops a preparation when its savepoint and row locks have rolled back", async () => {
    const f = await openFixture();
    try {
      await f.db.transaction(async tx => {
        await tx.execute(sql`savepoint checklist_resource_locks`);
        const write = await prepare(tx, f.scope, f.facts);
        if (!write) throw new Error("Missing synthetic preparation");
        await tx.execute(sql`rollback to savepoint checklist_resource_locks`);
        // Another session can now lock the same draft: the preparation is no longer valid,
        // even though the outer Drizzle object, connection and top-level transaction still match.
        const other = await f.pool.query("select id from opportunities where tenant_id=$1 and id=$2 for update nowait", [f.scope.tenantId, f.scope.opportunityId]);
        expect(other.rowCount).toBe(1);
        await expect(write(tx, f.actor)).rejects.toThrow();
      });
      expect(await f.history()).toHaveLength(0);
    } finally { await f.close(); }
  });

  it("rechecks draft version and URL after waiting on a concurrent winning edit", async () => {
    expect(typeof prepare).toBe("function");
    const f = await openFixture();
    const editor = await f.pool.connect(), checker = await f.pool.connect();
    const checkerDb = drizzle({ client: checker, schema });
    let checking: Promise<unknown> | undefined;
    try {
      const checkerPid = (await checker.query("select pg_backend_pid() as pid")).rows[0].pid;
      const editorPid = (await editor.query("select pg_backend_pid() as pid")).rows[0].pid;
      await editor.query("begin");
      const changed = await editor.query("update opportunities set version=version+1, application_url=$3 where tenant_id=$1 and id=$2 returning version", [f.scope.tenantId, f.scope.opportunityId, "https://example.org/new"]);
      expect(changed.rows).toEqual([{ version:2 }]);
      checking = checkerDb.transaction(async tx => {
        await tx.execute(sql`set local lock_timeout = '8s'`);
        return (await prepare(tx, f.scope, f.facts)) === null;
      }).catch(error => error);
      let actuallyBlocked = false;
      const until = Date.now() + 4000;
      while (!actuallyBlocked && Date.now() < until) {
        actuallyBlocked = (await f.pool.query("select $1::int = any(pg_blocking_pids($2::int)) as blocked", [editorPid, checkerPid])).rows[0].blocked === true;
        if (!actuallyBlocked) await delay(20);
      }
      expect(actuallyBlocked).toBe(true);
      await editor.query("commit");
      expect(await checking).toBe(true);
      expect(await f.history()).toHaveLength(0);
    } finally {
      await editor.query("rollback");
      if (checking) await checking;
      checker.release(); editor.release(); await f.close();
    }
  }, 15000);
});
