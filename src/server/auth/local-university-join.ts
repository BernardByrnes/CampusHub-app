import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { Pool } from "pg";
import { getAuth } from "@/server/auth/auth";

const fixtureEmail = /^join-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}@example[.]invalid$/;
const fixtureSubject = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const sessionShape = /^[A-Za-z0-9_-]{16,128}$/;

type LocalFixture = Readonly<{ origin: string; database: string; writer: string }>;
type Actor = Readonly<{ subject: string; session: string }>;
export type JoinInput = Readonly<{ action: "preview"; code: string } | { action: "confirm"; proof: string }>;

export function localUniversityJoinFixture(
  env: Readonly<Record<string, string | undefined>> = process.env,
): LocalFixture | null {
  if (env.NODE_ENV !== "development" || env.CAMPUSHUB_LOCAL_L1_JOIN !== "1" ||
      env.CAMPUSHUB_AUTH_ENGINEERING_MODE !== "true") return null;

  const origin = env.CAMPUSHUB_AUTH_URL;
  const auth = env.DATABASE_URL;
  const writer = env.CAMPUSHUB_LOCAL_L1_JOIN_DATABASE_URL;
  if (!origin || !auth || !writer || !/^http:\/\/127[.]0[.]0[.]1:[1-9][0-9]{3,4}$/.test(origin)) return null;
  try {
    const app = new URL(origin);
    const a = new URL(auth);
    const w = new URL(writer);
    const eligibleDatabaseUrl = (u: URL) =>
      u.protocol === "postgresql:" && u.hostname === "127.0.0.1" &&
      Number(u.port) >= 1024 && !["5432", "55435"].includes(u.port) &&
      !u.search && !u.hash && /^[a-f0-9]{64}$/.test(u.password);
    const id = /^\/campushub_join_delivery_([a-f0-9]{16})$/.exec(a.pathname)?.[1];
    if (!id || !eligibleDatabaseUrl(a) || !eligibleDatabaseUrl(w) ||
        Number(app.port) < 1024 || app.port === w.port ||
        a.port !== w.port || w.pathname !== a.pathname ||
        a.username !== "campushub_join_auth_" + id ||
        w.username !== "campushub_join_delivery" || a.password === w.password) return null;
    return { origin, database: a.pathname.slice(1), writer: w.toString() };
  } catch {
    return null;
  }
}

export async function currentLocalUniversityJoinActor(requestHeaders: Headers): Promise<Actor | null> {
  const auth = getAuth();
  if (!auth) return null;
  const live = await auth.api.getSession({ headers: requestHeaders, query: { disableCookieCache: true } });
  if (!live?.user.emailVerified || !fixtureEmail.test(live.user.email) ||
      !fixtureSubject.test(live.user.id) || live.session.userId !== live.user.id ||
      !sessionShape.test(live.session.id)) return null;
  return { subject: live.user.id, session: live.session.id };
}

const MAX_BODY_BYTES = 384;

export async function readLocalUniversityJoinInput(request: Request): Promise<JoinInput | null> {
  const length = request.headers.get("content-length");
  if (length !== null && (!/^[0-9]{1,3}$/.test(length) || Number(length) > MAX_BODY_BYTES)) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(MAX_BODY_BYTES);
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.byteLength > bytes.length) {
        void reader.cancel().catch(() => {});
        return null;
      }
      bytes.set(value, size);
      size += value.byteLength;
    }
    const body: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)));
    if (typeof body !== "object" || body === null || Array.isArray(body) || Object.keys(body).length !== 2) return null;
    const fields = body as Record<string, unknown>;
    if (fields.action === "preview" && typeof fields.code === "string" && fields.code.length <= 40) {
      const code = fields.code.trim().toUpperCase();
      if (/^CAMPUS-[A-F0-9]{24}$/.test(code)) return { action: "preview", code };
    }
    if (fields.action === "confirm" && typeof fields.proof === "string" && /^[a-f0-9]{48}$/.test(fields.proof)) {
      return { action: "confirm", proof: fields.proof };
    }
    return null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

let attempts: Map<string, { expiry: number; count: number }> | undefined;

// Bounded single-process fixture limiter. No claim of production/distributed rate limiting.
export function allowLocalUniversityJoinAttempt(actor: Actor): boolean {
  attempts ??= new Map();
  const now = Date.now();
  for (const [key, attempt] of attempts) if (attempt.expiry <= now) attempts.delete(key);
  const attempt = attempts.get(actor.subject);
  if (attempt) return ++attempt.count <= 16;
  if (attempts.size >= 16) return false;
  attempts.set(actor.subject, { expiry: now + 60_000, count: 1 });
  return true;
}

let writerPool: { fixture: LocalFixture; pool: Pool } | undefined;
const digest = (secret: string) => createHash("sha256").update(secret, "utf8").digest("hex");

export async function executeLocalUniversityJoin(fixture: LocalFixture, actor: Actor, input: JoinInput) {
  if (!writerPool) {
    writerPool = { fixture, pool: new Pool({
      connectionString: fixture.writer,
      max: 2,
      connectionTimeoutMillis: 1500,
      statement_timeout: 5000,
      lock_timeout: 3500,
      idleTimeoutMillis: 2000,
    }) };
    // A dead idle fixture should not emit SQL details or bring down other routes.
    writerPool.pool.on("error", () => {});
  }
  if (writerPool.fixture.writer !== fixture.writer || writerPool.fixture.database !== fixture.database) return null;
  const client = await writerPool.pool.connect();
  try {
    const identity = (await client.query<{ db: string; role: string; login: string }>(
      "SELECT current_database() AS db, current_user AS role, session_user AS login",
    )).rows[0];
    if (identity?.db !== fixture.database ||
        identity.role !== "campushub_join_delivery" || identity.login !== identity.role) return null;
    const proof = input.action === "preview" ? randomBytes(24).toString("hex") : null;
    const value: unknown = (await client.query<{ result: unknown }>(
      "SELECT campushub_local_join.apply_invite($1, $2, $3, $4, $5) AS result",
      [input.action, actor.subject, actor.session, digest(input.action === "preview" ? input.code : input.proof),
        proof === null ? null : digest(proof)],
    )).rows[0]?.result;
    if (typeof value !== "object" || value === null || Array.isArray(value) || Object.keys(value).length !== 1) return null;
    const result = value as Record<string, unknown>;
    if (input.action === "confirm" && result.joined === true) return { joined: true };
    if (proof !== null && typeof result.name === "string" && result.name.trim() && result.name.length <= 160) {
      return { name: result.name, proof };
    }
    return null;
  } finally {
    client.release();
  }
}
