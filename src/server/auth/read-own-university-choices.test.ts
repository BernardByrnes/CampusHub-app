import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { asc, eq } from "drizzle-orm";
import { memberships, tenants } from "@/server/db/schema";

const h = vi.hoisted(() => ({
  getAuth: vi.fn(),
  getSession: vi.fn(),
  headers: vi.fn(),
  select: vi.fn(),
  from: vi.fn(),
  innerJoin: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
}));
vi.mock("next/headers", () => ({ headers: h.headers }));
vi.mock("@/server/auth/auth", () => ({ getAuth: h.getAuth }));
vi.mock("@/server/db/client", () => ({ db: { select: h.select } }));

import { readOwnUniversityChoices } from "./read-own-university-choices";

const ownA = { slug: "campus-a", displayName: "Campus A" };
const ownB = { slug: "campus-b", displayName: "Campus B" };
const rawHeaders = new Headers({ cookie: "campushub-selected-tenant=not-owned", "x-subject-id": "foreign" });
const dialect = new PgDialect();

beforeEach(() => {
  vi.resetAllMocks();
  h.getAuth.mockReturnValue({ api: { getSession: h.getSession } });
  h.getSession.mockResolvedValue({ user: { id: "signed-user-x" }, session: { id: "signed-session" } });
  h.headers.mockResolvedValue(rawHeaders);
  h.select.mockReturnValue({ from: h.from });
  h.from.mockReturnValue({ innerJoin: h.innerJoin });
  h.innerJoin.mockReturnValue({ where: h.where });
  h.where.mockReturnValue({ orderBy: h.orderBy });
  h.orderBy.mockReturnValue({ limit: h.limit });
  h.limit.mockResolvedValue([ownA, ownB]);
});

describe("signed own-account university choices", () => {
  it("queries only signed subject, verified memberships, active tenants with exact two-column projection and bounded deterministic order", async () => {
    await expect(readOwnUniversityChoices()).resolves.toEqual({
      status: "READY", choices: [ownA, ownB], incomplete: false,
    });
    expect(h.getSession).toHaveBeenCalledExactlyOnceWith({
      headers: rawHeaders, query: { disableCookieCache: true },
    });
    expect(h.select).toHaveBeenCalledExactlyOnceWith({ slug: tenants.slug, displayName: tenants.displayName });
    expect(h.from).toHaveBeenCalledExactlyOnceWith(memberships);
    expect(h.innerJoin.mock.calls[0]?.[0]).toBe(tenants);
    expect(dialect.sqlToQuery(h.innerJoin.mock.calls[0]?.[1])).toEqual(dialect.sqlToQuery(eq(memberships.tenantId, tenants.id)));
    const where = dialect.sqlToQuery(h.where.mock.calls[0]?.[0]);
    expect(where.params).toEqual(["signed-user-x", "verified", "active"]);
    expect(where.sql).toContain('"memberships"."identity_subject_id"');
    expect(where.sql).toContain('"memberships"."lifecycle"');
    expect(where.sql).toContain('"tenants"."status"');
    expect(dialect.sqlToQuery(h.orderBy.mock.calls[0]?.[0])).toEqual(dialect.sqlToQuery(asc(tenants.slug)));
    expect(h.limit).toHaveBeenCalledExactlyOnceWith(21);
    // Deliberate malicious extra JS arguments cannot feed SQL subject or tenant.
    await (readOwnUniversityChoices as (...args: unknown[]) => Promise<unknown>)({ identitySubjectId: "foreign", tenantSlug: "foreign" });
    expect(dialect.sqlToQuery(h.where.mock.lastCall?.[0]).params).toEqual(["signed-user-x", "verified", "active"]);
  });

  it.each([null, {}, { user: null }, { user: { id: "" } }, { user: { id: "  " } }, { user: { id: " signed-user-x " } }, { user: { id: 42 } }])(
    "denies missing, revoked or malformed current session without DB read: %j", async (session) => {
      h.getSession.mockResolvedValue(session);
      await expect(readOwnUniversityChoices()).resolves.toEqual({ status: "AUTH_REQUIRED" });
      expect(h.select).not.toHaveBeenCalled();
    },
  );

  it("does not query if auth disabled or provider fails", async () => {
    h.getAuth.mockReturnValueOnce(null);
    await expect(readOwnUniversityChoices()).resolves.toEqual({ status: "AUTH_REQUIRED" });
    h.getSession.mockRejectedValueOnce(new Error("private provider error"));
    await expect(readOwnUniversityChoices()).resolves.toEqual({ status: "UNAVAILABLE" });
    expect(h.select).not.toHaveBeenCalled();
  });

  it("rebinds each request; no stale choice cache when account changes", async () => {
    await readOwnUniversityChoices();
    h.getSession.mockResolvedValueOnce({ user: { id: "signed-user-y" } });
    h.limit.mockResolvedValueOnce([ownA]);
    await expect(readOwnUniversityChoices()).resolves.toEqual({ status: "READY", choices: [ownA], incomplete: false });
    expect(dialect.sqlToQuery(h.where.mock.lastCall?.[0]).params).toEqual(["signed-user-y", "verified", "active"]);
  });

  it("neutral empty, bounded incomplete and database failure states", async () => {
    h.limit.mockResolvedValueOnce([]);
    await expect(readOwnUniversityChoices()).resolves.toEqual({ status: "READY", choices: [], incomplete: false });
    const many = Array.from({ length: 21 }, (_, i) => ({ slug: "campus-" + String(i).padStart(2, "0"), displayName: "Campus " + i }));
    h.limit.mockResolvedValueOnce(many);
    await expect(readOwnUniversityChoices()).resolves.toEqual({ status: "READY", choices: many.slice(0, 20), incomplete: true });
    h.limit.mockRejectedValueOnce(new Error("private SQL error"));
    await expect(readOwnUniversityChoices()).resolves.toEqual({ status: "UNAVAILABLE" });
  });

  it.each([
    { rows: [ownA, { ...ownA, displayName: "Other" }] },
    { rows: [{ ...ownA, slug: "Foreign Slug" }] },
    { rows: [{ ...ownA, displayName: "" }] },
    { rows: [{ ...ownA, membershipId: "private" }] },
    { rows: [null] },
    { rows: Array.from({ length: 22 }, (_, i) => ({ slug: "campus-" + i, displayName: "Campus " + i })) },
  ])("fails closed on duplicate, malformed, extraneous or unbounded read result", async ({ rows }) => {
    h.limit.mockResolvedValueOnce(rows);
    await expect(readOwnUniversityChoices()).resolves.toEqual({ status: "UNAVAILABLE" });
  });
});
