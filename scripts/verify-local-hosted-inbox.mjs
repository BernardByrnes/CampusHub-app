// Offline disposable PG17 check. It does not read .env, connect to a host,
// run canonical migrations, start a web server, or use a shared database.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { Client } from "pg";
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const worktree = path.resolve(__dirname, "..");
const image = "sha256:b0f9560a2de083e2cc7382e75f808c7381a32852a7ec49117deedb300e552b24";
const run = randomBytes(8).toString("hex");
const name = "campushub-inbox-proof-" + run;
const db = "campushub_hosted_local_" + run + "_auth_test";
const role = "campushub_hosted_student_" + run;
const adminPassword = randomBytes(32).toString("hex");
const runtimePassword = randomBytes(32).toString("hex");
const uuid = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const call = (args, additional = {}) => spawnSync("docker", args, {
  cwd: worktree, encoding: "utf8", timeout: 30000, maxBuffer: 1024 * 1024, ...additional,
});
const inspect = (id, template) => {
  const output = call(["inspect", id, "--format", template]);
  return output.status === 0 ? output.stdout.trim() : null;
};
const isOwn = (id) => /^[a-f0-9]{64}$/.test(id ?? "") &&
  inspect(id, "{{.Name}}") === "/" + name &&
  inspect(id, "{{.Image}}") === image &&
  inspect(id, '{{index .Config.Labels "campushub.qa"}}') === name;
const identity = "SELECT current_database() AS db,current_user::text AS login,current_setting('server_version_num')::int AS version";
let cid, admin;
(async () => {
  try {
    assert.equal(inspect(image, "{{.Id}}"), image, "Expected locally installed PG17 image; never pull");
    assert.equal(inspect(name, "{{.Id}}"), null, "Fresh container identity required");
    const start = call(["run", "--detach", "--rm", "--pull=never", "--name", name, "--label", "campushub.qa=" + name,
      "--publish", "127.0.0.1::5432", "--tmpfs", "/var/lib/postgresql/data:rw,size=268435456",
      "--memory", "512m", "--cpus", "1", "--env", "POSTGRES_PASSWORD", "--env", "POSTGRES_DB=" + db, image,
      "-c", "log_statement=none", "-c", "log_parameter_max_length_on_error=0", "-c", "log_min_error_statement=panic"],
    { env: { ...process.env, POSTGRES_PASSWORD: adminPassword } });
    cid = start.status === 0 ? start.stdout.trim() : inspect(name, "{{.Id}}");
    assert(start.status === 0 && isOwn(cid), "Only the fresh owned PostgreSQL container can be tested");
    const ports = JSON.parse(inspect(cid, "{{json .NetworkSettings.Ports}}"))["5432/tcp"];
    assert(ports.length === 1 && ports[0].HostIp === "127.0.0.1" && !["5432", "55435"].includes(ports[0].HostPort));
    assert(JSON.parse(inspect(cid, "{{json .Mounts}}")).every((m) => m.Type === "tmpfs"), "No bind or durable volume");
    const port = Number(ports[0].HostPort);
    const config = { host: "127.0.0.1", port, database: db, connectionTimeoutMillis: 1000, statement_timeout: 5000 };
    for (let i = 0; i < 40; i++) {
      const candidate = new Client({ ...config, user: "postgres", password: adminPassword });
      try { await candidate.connect(); admin = candidate; break; }
      catch { await candidate.end().catch(() => {}); await wait(500); }
    }
    assert(admin, "Disposable cluster not ready");
    const who = (await admin.query(identity)).rows[0];
    assert(who.db === db && who.login === "postgres" && who.version >= 170000 && who.version < 180000);
    assert.equal((await admin.query("SELECT count(*)::int n FROM pg_tables WHERE schemaname='public'")).rows[0].n, 0);
    // Required subset of the canonical tenant/membership schema for the real inbox SQL.
    // Integrated browser verification separately runs the exact 32 migrations.
    await admin.query(`CREATE TABLE tenants(id uuid PRIMARY KEY, status text NOT NULL);
      CREATE TABLE memberships(id uuid PRIMARY KEY, tenant_id uuid NOT NULL, identity_subject_id text NOT NULL,
        lifecycle text NOT NULL, UNIQUE (tenant_id,id), FOREIGN KEY (tenant_id) REFERENCES tenants (id));
      CREATE ROLE "${role}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS PASSWORD '${runtimePassword}';
      GRANT SELECT ON tenants,memberships TO "${role}";`);
    await admin.query(fs.readFileSync(path.join(__dirname, "local-hosted-inbox-fixture.sql"), "utf8"));
    for (const t of [1, 2]) await admin.query("INSERT INTO tenants VALUES ($1,'active')", [uuid(t)]);
    for (const [member, tenant, count] of [[1,1,65], [2,2,65], [3,1,3]]) {
      await admin.query("INSERT INTO memberships VALUES ($1,$2,$3,'verified')", [uuid(10 + member), uuid(tenant), uuid(20 + member)]);
      for (let n = 1; n <= count; n++) {
        await admin.query(`INSERT INTO campushub_inbox_proof.receipts
          VALUES ($1,$2,$3,$4,'event_changed',1,timestamptz '2026-12-25T18:30:00.000Z' + $5 * interval '1 microsecond',
          CASE WHEN $6::boolean THEN timestamptz '2026-12-26T18:30:00.000Z' ELSE NULL END)`,
        [uuid(1000 * member + n), uuid(tenant), uuid(10 + member), uuid(100 * member + n), n % 4, n % 3 === 1]);
      }
    }
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) =>
      !/^(CAMPUSHUB_|DATABASE_|PG[A-Z_]|POSTGRES_)/i.test(k)));
    Object.assign(env, { CAMPUSHUB_INBOX_QA_RUN: run, CAMPUSHUB_INBOX_QA_PORT: String(port),
      CAMPUSHUB_INBOX_QA_RUNTIME: runtimePassword, CAMPUSHUB_INBOX_QA_ADMIN: adminPassword });
    const result = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "--config",
      "vitest.integration.mts", "tests/integration/hosted-fictional-inbox.test.ts"], {
      cwd: worktree, env, stdio: "inherit", timeout: 60000,
    });
    assert.equal(result.status, 0, "Disposable inbox SQL check failed");
  } catch (error) {
    console.error("PG17_INBOX_PROOF_FAILED", error?.code ?? error?.name ?? "error");
    process.exitCode = 1;
  } finally {
    if (admin) await admin.end().catch(() => { process.exitCode = 1; });
    if (cid) {
      if (isOwn(cid) && call(["stop", "--time", "3", cid]).status === 0 && inspect(cid, "{{.Id}}") === null) {
        console.log("PG17_INBOX_DISPOSABLE_CLEANED");
      } else {
        console.error("PG17_INBOX_CLEANUP_NEEDS_REVIEW");
        process.exitCode = 1;
      }
    }
  }
})();
