import { getAuth, readCurrentMfaSession } from "@/server/auth/auth";
import { db } from "@/server/db/client";
import { sql } from "drizzle-orm";
import { spawn } from "node:child_process";
import { latchLocalMfaUnavailable, localMfaFixture, serializeLocalMfa } from "@/server/auth/local-mfa-fixture";

export const runtime = "nodejs";
type Pending = { sessionId: string; expiresAt: number; attempts: number; codes: string[] };
type Budget = { count: number; expiresAt: number };
let pending: Map<string, Pending> | undefined;
let enrollmentBudget: Map<string, Budget> | undefined;
let reauthBudget: Map<string, Budget> | undefined;
const cache = { "Cache-Control": "private, no-store, max-age=0", "Referrer-Policy": "no-referrer" };
function json(body: object, status = 200, cookies: string[] = []) {
  const headers = new Headers(cache);
  for (const cookie of cookies) headers.append("Set-Cookie", cookie);
  return Response.json(body, { status, headers });
}
function fail(status = 400) { return json({ message: "Authentication request could not be completed." }, status); }
type Actor = { id: string; kind: "student" | "staff"; email: string };
async function scope(request: Request): Promise<readonly Actor[] | null> {
  const fixture = localMfaFixture();
  if (!fixture) return null;
  const origin = new URL(fixture.origin), internal = new URL(request.url);
  if (request.headers.get("host") !== origin.host || internal.protocol !== origin.protocol ||
      internal.port !== origin.port || !["localhost", "127.0.0.1"].includes(internal.hostname)) return null;
  const actual = (await db.execute(sql`select current_database() name,current_user role,session_user login`)).rows[0];
  if (actual?.name !== fixture.database || actual.role !== fixture.role || actual.login !== fixture.role) return null;
  const users = (await db.execute(sql`select id,email,email_verified from auth_users`)).rows;
  if (users.length !== fixture.actors.length || users.some(u => u.email_verified !== true ||
      !fixture.actors.some(a => a.id === u.id && a.email === u.email))) return null;
  return fixture.actors;
}
async function own(request: Request, actors: readonly Actor[]) {
  const auth = getAuth();
  if (!auth) return null;
  const current = await auth.api.getSession({ headers: request.headers, query: { disableCookieCache: true } });
  if (!current) return null;
  const actor = actors.find(a => a.id === current.user.id && a.email === current.user.email && current.user.emailVerified);
  return actor ? { ...actor, sessionId: current.session.id } : null;
}
function guardedRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const declared = request.headers.get("content-length");
  if (declared !== null && (!/^[0-9]{1,3}$/.test(declared) || Number(declared) > 512)) return null;
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(512);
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
    const raw: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)));
    return guardedRecord(raw) && Object.keys(raw).length === 2 ? raw : null;
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

function budget(map: Map<string, Budget>, subject: string, limit: number, windowMs: number) {
  const now = Date.now(), prior = map.get(subject);
  if (!prior || prior.expiresAt <= now) {
    map.set(subject, { count: 1, expiresAt: now + windowMs });
    return true;
  }
  return ++prior.count <= limit;
}

