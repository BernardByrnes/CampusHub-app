import "server-only";
import { sql } from "drizzle-orm";

type Actor = Readonly<{ id: string; email: string; kind: "student" | "staff" }>;
type Fixture = Readonly<{ origin: string; database: string; role: string; actors: readonly Actor[] }>;

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const email = /^mfa-[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}@example[.]invalid$/;

export function localMfaFixture(env: Readonly<Record<string, string | undefined>> = process.env): Fixture | null {
  if (env.NODE_ENV !== "development" || env.CAMPUSHUB_LOCAL_MFA !== "1" ||
      env.CAMPUSHUB_AUTH_ENGINEERING_MODE !== "true") return null;
  if (!env.CAMPUSHUB_AUTH_URL || !/^http:\/\/127[.]0[.]0[.]1:[1-9][0-9]{3,4}$/.test(env.CAMPUSHUB_AUTH_URL) ||
      !env.DATABASE_URL || !env.CAMPUSHUB_LOCAL_MFA_ACTORS) return null;
  try {
    const origin = new URL(env.CAMPUSHUB_AUTH_URL), target = new URL(env.DATABASE_URL);
    const n = /^\/campushub_mfa_delivery_([a-f0-9]{16})$/.exec(target.pathname)?.[1];
    if (!n || target.protocol !== "postgresql:" || target.hostname !== "127.0.0.1" ||
        Number(target.port) < 1024 || ["5432", "55435"].includes(target.port) ||
        target.port === origin.port || target.username !== "campushub_mfa_auth_" + n ||
        !/^[a-f0-9]{64}$/.test(target.password) || target.search || target.hash) return null;
    const raw: unknown = JSON.parse(env.CAMPUSHUB_LOCAL_MFA_ACTORS);
    if (!Array.isArray(raw) || raw.length !== 2 || raw.some(a =>
      !a || typeof a.id !== "string" || !uuid.test(a.id) || typeof a.email !== "string" || !email.test(a.email) ||
      !["student", "staff"].includes(a.kind) || Object.keys(a).length !== 3) ||
      new Set(raw.map(a => a.id)).size !== 2 || new Set(raw.map(a => a.email)).size !== 2 ||
      new Set(raw.map(a => a.kind)).size !== 2) return null;
    return { origin: origin.origin, database: target.pathname.slice(1), role: target.username, actors: raw as Actor[] };
  } catch {
    return null;
  }
}

type LocalQueue = typeof globalThis & {
  campusHubLocalMfaQueue?: Promise<void>;
  campusHubLocalMfaBlocked?: boolean;
};

export function latchLocalMfaUnavailable() {
  if (localMfaFixture()) (globalThis as LocalQueue).campusHubLocalMfaBlocked = true;
}

async function proveFixtureIdentity(fixture: Fixture): Promise<boolean> {
  const { db } = await import("@/server/db/client");
  const actual = (await db.execute(sql`select current_database() name,current_user role,session_user login`)).rows[0];
  if (actual?.name !== fixture.database || actual.role !== fixture.role || actual.login !== fixture.role) return false;
  const records = (await db.execute(sql`select id,email,email_verified from auth_users`)).rows;
  return records.length === fixture.actors.length && records.every(record => record.email_verified === true &&
    fixture.actors.some(actor => actor.id === record.id && actor.email === record.email));
}

/** Exact single-process fixture only. Neither a capability grant nor a production lock. */
export async function serializeLocalMfa<T>(work: () => Promise<T>): Promise<T> {
  const fixture = localMfaFixture();
  if (!fixture) {
    if (process.env.CAMPUSHUB_LOCAL_MFA === "1") throw Error("Local authentication unavailable");
    return work();
  }
  const root = globalThis as LocalQueue;
  const previous = root.campusHubLocalMfaQueue ?? Promise.resolve();
  let release = () => {};
  const next = new Promise<void>(resolve => { release = resolve; });
  root.campusHubLocalMfaQueue = previous.then(() => next);
  await previous;
  try {
    if (root.campusHubLocalMfaBlocked || !await proveFixtureIdentity(fixture)) throw Error("Local authentication unavailable");
    return await work();
  } finally {
    release();
  }
}