// Called only with a provider-authenticated exact fictional account, and with
// all admitted local Auth operations serialized. Lock in the existing A3 order.
async function retireOwnSessions(subject: string, recoveryToken?: string) {
  return db.transaction(async tx => {
    const accounts = await tx.execute(sql`select id,two_factor_enabled from auth_users where id=${subject} for update`);
    const factors = await tx.execute(sql`select id,verified from auth_two_factors where user_id=${subject} for update`);
    if (accounts.rows.length !== 1 || accounts.rows[0].two_factor_enabled !== true ||
        factors.rows.length !== 1 || factors.rows[0].verified !== true) return false;
    const sessions = await tx.execute(sql`select id,mfa_verified_at from auth_sessions where user_id=${subject} order by id for update`);
    const captured = recoveryToken !== undefined ? (await tx.execute(sql`select id,mfa_verified_at from auth_sessions where user_id=${subject} and token=${recoveryToken}`)).rows : [];
    const valid = recoveryToken === undefined ? sessions.rows.every(row => row.mfa_verified_at === null) :
      captured.length === 1 && captured[0].mfa_verified_at === null;
    const challenges = await tx.execute(sql`select identifier from auth_verifications where value=${subject} and identifier like '2fa-%' order by identifier for update`);
    for (const { identifier } of challenges.rows) {
      if (typeof identifier !== "string" || !identifier.startsWith("2fa-")) throw Error("Local authority unavailable");
      await tx.execute(sql`delete from auth_verifications where identifier=${identifier} or identifier=${"2fa-attempts-" + identifier}`);
    }
    await tx.execute(sql`delete from auth_sessions where user_id=${subject}`);
    const remaining = await tx.execute(sql`select count(*)::int n from auth_sessions where user_id=${subject}`);
    const remainingChallenges = await tx.execute(sql`select count(*)::int n from auth_verifications where value=${subject} and identifier like '2fa-%'`);
    for (const { identifier } of challenges.rows) {
      const left = await tx.execute(sql`select count(*)::int n from auth_verifications where identifier=${identifier} or identifier=${"2fa-attempts-" + identifier}`);
      if (left.rows[0]?.n !== 0) return false;
    }
    return valid && remaining.rows[0]?.n === 0 && remainingChallenges.rows[0]?.n === 0;
  });
}
async function provider(request: Request, path: string, body: object) {
  const auth = getAuth();
  if (!auth) throw Error("Unavailable");
  const headers = new Headers({ Origin: process.env.CAMPUSHUB_AUTH_URL!, "Content-Type": "application/json", Accept: "application/json" });
  const cookie = request.headers.get("cookie");
  if (cookie) headers.set("cookie", cookie);
  const forwarded = new Request(new URL("/api/auth/two-factor/" + path, process.env.CAMPUSHUB_AUTH_URL!), { method: "POST", headers, body: JSON.stringify(body) });
  return auth.handler(forwarded);
}
function qrCode(uri: string): Promise<string> {
  // Trial-only verified installed local QR encoder. Never send secret in argv, log, or external service.
  const code = "import sys,cv2\ntext=sys.stdin.read()\nimg=cv2.QRCodeEncoder_create().encode(text)\nimg=cv2.copyMakeBorder(img,4,4,4,4,cv2.BORDER_CONSTANT,value=255)\nimg=cv2.resize(img,None,fx=6,fy=6,interpolation=cv2.INTER_NEAREST)\nassert cv2.QRCodeDetector().detectAndDecode(img)[0]==text\nok,png=cv2.imencode('.png',img)\nassert ok\nsys.stdout.buffer.write(png.tobytes())";
  return new Promise((resolve, reject) => {
    const proc = spawn("python", ["-B","-c",code], { stdio: ["pipe","pipe","ignore"], windowsHide: true });
    const chunks: Buffer[] = []; let size = 0;
    const timer = setTimeout(() => { proc.kill(); reject(Error("QR unavailable")); }, 8000);
    proc.once("error", () => { clearTimeout(timer); reject(Error("QR unavailable")); });
    proc.stdout.on("data", (buf: Buffer) => { size += buf.length; if (size > 150000) proc.kill(); else chunks.push(buf); });
    proc.once("close", exit => { clearTimeout(timer); if (exit !== 0 || size === 0 || size > 150000) reject(Error("QR unavailable")); else resolve("data:image/png;base64," + Buffer.concat(chunks).toString("base64")); });
    proc.stdin.on("error", () => reject(Error("QR unavailable")));
    proc.stdin.end(uri);
  });
}
export async function GET(request: Request) {
  try {
    return await serializeLocalMfa(async () => {
    const actors = await scope(request); if (!actors) return fail(404);
    const actor = await own(request, actors); if (!actor) return fail(401);
    const result = await db.execute(sql`select u.two_factor_enabled enabled,coalesce(t.verified,false) verified from auth_users u left join auth_two_factors t on u.id=t.user_id where u.id=${actor.id}`);
    const row = result.rows[0];
    if (!row) return fail(401);
    const proof = await readCurrentMfaSession(request.headers);
    return json({ kind: actor.kind, enabled: row.enabled === true && row.verified === true, mfaLogin: proof?.identitySubjectId === actor.id && proof.sessionId === actor.sessionId });
    });
  } catch { return fail(503); }
}
async function dispatch(request: Request): Promise<Response> {
  const actors = await scope(request); if (!actors) return fail(404);
  if (request.headers.get("origin") !== process.env.CAMPUSHUB_AUTH_URL ||
      request.headers.get("content-type")?.split(";")[0]?.trim() !== "application/json") return fail(403);
  const obj = await readBody(request);
  if (!obj) return fail();
  const actor = await own(request, actors);
  const now = Date.now();
  const setup = pending ??= new Map();
  const enrolls = enrollmentBudget ??= new Map();
  const reauths = reauthBudget ??= new Map();
  // Only the two known fixture accounts; expired secret bundles are never returned.
  for (const [id, item] of setup) if (item.expiresAt <= now) setup.delete(id);

  if (obj.action === "enroll" && typeof obj.password === "string" && obj.password.length >= 12 && obj.password.length <= 256) {
    if (!actor) return fail(401);
    const previous = setup.get(actor.id);
    if (previous && previous.sessionId !== actor.sessionId) return fail(409);
    if (!budget(enrolls, actor.id, 3, 600_000)) return fail(429);
    const enrolled = await db.execute(sql`select u.two_factor_enabled enabled,coalesce(t.verified,false) verified from auth_users u left join auth_two_factors t on t.user_id=u.id where u.id=${actor.id}`);
    if (enrolled.rows.length !== 1 || enrolled.rows[0].enabled || enrolled.rows[0].verified) return fail(403);
    // Replacing a pending unverified factor might commit even if the response is lost.
    // Never return the previous secret bundle for a replacement.
    setup.delete(actor.id);
    const response = await provider(request, "enable", { password: obj.password, method: "totp" });
    if (!response.ok) return fail(response.status);
    const body: unknown = await response.json();
    if (!guardedRecord(body) || body.method !== "totp" || typeof body.totpURI !== "string" ||
        !Array.isArray(body.backupCodes) || body.backupCodes.length !== 10 ||
        !body.backupCodes.every(code => typeof code === "string" && /^[a-zA-Z0-9]{5}-[a-zA-Z0-9]{5}$/.test(code))) return fail(503);
    const uri = new URL(body.totpURI), key = uri.searchParams.get("secret");
    if (uri.protocol !== "otpauth:" || uri.hostname !== "totp" || !key || !/^[A-Z2-7]+={0,6}$/.test(key)) return fail(503);
    const qr = await qrCode(body.totpURI);
    const current = await own(request, actors);
    if (current?.id !== actor.id || current.sessionId !== actor.sessionId) return fail(403);
    setup.set(actor.id, { sessionId: actor.sessionId, expiresAt: Date.now() + 600_000, attempts: 0, codes: body.backupCodes });
    return json({ key, qr });
  }

  if (obj.action === "confirm" && typeof obj.code === "string" && /^[0-9]{6}$/.test(obj.code)) {
    if (!actor) return fail(401);
    const enrollment = setup.get(actor.id);
    if (!enrollment || enrollment.sessionId !== actor.sessionId || enrollment.expiresAt <= Date.now()) return fail(403);
    if (enrollment.attempts++ >= 5) return fail(429);
    try {
      const response = await provider(request, "verify-totp", { code: obj.code });
      if (!response.ok) {
        if (response.status >= 500) latchLocalMfaUnavailable();
        return fail(response.status);
      }
      setup.delete(actor.id);
      if (!await retireOwnSessions(actor.id)) {
        latchLocalMfaUnavailable();
        return fail(503);
      }
      return json({ confirmed: true, codes: enrollment.codes });
    } catch {
      latchLocalMfaUnavailable();
      return fail(503);
    }
  }

  if (obj.action === "reauth" && typeof obj.code === "string" && /^[0-9]{6}$/.test(obj.code)) {
    if (!actor) return fail(401);
    const proof = await readCurrentMfaSession(request.headers);
    if (proof?.identitySubjectId !== actor.id || proof.sessionId !== actor.sessionId) return fail(403);
    if (!budget(reauths, actor.id, 5, 60_000)) return fail(429);
    const response = await provider(request, "verify-totp", { code: obj.code });
    if (!response.ok) return fail(response.status);
    const after = await readCurrentMfaSession(request.headers);
    if (after?.identitySubjectId !== actor.id || after.sessionId !== actor.sessionId) return fail(403);
    // Evidence of own check only; no token/session/permission or privileged write.
    return json({ checked: true });
  }

  if (obj.action === "recover" && typeof obj.code === "string" && /^[a-zA-Z0-9]{5}-[a-zA-Z0-9]{5}$/.test(obj.code)) {
    if (actor) return fail(403);
    try {
      const response = await provider(request, "verify-backup-code", { code: obj.code });
      if (!response.ok) {
        if (response.status >= 500) latchLocalMfaUnavailable();
        return fail(response.status);
      }
      const body: unknown = await response.json();
      if (!guardedRecord(body) || !guardedRecord(body.user) || typeof body.token !== "string") throw Error("Recovery unavailable");
      const id = body.user.id;
      if (typeof id !== "string" || !actors.some(a => a.id === id)) throw Error("Recovery unavailable");
      setup.delete(id);
      if (!await retireOwnSessions(id, body.token)) throw Error("Recovery unavailable");
      return json({ recovered: true });
    } catch {
      latchLocalMfaUnavailable();
      return fail(503);
    }
  }
  return fail();
}

export async function POST(request: Request) {
  try {
    return await serializeLocalMfa(() => dispatch(request));
  } catch {
    return fail(503);
  }
}
