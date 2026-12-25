import { createHmac, randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Replace only the framework request boundary. Session validation, selected
// Tenant resolution, membership facts and opportunity reads use real PostgreSQL.
const requestState = vi.hoisted(() => ({ cookie: "", selectedTenant: "" }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: requestState.cookie }),
  cookies: async () => ({
    get: (name: string) => name === "campushub-selected-tenant" && requestState.selectedTenant
      ? { value: requestState.selectedTenant } : undefined,
  }),
}));

const integrationFlag = process.env.CAMPUSHUB_AUTH_TEST_INTEGRATION;
if (integrationFlag !== undefined && integrationFlag !== "1") {
  throw new Error("Set CAMPUSHUB_AUTH_TEST_INTEGRATION=1 to enable AUTH integration.");
}

const integrationEnabled = integrationFlag === "1";
const dedicatedDatabaseUrl = process.env.CAMPUSHUB_AUTH_TEST_DATABASE_URL;

function validateDedicatedDatabaseUrl(value: string | undefined): string {
  if (!value) {
    throw new Error(
      "CAMPUSHUB_AUTH_TEST_DATABASE_URL is required; DATABASE_URL fallback is disabled.",
    );
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH integration is disabled in production.");
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("CAMPUSHUB_AUTH_TEST_DATABASE_URL must be a PostgreSQL URL.");
  }
  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new Error("AUTH integration requires a PostgreSQL target.");
  }

  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
  if (!/(?:^|[_-])auth[_-]test$/i.test(databaseName)) {
    throw new Error(
      "AUTH integration requires a dedicated database name ending in auth_test or auth-test.",
    );
  }
  return value;
}

const testDatabaseUrl = integrationEnabled
  ? validateDedicatedDatabaseUrl(dedicatedDatabaseUrl)
  : undefined;
const testBaseURL = "http://localhost:3000";
const testSecret = randomUUID() + randomUUID();

const environmentKeys = [
  "DATABASE_URL",
  "DATABASE_MIGRATION_URL",
  "CAMPUSHUB_AUTH_ENGINEERING_MODE",
  "CAMPUSHUB_AUTH_URL",
  "CAMPUSHUB_AUTH_SECRET",
  "NODE_ENV",
] as const;

let originalEnvironment: Partial<Record<(typeof environmentKeys)[number], string>>;
const mutableEnvironment = process.env as Record<string, string | undefined>;
let runtime:
  | {
      db: typeof import("@/server/db/client").db;
      pool: typeof import("@/server/db/client").pool;
      schema: typeof import("@/server/db/schema");
      auth: ReturnType<typeof import("@/server/auth/auth").getAuth>;
      postAuth: typeof import("@/app/api/auth/[...all]/route").POST;
      resolveStudentHomeContext:
        typeof import("@/server/context/student-home-context").resolveStudentHomeContext;
      createRequestContextResolver:
        typeof import("@/server/context/create-request-context-resolver").createRequestContextResolver;
      TenantRepository: typeof import("@/server/repositories/tenant-repository").DrizzleTenantRepository;
      hashPassword: typeof import("better-auth/crypto").hashPassword;
    }
  | undefined;

const testUserId = randomUUID();
const testEmail = "auth-" + testUserId + "@example.invalid";
const testPassword = "AuthTest-" + testUserId + "-A1!";
const testTenantSlug = "auth-test-" + testUserId.replaceAll("-", "");
let testTenantId: string | undefined;
let testMembershipId: string | undefined;
let authTablesReady = false;

function restoreEnvironment(): void {
  for (const key of environmentKeys) {
    const value = originalEnvironment?.[key];
    if (value === undefined) {
      delete mutableEnvironment[key];
    } else {
      mutableEnvironment[key] = value;
    }
  }
}

describe.skipIf(!integrationEnabled)("AUTH-01 isolated PostgreSQL session", () => {
  beforeAll(async () => {
    originalEnvironment = Object.fromEntries(
      environmentKeys.map((key) => [key, process.env[key]]),
    );

    mutableEnvironment.NODE_ENV = "test";
    mutableEnvironment.DATABASE_URL = testDatabaseUrl!;
    delete mutableEnvironment.DATABASE_MIGRATION_URL;
    mutableEnvironment.CAMPUSHUB_AUTH_ENGINEERING_MODE = "true";
    mutableEnvironment.CAMPUSHUB_AUTH_URL = testBaseURL;
    mutableEnvironment.CAMPUSHUB_AUTH_SECRET = testSecret;

    const [
      database,
      schema,
      authModule,
      route,
      contextModule,
      contextResolverModule,
      tenantRepositoryModule,
      cryptoModule,
    ] = await Promise.all([
      import("@/server/db/client"),
      import("@/server/db/schema"),
      import("@/server/auth/auth"),
      import("@/app/api/auth/[...all]/route"),
      import("@/server/context/student-home-context"),
      import("@/server/context/create-request-context-resolver"),
      import("@/server/repositories/tenant-repository"),
      import("better-auth/crypto"),
    ]);

    runtime = {
      db: database.db,
      pool: database.pool,
      schema,
      auth: authModule.getAuth(),
      postAuth: route.POST,
      resolveStudentHomeContext: contextModule.resolveStudentHomeContext,
      createRequestContextResolver:
        contextResolverModule.createRequestContextResolver,
      TenantRepository: tenantRepositoryModule.DrizzleTenantRepository,
      hashPassword: cryptoModule.hashPassword,
    };

    if (runtime.auth === null) {
      throw new Error("The local AUTH engineering gate did not initialize.");
    }

    // Confirm the live database identity before creating any synthetic fixture.
    const dbIdentity = await runtime.db.execute(sql`select current_database() as name`);
    expect(dbIdentity.rows[0]?.name).toBe(decodeURIComponent(new URL(testDatabaseUrl!).pathname.slice(1)));
    const tables = await runtime.db.execute(sql.raw(
      "SELECT " +
        "to_regclass('public.auth_users') AS auth_users, " +
        "to_regclass('public.auth_accounts') AS auth_accounts, " +
        "to_regclass('public.auth_sessions') AS auth_sessions, " +
        "to_regclass('public.auth_verifications') AS auth_verifications, " +
          "to_regclass('public.auth_two_factors') AS auth_two_factors",
    ));
    const tableStatus = tables.rows[0] as Record<string, unknown> | undefined;
    if (
      !tableStatus ||
      Object.values(tableStatus).some((value) => value === null)
    ) {
      throw new Error("AUTH-01 migration tables are missing on the dedicated test target.");
    }

    authTablesReady = true;
    const passwordHash = await runtime.hashPassword(testPassword);
    await runtime.db.insert(runtime.schema.authUsers).values({
      id: testUserId,
      name: "AUTH-01 controlled fixture",
      email: testEmail,
      emailVerified: false,
    });
    await runtime.db.insert(runtime.schema.authAccounts).values({
      id: randomUUID(),
      accountId: testUserId,
      providerId: "credential",
      userId: testUserId,
      password: passwordHash,
    });

    const tenantRows = await runtime.db
      .insert(runtime.schema.tenants)
      .values({
        slug: testTenantSlug,
        displayName: "AUTH-01 controlled fixture",
        status: "active",
        timezone: "Africa/Kampala",
      })
      .returning({ id: runtime.schema.tenants.id });
    testTenantId = tenantRows[0]?.id;
    if (!testTenantId) {
      throw new Error("The isolated Tenant fixture did not return an ID.");
    }

    const membershipRows = await runtime.db
      .insert(runtime.schema.memberships)
      .values({
        tenantId: testTenantId,
        identitySubjectId: testUserId,
        assuranceLevel: "L1",
        lifecycle: "verified",
      })
      .returning({ id: runtime.schema.memberships.id });
    testMembershipId = membershipRows[0]?.id;
    if (!testMembershipId) {
      throw new Error("The isolated Membership fixture did not return an ID.");
    }
  }, 30000);

  afterAll(async () => {
    try {
      if (runtime && authTablesReady) {
        if (testMembershipId) {
          await runtime.db
            .delete(runtime.schema.memberships)
            .where(eq(runtime.schema.memberships.id, testMembershipId));
        }
        if (testTenantId) {
          await runtime.db
            .delete(runtime.schema.tenants)
            .where(eq(runtime.schema.tenants.id, testTenantId));
        }
        await runtime.db
          .delete(runtime.schema.authUsers)
          .where(eq(runtime.schema.authUsers.id, testUserId));
      }

      if (runtime) {
        await runtime.pool.end();
        delete (
          globalThis as typeof globalThis & {
            campushubDatabase?: unknown;
          }
        ).campushubDatabase;
      }
    } finally {
      restoreEnvironment();
    }
  }, 30000);

  it("signs in, resolves one Tenant, reads authorized Opportunities and revokes the DB session", async () => {
    if (!runtime || !runtime.auth || !testTenantId || !testMembershipId) {
      throw new Error("The isolated AUTH fixture was not initialized.");
    }

    const response = await runtime.postAuth(
      new Request(testBaseURL + "/api/auth/sign-in/email", {
        method: "POST",
        headers: {
          Origin: testBaseURL,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          email: testEmail,
          password: testPassword,
          rememberMe: false,
        }),
      }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(
      "private, no-store, max-age=0",
    );

    const setCookie = response.headers.get("set-cookie") ?? "";
    const cookiePair = setCookie
      .split(/,\s*(?=[^;]+=)/)
      .map((cookie) => cookie.split(";")[0]?.trim())
      .find((cookie) => cookie?.startsWith("campushub-auth.session_token="));
    expect(cookiePair).toBeDefined();

    const requestHeaders = new Headers({ cookie: cookiePair! });
    const signedIn = await runtime.auth.api.getSession({
      headers: requestHeaders,
      query: { disableCookieCache: true },
    });
    expect(signedIn?.user.id).toBe(testUserId);

    const context = await runtime.resolveStudentHomeContext(
      { mode: "selection", tenantSlug: testTenantSlug },
      {
        readIdentity: async () =>
          signedIn ? { identitySubjectId: signedIn.user.id } : null,
        readSelectedTenantSlug: async () => testTenantSlug,
        contextResolver: runtime.createRequestContextResolver(),
        readTenantBySlug: (slug) =>
          new runtime!.TenantRepository().findTenantBySlug(slug),
      },
    );
    expect(context).toMatchObject({
      status: "READY",
      tenantSlug: testTenantSlug,
      request: {
        context: {
          identitySubjectId: testUserId,
          tenantId: testTenantId,
          membershipId: testMembershipId,
          membershipStatus: "verified",
        },
        tenantFacts: {
          publicSurfacePermitted: false,
          onLeaveReadEnabled: false,
          alumniPublicReadEnabled: false,
        },
      },
    });

    // Reuse this signed session for Opportunity integration: do not consume
    // additional sign-in attempts from the real authentication rate limit.
    const { db, schema, auth } = runtime;
    const { readStudentOpportunities } = await import("@/server/opportunities/read-student-opportunities");
    const foreignTenant = randomUUID(), campus = randomUUID(), otherCampus = randomUUID();
    const ids = {
      ordinary: randomUUID(), targeted: randomUUID(), restricted: randomUUID(),
      expired: randomUUID(), hidden: randomUUID(), draft: randomUUID(), foreign: randomUUID(),
    };
    const now = Date.now();
    const base = {
      type: "internship" as const, title: "Synthetic placement", description: "Details",
      providerName: "Synthetic provider", eligibility: "Students", applicationMethod: "Online",
      applicationUrl: "https://example.org/apply", visibility: "MEMBERS" as const,
      audienceMode: "entire_tenant" as const, lifecycle: "published" as const,
      publishAt: new Date(now - 7200000), deadline: new Date(now + 86400000),
    };
    try {
      await db.transaction(async tx => {
        await tx.insert(schema.tenants).values({ id: foreignTenant, slug: "auth-opp-" + foreignTenant, displayName: "Foreign synthetic Tenant", status: "active", timezone: "Africa/Kampala" });
        await tx.insert(schema.campuses).values([campus, otherCampus].map(id => ({ id, tenantId: testTenantId!, label: id, status: "active" as const })));
        await tx.update(schema.memberships).set({ campusId: campus, campusProvenance: "institution_verified" }).where(eq(schema.memberships.id, testMembershipId!));
        await tx.insert(schema.opportunities).values([
          { ...base, id: ids.ordinary, tenantId: testTenantId! },
          { ...base, id: ids.targeted, tenantId: testTenantId!, audienceMode: "targeted" },
          { ...base, id: ids.restricted, tenantId: testTenantId!, audienceMode: "targeted" },
          { ...base, id: ids.expired, tenantId: testTenantId!, deadline: new Date(now - 3600000) },
          { ...base, id: ids.hidden, tenantId: testTenantId!, lifecycle: "under_review" },
          { ...base, id: ids.draft, tenantId: testTenantId!, lifecycle: "draft", publishAt: null },
          { ...base, id: ids.foreign, tenantId: foreignTenant },
        ]);
        await tx.insert(schema.opportunityAudienceCriteria).values([
          { tenantId: testTenantId!, opportunityId: ids.targeted, dimension: "campus", provenancePolicy: "authoritative_only", campusId: campus },
          { tenantId: testTenantId!, opportunityId: ids.restricted, dimension: "campus", provenancePolicy: "authoritative_only", campusId: otherCampus },
        ]);
      });
      requestState.selectedTenant = testTenantSlug;
      expect(await readStudentOpportunities({})).toEqual({ status: "AUTH_REQUIRED" });
      requestState.cookie = cookiePair!;
      requestState.selectedTenant = "";
      expect(await readStudentOpportunities({})).toEqual({ status: "SELECTION_REQUIRED" });
      requestState.selectedTenant = testTenantSlug;
      const collection = await readStudentOpportunities({});
      expect(collection).toMatchObject({ status: "COLLECTION", complete: true, tenantSlug: testTenantSlug });
      if (collection.status !== "COLLECTION") throw new Error("No authorized collection");
      expect(collection.opportunities.map(item => item.id).sort()).toEqual([ids.ordinary, ids.targeted].sort());
      expect(collection.opportunities.every(item => !("applicationUrl" in item))).toBe(true);
      expect(await readStudentOpportunities({ opportunityId: ids.targeted })).toMatchObject({ status: "DETAIL", opportunity: { id: ids.targeted, state: "active" } });
      expect(await readStudentOpportunities({ opportunityId: ids.expired })).toMatchObject({ status: "DETAIL", opportunity: { id: ids.expired, state: "expired" } });
      for (const opportunityId of [ids.restricted, ids.hidden, ids.draft, ids.foreign, randomUUID()]) {
        expect(await readStudentOpportunities({ opportunityId })).toEqual({ status: "NOT_FOUND" });
      }
      expect(await readStudentOpportunities({ expectedTenantSlug: "auth-opp-" + foreignTenant })).toEqual({ status: "DENIED" });
      requestState.selectedTenant = "auth-opp-" + foreignTenant;
      expect(await readStudentOpportunities({})).toEqual({ status: "DENIED" });
      requestState.selectedTenant = testTenantSlug;
      await auth.api.signOut({ headers: requestHeaders });
      expect(await readStudentOpportunities({})).toEqual({ status: "AUTH_REQUIRED" });
      const revoked = await auth.api.getSession({ headers: requestHeaders, query: { disableCookieCache: true } });
      expect(revoked).toBeNull();
    } finally {
      requestState.cookie = "";
      requestState.selectedTenant = "";
      await db.transaction(async tx => {
        await tx.delete(schema.opportunityAudienceCriteria).where(eq(schema.opportunityAudienceCriteria.tenantId, testTenantId!));
        for (const id of Object.values(ids)) await tx.delete(schema.opportunities).where(eq(schema.opportunities.id, id));
        await tx.update(schema.memberships).set({ campusId: null, campusProvenance: null }).where(eq(schema.memberships.id, testMembershipId!));
        for (const id of [campus, otherCampus]) await tx.delete(schema.campuses).where(eq(schema.campuses.id, id));
        await tx.delete(schema.tenants).where(eq(schema.tenants.id, foreignTenant));
      });
    }
  }, 30000);

  it("binds MFA login proof only to a new session after a verified challenge", async () => {
    if (!runtime?.auth) throw new Error("The isolated Auth fixture was not initialized.");
    const { auth, db, schema } = runtime;
    const jar = new Map<string, string>();
    const cookie = () => [...jar].map(([name, value]) => name + "=" + value).join("; ");
    function restore(value: string) {
      jar.clear();
      for (const pair of value.split("; ")) {
        const equals = pair.indexOf("=");
        if (equals > 0) jar.set(pair.slice(0, equals), pair.slice(equals + 1));
      }
    }
    async function post(path: string, body: Record<string, unknown>, publicRoute = false) {
      const handler = publicRoute ? runtime!.postAuth : auth!.handler;
      const response = await handler(new Request(testBaseURL + "/api/auth" + path, {
        method: "POST",
        headers: { origin: testBaseURL, "content-type": "application/json", cookie: cookie() },
        body: JSON.stringify(body),
      }));
      for (const line of response.headers.getSetCookie()) {
        const pair = line.split(";")[0]!;
        const equals = pair.indexOf("=");
        const name = pair.slice(0, equals);
        const value = pair.slice(equals + 1);
        if (!value || /max-age=0(?:;|$)/i.test(line)) jar.delete(name);
        else jar.set(name, value);
      }
      return response;
    }
    const signIn = () => post("/sign-in/email", {
      email: testEmail, password: testPassword, rememberMe: false,
    });
    const session = (value = cookie()) => auth!.api.getSession({
      headers: new Headers({ cookie: value }), query: { disableCookieCache: true },
    });
    async function proof(value = cookie()) {
      const active = await session(value);
      if (!active) return null;
      const [row] = await db.select({ proof: schema.authSessions.mfaVerifiedAt })
        .from(schema.authSessions).where(eq(schema.authSessions.id, active.session.id));
      return row?.proof ?? null;
    }
    // Two independent password sessions before enrollment.
    expect((await signIn()).status).toBe(200);
    const old = cookie();
    expect(await proof(old)).toBeNull();
    jar.clear();
    expect((await signIn()).status).toBe(200);
    const enrolling = cookie();

    // Enrollment remains an internal synthetic fixture operation.
    // The public Next route only accepts a login challenge code.
    const enrollment = await post("/two-factor/enable", { password: testPassword, method: "totp" });
    expect(enrollment.status).toBe(200);
    const setup = await enrollment.json() as { totpURI: string; backupCodes: string[] };
    expect(setup.backupCodes.length).toBeGreaterThan(0);
    const [pendingFactor] = await db.select({ verified: schema.authTwoFactors.verified })
      .from(schema.authTwoFactors).where(eq(schema.authTwoFactors.userId, testUserId));
    expect(pendingFactor?.verified).toBe(false);
    const secret = new URL(setup.totpURI).searchParams.get("secret");
    if (!secret) throw new Error("Fixture TOTP secret missing.");
    // RFC 6238 test-side code generation; never log the secret or code.
    const bytes: number[] = [];
    let bits = 0;
    let acc = 0;
    for (const char of secret.replace(/=+$/, "").toUpperCase()) {
      const digit = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(char);
      if (digit < 0) throw new Error("Invalid fixture Base32.");
      acc = (acc << 5) | digit; bits += 5;
      if (bits >= 8) { bits -= 8; bytes.push((acc >> bits) & 255); }
    }
    const code = () => {
      const counter = Buffer.alloc(8);
      counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
      const hash = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
      const offset = hash[hash.length - 1]! & 15;
      return ((hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).toString().padStart(6, "0");
    };
    expect((await post("/two-factor/verify-totp", { code: code(), trustDevice: false })).status).toBe(200);
    expect(await session(enrolling)).toBeNull();
    expect(await proof()).toBeNull(); // Enrollment rotation is not login MFA.
    expect((await session(old))?.user.twoFactorEnabled).toBe(true);
    expect(await proof(old)).toBeNull();

    jar.clear();
    const challenge = await signIn();
    expect(challenge.status).toBe(200);
    expect(await challenge.json()).toMatchObject({ twoFactorRedirect: true });
    expect(await session()).toBeNull();
    const challengeCookie = cookie();
    const correct = code();
    expect((await post("/two-factor/verify-totp", {
      code: correct === "000000" ? "111111" : "000000", trustDevice: false,
    })).status).toBe(401);
    expect(await session()).toBeNull();
    expect((await post("/two-factor/verify-totp", { code: code(), trustDevice: true }, true)).status).toBe(400);
    expect(await session()).toBeNull();
    expect((await post("/two-factor/verify-totp", { code: code() }, true)).status).toBe(200);
    const completed = cookie();
    const { readCurrentMfaSession, lockCurrentMfaSessionInTransaction } = await import("@/server/auth/auth");
    const preflight = (value = cookie()) => readCurrentMfaSession(new Headers({ cookie: value }));
    const live = await session(completed);
    expect(live).not.toBeNull();
    expect(await preflight(completed)).toEqual({
      identitySubjectId: testUserId, sessionId: live!.session.id,
    });
    expect(await preflight(old)).toBeNull();
    expect(await preflight("")).toBeNull();
    // A verified-login timestamp alone is not sufficient: the current account
    // and verified factor must also exist and be enabled.
    await db.update(schema.authTwoFactors).set({ verified: false })
      .where(eq(schema.authTwoFactors.userId, testUserId));
    expect(await preflight(completed)).toBeNull();
    await db.update(schema.authTwoFactors).set({ verified: true })
      .where(eq(schema.authTwoFactors.userId, testUserId));
    await db.update(schema.authUsers).set({ twoFactorEnabled: false })
      .where(eq(schema.authUsers.id, testUserId));
    expect(await preflight(completed)).toBeNull();
    await db.update(schema.authUsers).set({ twoFactorEnabled: true })
      .where(eq(schema.authUsers.id, testUserId));
    const reference = await preflight(completed);
    if (!reference) throw new Error("Expected a verified fixture session.");
    const oldSession = await session(old);
    if (!oldSession) throw new Error("Expected an older password-only fixture session.");

    // The transaction primitive is fail-closed for the wrong identity, stale
    // password sessions, missing sessions, and current account/factor changes.
    const locked = (ref: typeof reference) =>
      db.transaction(tx => lockCurrentMfaSessionInTransaction(tx, ref));
    expect(await locked(reference)).toBe(true);
    expect(await locked({ ...reference, identitySubjectId: randomUUID() })).toBe(false);
    expect(await locked({ ...reference, sessionId: randomUUID() })).toBe(false);
    expect(await locked({ ...reference, sessionId: oldSession.session.id })).toBe(false);

    // Exercise the actual form-to-database composition using the provider's
    // signed session cookie, rather than a fabricated session reference.
    const { saveOrdinaryPublicationDraft } = await import("@/server/publications/save-ordinary-publication-draft");
    const { readOrdinaryPublicationDrafts } = await import("@/server/publications/read-ordinary-publication-drafts");
    const tenantId = testTenantId!;
    const membershipId = testMembershipId!;
    const form = (title: string, version?: number) => {
      const data = new FormData();
      data.set("type", "notice");
      data.set("title", title);
      data.set("body", "Synthetic ordinary publication");
      if (version !== undefined) data.set("expectedVersion", String(version));
      return data;
    };
    const createTarget = { kind: "create", authorOfficeLabel: "Synthetic Communications Office" } as const;
    const headersFor = (value: string) => new Headers({ cookie: value });
    const validHeaders = headersFor(completed);
    const draftDenied = { outcome: "DENIED", code: "PERMISSION_DENIED" };
    expect(await saveOrdinaryPublicationDraft(validHeaders, testTenantSlug, createTarget, form("No grant"))).toEqual(draftDenied);
    expect(await readOrdinaryPublicationDrafts(validHeaders, testTenantSlug)).toEqual({ status: "DENIED" });
    // These are explicit, isolated engineering fixtures, not role-provisioning
    // functionality or defaults for real tenants.
    const clock = await db.execute(sql`select clock_timestamp() as now`);
    const now = new Date(String(clock.rows[0]?.now));
    const termId = randomUUID();
    try {
      await db.insert(schema.tenantModuleStates).values({ tenantId, module: "publication", enabled: true });
      await db.insert(schema.guildTerms).values({
        id: termId, tenantId, label: "Synthetic MFA Publisher term", status: "active",
        startsAt: new Date(now.getTime() - 60_000),
        endsAt: new Date(now.getTime() + 3600_000),
      });
      await db.insert(schema.roleGrants).values(
        (["publication.create", "publication.edit"] as const).map(capability => ({
          tenantId, membershipId, guildTermId: termId, role: "publisher" as const,
          moduleScope: "publication" as const, capability,
          expiresAt: new Date(now.getTime() + 1800_000),
        })),
      );
      expect(await saveOrdinaryPublicationDraft(headersFor(old), testTenantSlug, createTarget, form("Old session"))).toEqual(draftDenied);
      expect(await saveOrdinaryPublicationDraft(validHeaders, "missing-tenant-" + randomUUID(), createTarget, form("Wrong tenant"))).toEqual(draftDenied);
      const forged = form("Forged");
      forged.set("authorOfficeLabel", "Forged office");
      expect(await saveOrdinaryPublicationDraft(validHeaders, testTenantSlug, createTarget, forged)).toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
      const created = await saveOrdinaryPublicationDraft(validHeaders, testTenantSlug, createTarget, form("Draft from actual MFA session"));
      expect(created.outcome).toBe("CREATED");
      if (created.outcome !== "CREATED") throw new Error("Expected authorized form creation");
      const editTarget = { kind: "edit", publicationId: created.publication.id } as const;
      expect(await saveOrdinaryPublicationDraft(validHeaders, testTenantSlug, editTarget, form("Future version", 2))).toEqual({ outcome: "DENIED", code: "VERSION_CONFLICT" });
      const edited = await saveOrdinaryPublicationDraft(validHeaders, testTenantSlug, editTarget, form("Edited from actual MFA session", 1));
      expect(edited).toMatchObject({ outcome: "UPDATED", publication: {
        tenantId, version: 2, title: "Edited from actual MFA session",
        authorOfficeLabel: createTarget.authorOfficeLabel, priority: "standard",
        visibility: "MEMBERS", audienceMode: "entire_tenant", lifecycle: "draft",
      } });
      expect(await saveOrdinaryPublicationDraft(validHeaders, testTenantSlug, editTarget, form("Stale", 1))).toEqual({ outcome: "DENIED", code: "VERSION_CONFLICT" });
      const rows = await db.select().from(schema.publications).where(eq(schema.publications.tenantId, tenantId));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ version: 2, title: "Edited from actual MFA session" });
      expect(await readOrdinaryPublicationDrafts(headersFor(old), testTenantSlug)).toEqual({ status: "DENIED" });
      expect(await readOrdinaryPublicationDrafts(validHeaders, "missing-tenant-" + randomUUID())).toEqual({ status: "DENIED" });
      expect(await readOrdinaryPublicationDrafts(validHeaders, testTenantSlug, randomUUID())).toEqual({ status: "NOT_FOUND" });
      expect(await readOrdinaryPublicationDrafts(validHeaders, testTenantSlug, created.publication.id)).toMatchObject({
        status: "FOUND", draft: { id: created.publication.id, version: 2, title: "Edited from actual MFA session" },
      });
      // Nonordinary drafts are not discoverable in this restricted view.
      const [priority] = await db.insert(schema.publications).values({
        tenantId, type: "notice", title: "Restricted priority fixture", body: "Synthetic",
        priority: "priority", visibility: "MEMBERS", audienceMode: "entire_tenant",
        authorOfficeLabel: "Synthetic Communications Office",
      }).returning({ id: schema.publications.id });
      expect(await readOrdinaryPublicationDrafts(validHeaders, testTenantSlug, priority!.id)).toEqual({ status: "NOT_FOUND" });
      const listed = await readOrdinaryPublicationDrafts(validHeaders, testTenantSlug);
      expect(listed).toMatchObject({ status: "LIST", drafts: [{ id: created.publication.id, version: 2 }], nextAfterId: null });
      if (listed.status === "LIST") expect(listed.drafts[0]).not.toHaveProperty("body");

      // 52 ordinary drafts, deliberately sharing a sort timestamp, test
      // deterministic UUID tie-breaking and all pages without duplications.
      await db.insert(schema.publications).values(Array.from({ length: 51 }, (_, index) => ({
        tenantId, type: "notice" as const, title: "Paging fixture " + index,
        body: "Synthetic", priority: "standard" as const,
        visibility: "MEMBERS" as const, audienceMode: "entire_tenant" as const,
        authorOfficeLabel: "Synthetic Communications Office", updatedAt: now,
      })));
      const first = await readOrdinaryPublicationDrafts(validHeaders, testTenantSlug);
      expect(first.status).toBe("LIST");
      if (first.status !== "LIST") throw new Error("Expected first draft page");
      expect(first.drafts).toHaveLength(50);
      expect(first.nextAfterId).toBe(first.drafts[49]!.id);
      const second = await readOrdinaryPublicationDrafts(validHeaders, testTenantSlug, undefined, first.nextAfterId!);
      expect(second.status).toBe("LIST");
      if (second.status !== "LIST") throw new Error("Expected second draft page");
      expect(second.drafts).toHaveLength(2);
      expect(second.nextAfterId).toBeNull();
      expect(new Set([...first.drafts, ...second.drafts].map(row => row.id)).size).toBe(52);
      expect(await readOrdinaryPublicationDrafts(validHeaders, testTenantSlug, undefined, priority!.id)).toEqual({ status: "LIST", drafts: [], nextAfterId: null });
      expect(await readOrdinaryPublicationDrafts(validHeaders, testTenantSlug, undefined, randomUUID())).toEqual({ status: "LIST", drafts: [], nextAfterId: null });
      expect(await readOrdinaryPublicationDrafts(headersFor(old), testTenantSlug, undefined, first.nextAfterId!)).toEqual({ status: "DENIED" });
      // Actual signed MFA session to Opportunity draft composition.
      const { readPublisherOpportunityDrafts, savePublisherOpportunityDraft } = await import("@/server/opportunities/publisher-opportunity-drafts");
      const opportunity = {
        type: "internship", title: "Synthetic Opportunity", description: "Description",
        providerName: "Provider", eligibility: "Students", applicationMethod: "Online",
        applicationUrl: "https://example.org/apply", deadline: new Date(now.getTime()+86400000),
        visibility: "MEMBERS", audienceMode: "entire_tenant", audienceGroups: [],
      };
      const createOpportunity = { kind: "create" } as const;
      expect(await readPublisherOpportunityDrafts(validHeaders, testTenantSlug)).toEqual({ status: "DENIED" });
      expect(await savePublisherOpportunityDraft(validHeaders, testTenantSlug, createOpportunity, opportunity)).toEqual(draftDenied);
      await db.insert(schema.tenantModuleStates).values({ tenantId, module: "opportunity", enabled: true });
      await db.insert(schema.roleGrants).values({
        tenantId, membershipId, guildTermId: termId, role: "publisher", moduleScope: "opportunity",
        capability: "opportunity.manage", expiresAt: new Date(now.getTime()+1800000),
      });
      expect(await readPublisherOpportunityDrafts(headersFor(old), testTenantSlug)).toEqual({ status: "DENIED" });
      expect(await readPublisherOpportunityDrafts(validHeaders, "missing-tenant-"+randomUUID())).toEqual({ status: "DENIED" });
      expect(await savePublisherOpportunityDraft(headersFor(old), testTenantSlug, createOpportunity, opportunity)).toEqual(draftDenied);
      expect(await savePublisherOpportunityDraft(validHeaders, testTenantSlug, createOpportunity, {...opportunity, tenantId})).toMatchObject({ outcome: "DENIED" });
      const disposable = process.env.CAMPUSHUB_OPPORTUNITY_DISPOSABLE_DB;
      if (disposable !== undefined) {
        const target = new URL(testDatabaseUrl!);
        if (!/^campushub_assessment_[a-f0-9]{16}_auth_test$/.test(disposable) ||
            target.hostname !== "127.0.0.1" || target.port !== "55435" || target.pathname !== "/" + disposable ||
            (await db.execute(sql`select current_database() as name`)).rows[0]?.name !== disposable) throw new Error("Wrong disposable runner target.");
      }
      let id: string;
      if (disposable) {
        // The production-facing engineering route remains restricted to the previously
        // authorized named fixture. Exercise the real internal signed authority directly;
        // do not broaden/mask that route guard for this independent migration test.
        expect(await savePublisherOpportunityDraft(validHeaders,testTenantSlug,createOpportunity,opportunity)).toEqual(draftDenied);
        const { PostgresAuthorizedOpportunityDraftExecutor } = await import("@/server/authorization/postgres-authorized-opportunity-draft");
        const evaluator = new PostgresAuthorizedOpportunityDraftExecutor(db);
        const manage = {actor:{identitySubjectId:testUserId,tenantId,membershipId},context:{tenantStatus:"active",membershipStatus:"verified",assuranceLevel:"L2"},
          capability:"opportunity.manage",scope:{tenantId,module:"opportunity",resource:"opportunity"}} as const;
        const created = await evaluator.saveDraft(manage,tenantId,{kind:"create",draft:opportunity},reference);
        expect(created).toMatchObject({outcome:"SAVED",opportunity:{version:1}});
        if(created.outcome!=="SAVED")throw Error("Expected signed internal draft creation");
        id=created.opportunity.id;
        const command={kind:"edit",opportunityId:id,expectedVersion:1,draft:{...opportunity,title:"Updated Opportunity"}} as const;
        expect(await evaluator.saveDraft(manage,tenantId,command,reference)).toMatchObject({outcome:"SAVED",opportunity:{id,version:2}});
        expect(await evaluator.saveDraft(manage,tenantId,command,reference)).toEqual({outcome:"DENIED",code:"NOT_READY"});
      } else {
        const saved = await savePublisherOpportunityDraft(validHeaders, testTenantSlug, createOpportunity, opportunity);
        expect(saved).toMatchObject({ outcome: "SAVED", version: 1 });
        if (saved.outcome !== "SAVED") throw new Error("Expected signed Opportunity creation");
        id = saved.id;
        expect(await readPublisherOpportunityDrafts(validHeaders, testTenantSlug, id)).toMatchObject({ status: "FOUND", id, version: 1, draft: opportunity });
        const target={kind:"edit",opportunityId:id,expectedVersion:1} as const;
        expect(await savePublisherOpportunityDraft(validHeaders, testTenantSlug, target, {...opportunity, title:"Updated Opportunity"})).toEqual({ outcome: "SAVED", id, version: 2 });
        expect(await savePublisherOpportunityDraft(validHeaders, testTenantSlug, target, opportunity)).toEqual({ outcome: "DENIED", code: "NOT_READY" });
      }
      const edit = { kind: "edit", opportunityId: id, expectedVersion: 1 } as const;
      // Integration-only composition. There is deliberately no completion gateway or success
      // audit event. All synthetic publish grants and any historical append below roll back.
      const { PostgresPrivilegedMutationAuthority } = await import("@/server/authorization/postgres-privileged-mutation-authority");
      const { prepareOpportunityVettingAppendInTransaction: prepareCheck } = await import("@/server/repositories/opportunity-repository");
      const vettingModes = ["manage-only", "password-only", "wrong-tenant", "disabled-module", "stale-version", "audit-unavailable"] as const;
      for (const mode of vettingModes) {
        let prepared = false, enteredWrite = false, historyInside = false, resultCode = "";
        const rollback = new Error("End isolated vetting transaction");
        await expect(db.transaction(async tx => {
          if (mode !== "manage-only") {
            await tx.insert(schema.roleGrants).values({ tenantId, membershipId, guildTermId: termId,
              role: "publisher", moduleScope: "opportunity", capability: "opportunity.publish",
              expiresAt: new Date(now.getTime() + 1800000) });
          }
          if (mode === "disabled-module") {
            await tx.execute(sql`update tenant_module_states set enabled = false where tenant_id=${tenantId} and module='opportunity'`);
          }
          const scope = { tenantId, opportunityId: id, actorMembershipId: membershipId, expectedVersion: mode === "stale-version" ? 1 : 2 };
          const facts = { tenantId, opportunityId: id, checkedVersion: scope.expectedVersion, checkedUrl: opportunity.applicationUrl,
            providerIdentity: "unknown", paymentRequirement: "required", contactDetails: "unknown", awardingBody: "unknown",
            domainMismatch: false, redirect: false, prohibitedDomain: null, prohibitedCategory: null, prohibitedBehaviour: null };
          let write: Awaited<ReturnType<typeof prepareCheck>> = null;
          const result = await new PostgresPrivilegedMutationAuthority().run(tx, {
            request: { actor: { identitySubjectId: testUserId, membershipId, tenantId },
              scope: { tenantId: mode === "wrong-tenant" ? randomUUID() : tenantId, module: "opportunity", resource: "opportunity" },
              capability: "opportunity.publish", context: { tenantStatus: "active", membershipStatus: "verified", assuranceLevel: "L2" } },
            capability: "opportunity.publish", moduleScope: "opportunity", resource: "opportunity",
            mfaSessionReference: mode === "password-only" ? { ...reference, sessionId: oldSession.session.id } : reference,
            prepareResource: async () => {
              prepared = true;
              write = await prepareCheck(tx, scope, facts);
              return write ? true : "NOT_READY";
            },
            guardedMutation: async ({actorMembershipId, databaseTime}) => {
              enteredWrite = true;
              if (!write) throw new Error("Missing prepared test resource");
              const recorded = await write(tx, actorMembershipId);
              historyInside = recorded.actorMembershipId === membershipId && recorded.checkedVersion === 2 &&
                recorded.checkedUrl === facts.checkedUrl && recorded.paymentRequirement === "required" &&
                recorded.checkedAt >= databaseTime;
              throw new Error("Synthetic downstream failure: no approved audit writer");
            },
          });
          resultCode = result.ok ? "UNEXPECTED_SUCCESS" : result.code;
          throw rollback; // includes the simulated post-write failure: never commit a classified denial
        })).rejects.toBe(rollback);
        expect({ prepared, enteredWrite, historyInside, resultCode }, mode).toEqual({
          prepared: mode === "stale-version" || mode === "audit-unavailable",
          enteredWrite: mode === "audit-unavailable", historyInside: mode === "audit-unavailable",
          resultCode: mode === "audit-unavailable" ? "PERSISTENCE_FAILED" : mode === "stale-version" ? "NOT_READY" : "PERMISSION_DENIED",
        });
        expect((await db.execute(sql`select count(*)::int as n from opportunity_vetting_records where tenant_id=${tenantId} and opportunity_id=${id}`)).rows[0]?.n).toBe(0);
        expect((await db.execute(sql`select count(*)::int as n from role_grants where tenant_id=${tenantId} and membership_id=${membershipId} and capability='opportunity.publish'`)).rows[0]?.n).toBe(0);
      }
      // Candidate assessment gateway. Run on the actual installed schema without changing it.
      // If the separately reviewed additive migration is ever applied in an authorized test run,
      // this same test instead requires a real successful append and intact audit chain.
      const { PostgresAuthorizedOpportunityAssessmentExecutor } = await import("@/server/authorization/postgres-authorized-opportunity-assessment");
      const { DrizzleAuditEventRepository } = await import("@/server/repositories/audit-event-repository");
      const { StaticAuditIntegrityKeyProvider } = await import("@/domain/audit/audit-integrity-key-provider");
      const installed = await db.execute(sql`select pg_get_constraintdef(oid) as definition from pg_constraint where conname='audit_events_event_type_closed' and conrelid='audit_events'::regclass`);
      const definition = installed.rows[0]?.definition;
      expect(typeof definition).toBe("string");
      const contractInstalled = String(definition).includes("opportunity.assessment_recorded");
      const assessmentScope = { opportunityId: id, expectedVersion: 2, checkedUrl: opportunity.applicationUrl };
      const request = { actor: { identitySubjectId: testUserId, membershipId, tenantId },
        context: { tenantStatus: "active", membershipStatus: "verified", assuranceLevel: "L2" },
        capability:"opportunity.publish", scope:{tenantId,module:"opportunity",resource:"opportunity"} } as const;
      const candidateRollback = new Error("Roll back all synthetic assessment candidate work");
      await expect(db.transaction(async tx => {
        const keyProvider = new StaticAuditIntegrityKeyProvider(1,new Map([[1,new Uint8Array(32).fill(11)]]));
        const repository = new DrizzleAuditEventRepository({ database:tx, keyProvider });
        const dbForExecutor = { transaction: tx.transaction.bind(tx) };
        const seen = vi.fn((attempt: import("@/domain/opportunities/opportunity-assessment-source").OpportunityAssessmentAttempt) => ({
          attemptId:attempt.id,purpose:attempt.purpose,policyRevision:"synthetic-approved-fixture-only",
          checkedAt:attempt.startedAt,facts:{tenantId,opportunityId:id,checkedVersion:2,checkedUrl:opportunity.applicationUrl,
            providerIdentity:"weak",paymentRequirement:"required",contactDetails:"unknown",awardingBody:"unknown",
            domainMismatch:true,redirect:false,prohibitedDomain:null,prohibitedCategory:false,prohibitedBehaviour:null},
        }));
        const candidate = new PostgresAuthorizedOpportunityAssessmentExecutor(dbForExecutor,repository,{read:seen});
        expect(await candidate.recordAssessment(request,tenantId,assessmentScope,reference)).toEqual({outcome:"DENIED",code:"PERMISSION_DENIED"});
        expect(seen).not.toHaveBeenCalled();
        await tx.insert(schema.roleGrants).values({tenantId,membershipId,guildTermId:termId,role:"publisher",moduleScope:"opportunity",capability:"opportunity.publish",expiresAt:new Date(now.getTime()+1800000)});
        const noSource = new PostgresAuthorizedOpportunityAssessmentExecutor(dbForExecutor,repository);
        expect(await noSource.recordAssessment(request,tenantId,assessmentScope,reference)).toEqual({outcome:"DENIED",code:"NOT_READY"});
        expect(await candidate.recordAssessment(request,tenantId,assessmentScope,{...reference,sessionId:oldSession.session.id})).toEqual({outcome:"DENIED",code:"PERMISSION_DENIED"});
        expect(seen).not.toHaveBeenCalled();
        // Never call the configured evidence source for an unbound/stale draft or URL.
        expect(await candidate.recordAssessment(request,tenantId,{...assessmentScope,expectedVersion:1},reference)).toEqual({outcome:"DENIED",code:"NOT_READY"});
        expect(await candidate.recordAssessment(request,tenantId,{...assessmentScope,checkedUrl:"https://example.org/wrong"},reference)).toEqual({outcome:"DENIED",code:"NOT_READY"});
        expect(await candidate.recordAssessment(request,tenantId,{...assessmentScope,opportunityId:randomUUID()},reference)).toEqual({outcome:"DENIED",code:"NOT_READY"});
        expect(seen).not.toHaveBeenCalled();
        const chainBefore = await tx.select().from(schema.auditEvents).where(eq(schema.auditEvents.tenantId,tenantId));
        if (!contractInstalled) {
          // Prove the installed DB itself rejects the proposed event; no migration or constraint
          // change. The append is attempted only for our rollback-owned exact historical fixture.
          const expectedRollback = new Error("Rollback exact old-schema audit rejection");
          await expect(tx.transaction(async nested => {
            const sourceFacts = seen.getMockImplementation()!({id:randomUUID(),purpose:"assessment",tenantId,
              opportunityId:id,version:2,url:opportunity.applicationUrl,startedAt:now}).facts;
            const write = await prepareCheck(nested,{tenantId,opportunityId:id,actorMembershipId:membershipId,expectedVersion:2},sourceFacts);
            if (!write) throw new Error("No historical test record preparation");
            const historical = await write(nested,membershipId);
            await expect(repository.appendOpportunityAssessmentInTransaction(nested,{
              tenantId,actorMembershipId:membershipId,opportunityId:id,checkedVersion:2,vettingRecordId:historical.id,
            })).rejects.toMatchObject({cause:{code:"23514"}});
            throw expectedRollback;
          })).rejects.toBe(expectedRollback);
          expect(await tx.select().from(schema.opportunityVettingRecords).where(eq(schema.opportunityVettingRecords.opportunityId,id))).toHaveLength(0);
          expect(await tx.select().from(schema.auditEvents).where(eq(schema.auditEvents.tenantId,tenantId))).toEqual(chainBefore);
        }
        const outcome = await candidate.recordAssessment(request,tenantId,assessmentScope,reference);
        expect(seen, JSON.stringify(outcome)).toHaveBeenCalledTimes(1);
        const history = await tx.select().from(schema.opportunityVettingRecords).where(eq(schema.opportunityVettingRecords.opportunityId,id));
        const events = await tx.select().from(schema.auditEvents).where(eq(schema.auditEvents.tenantId,tenantId));
        if (contractInstalled) {
          expect(outcome).toMatchObject({outcome:"RECORDED",vettingRecordId:history[0]?.id});
          expect(history).toHaveLength(1);
          expect(history[0]).toMatchObject({paymentRequirement:"required",prohibitedDomain:null,checkedVersion:2,actorMembershipId:membershipId});
          const recorded = events.find(e=>e.eventType==="opportunity.assessment_recorded");
          expect(recorded).toMatchObject({tenantId,resourceId:id,resourceVersion:2,actorMembershipId:membershipId,eventFacts:{vettingRecordId:history[0].id}});
          expect(await repository.verifyAuditChainForTenant(tenantId)).toBe(true);
        } else {
          expect(outcome).toEqual({outcome:"DENIED",code:"PERSISTENCE_FAILED"});
          expect(history).toHaveLength(0);
          expect(events.filter(e=>e.eventType==="opportunity.assessment_recorded")).toHaveLength(0);
          expect(events).toEqual(chainBefore);
        }
        throw candidateRollback;
      })).rejects.toBe(candidateRollback);
      expect((await db.execute(sql`select count(*)::int as n from opportunity_vetting_records where tenant_id=${tenantId} and opportunity_id=${id}`)).rows[0]?.n).toBe(0);
      // Real COMMIT and cold-read evidence only on the uniquely named, runner-owned empty database.
      // Append-only audit rows are intentionally not deleted: the runner removes its entire DB.
      if (disposable !== undefined) {
        const url = new URL(testDatabaseUrl!);
        if (!/^campushub_assessment_[a-f0-9]{16}_auth_test$/.test(disposable) ||
            url.hostname !== "127.0.0.1" || url.port !== "55435" || url.pathname !== "/" + disposable ||
            (await db.execute(sql`select current_database() as name`)).rows[0]?.name !== disposable ||
            !contractInstalled) throw new Error("Explicit migrated disposable fixture is required.");
        const { createOpportunityDraftInTransaction } = await import("@/server/repositories/opportunity-repository");
        const committedTenant = randomUUID(), committedActor = randomUUID(), committedTerm = randomUUID(), grantId = randomUUID();
        const committedDraft = await db.transaction(async tx => {
          await tx.insert(schema.tenants).values({id:committedTenant,slug:"assessment-"+committedTenant,displayName:"Synthetic recording test",timezone:"Africa/Kampala",status:"active"});
          await tx.insert(schema.memberships).values({id:committedActor,tenantId:committedTenant,identitySubjectId:testUserId,assuranceLevel:"L2",lifecycle:"verified"});
          await tx.insert(schema.tenantModuleStates).values({tenantId:committedTenant,module:"opportunity",enabled:true});
          await tx.insert(schema.guildTerms).values({id:committedTerm,tenantId:committedTenant,label:"Synthetic term",status:"active",startsAt:new Date(now.getTime()-60000),endsAt:new Date(now.getTime()+3600000)});
          await tx.insert(schema.roleGrants).values({id:grantId,tenantId:committedTenant,membershipId:committedActor,guildTermId:committedTerm,role:"publisher",moduleScope:"opportunity",capability:"opportunity.publish",expiresAt:new Date(now.getTime()+1800000)});
          const created = await createOpportunityDraftInTransaction(tx,committedTenant,opportunity);
          if (!created) throw new Error("Synthetic committed draft missing.");
          return created;
        });
        const key = new Uint8Array(32).fill(13);
        const provider = new StaticAuditIntegrityKeyProvider(1,new Map([[1,key]]));
        const repo = new DrizzleAuditEventRepository({database:db,keyProvider:provider});
        const committedRequest = {...request,actor:{...request.actor,tenantId:committedTenant,membershipId:committedActor},scope:{...request.scope,tenantId:committedTenant}};
        const target = {opportunityId:committedDraft.id,expectedVersion:1,checkedUrl:committedDraft.applicationUrl};
        const trustedFixture = vi.fn((attempt:import("@/domain/opportunities/opportunity-assessment-source").OpportunityAssessmentAttempt)=>({
          attemptId:attempt.id,purpose:attempt.purpose,policyRevision:"disposable-synthetic-only",checkedAt:attempt.startedAt,
          facts:{tenantId:committedTenant,opportunityId:committedDraft.id,checkedVersion:1,checkedUrl:committedDraft.applicationUrl,
            providerIdentity:"weak",paymentRequirement:"required",contactDetails:"unknown",awardingBody:"unknown",domainMismatch:true,redirect:false,
            prohibitedDomain:null,prohibitedCategory:false,prohibitedBehaviour:null},
        }));
        const executor = new PostgresAuthorizedOpportunityAssessmentExecutor(db,repo,{read:trustedFixture});
        // Hold an independent physical connection across the writer's COMMIT.
        const cold = await runtime.pool.connect();
        try {
          const coldCounts = async () => (await cold.query("select (select count(*)::int from opportunity_vetting_records where tenant_id=$1) as history,(select count(*)::int from audit_events where tenant_id=$1) as audit",[committedTenant])).rows[0];
          expect(await coldCounts()).toEqual({history:0,audit:0});
          const recorded = await executor.recordAssessment(committedRequest,committedTenant,target,reference);
          if(recorded.outcome!=="RECORDED") throw new Error("Migrated disposable recording unexpectedly denied: "+recorded.code);
          expect(await coldCounts()).toEqual({history:1,audit:1});
          const durable = (await cold.query("select h.id,h.payment_requirement,h.prohibited_domain,a.id as audit_id,a.event_type,a.resource_type,a.event_facts,a.actor_membership_id,a.resource_version, o.lifecycle,o.publish_at, (date_trunc('milliseconds',h.checked_at)=a.occurred_at) as authoritative_time from opportunity_vetting_records h join audit_events a on a.tenant_id=h.tenant_id and a.resource_id=h.opportunity_id join opportunities o on o.tenant_id=h.tenant_id and o.id=h.opportunity_id where h.tenant_id=$1 and h.id=$2",[committedTenant,recorded.vettingRecordId])).rows;
          expect(durable).toEqual([expect.objectContaining({id:recorded.vettingRecordId,payment_requirement:"required",prohibited_domain:null,event_type:"opportunity.assessment_recorded",resource_type:"opportunity",event_facts:{vettingRecordId:recorded.vettingRecordId},actor_membership_id:committedActor,resource_version:1,lifecycle:"draft",publish_at:null,authoritative_time:true})]);
          expect(await repo.verifyAuditChainForTenant(committedTenant)).toBe(true);
          const event = await repo.findAuditEventByIdForTenant(committedTenant,durable[0].audit_id);
          expect(event).not.toBeNull();
          expect(await repo.findAuditEventByIdForTenant(tenantId,durable[0].audit_id)).toBeNull();

          // The migrated unique index rejects a second audit of the same exact historical row.
          const link={tenantId:committedTenant,actorMembershipId:committedActor,opportunityId:committedDraft.id,checkedVersion:1,vettingRecordId:recorded.vettingRecordId};
          await expect(db.transaction(async tx=>{
            await tx.select({id:schema.tenants.id}).from(schema.tenants).where(eq(schema.tenants.id,committedTenant)).for("update");
            return repo.appendOpportunityAssessmentInTransaction(tx,link);
          })).rejects.toMatchObject({cause:{code:"23505",constraint:"audit_events_opportunity_assessment_once"}});
          await expect(db.transaction(tx=>repo.appendOpportunityAssessmentInTransaction(tx,{...link,actorMembershipId:membershipId}))).rejects.toThrow("record mismatch");
          // Check the actual new SQL contract even when the application writer is not used.
          if(!event) throw new Error("Committed audit not found");
          await expect(db.transaction(tx=>tx.insert(schema.auditEvents).values({...event,id:randomUUID(),sequence:event.sequence+1,eventFacts:{vettingRecordId:randomUUID(),approved:true}}))).rejects.toMatchObject({cause:{code:"23514",constraint:"audit_events_opportunity_assessment_contract"}});
          await expect(db.transaction(tx=>tx.execute(sql`update audit_events set sequence=sequence where tenant_id=${committedTenant} and id=${event.id}`))).rejects.toMatchObject({cause:{code:"42501"}});
          if(process.env.CAMPUSHUB_HISTORY_IMMUTABLE_TEST === "1") {
            // This branch can execute ONLY under the already-verified unique disposable
            // database guard above; a surprising mutation success is always rolled back.
            const deniedMutation = async (query: ReturnType<typeof sql>) => {
              await expect(db.transaction(async tx=>{
                await tx.execute(query);
                throw new Error("Unexpected historical mutation accepted; rolling it back");
              })).rejects.toMatchObject({cause:{code:"42501"}});
            };
            await deniedMutation(sql`update opportunity_vetting_records set checked_at=checked_at where tenant_id=${committedTenant} and id=${recorded.vettingRecordId}`);
            await deniedMutation(sql`delete from opportunity_vetting_records where tenant_id=${committedTenant} and id=${recorded.vettingRecordId}`);
            await deniedMutation(sql`truncate opportunity_vetting_records`);
            expect(await coldCounts()).toEqual({history:1,audit:1});
            expect(await repo.verifyAuditChainForTenant(committedTenant)).toBe(true);
          }

          const noKey = new DrizzleAuditEventRepository({database:db,keyProvider:new StaticAuditIntegrityKeyProvider(1,new Map())});
          expect(await new PostgresAuthorizedOpportunityAssessmentExecutor(db,noKey,{read:trustedFixture}).recordAssessment(committedRequest,committedTenant,target,reference)).toEqual({outcome:"DENIED",code:"PERSISTENCE_FAILED"});
          expect(await new PostgresAuthorizedOpportunityAssessmentExecutor(db,repo,{read:()=>null}).recordAssessment(committedRequest,committedTenant,target,reference)).toEqual({outcome:"DENIED",code:"NOT_READY"});
          expect(await coldCounts()).toEqual({history:1,audit:1});
          await db.update(schema.roleGrants).set({revokedAt:new Date()}).where(eq(schema.roleGrants.id,grantId));
          trustedFixture.mockClear();
          expect(await executor.recordAssessment(committedRequest,committedTenant,target,reference)).toEqual({outcome:"DENIED",code:"PERMISSION_DENIED"});
          expect(trustedFixture).not.toHaveBeenCalled();
          expect(await coldCounts()).toEqual({history:1,audit:1});
          expect(await repo.verifyAuditChainForTenant(committedTenant)).toBe(true);
          console.info("DISPOSABLE_ASSESSMENT: committed record+audit, independent cold read, exact shape and uniqueness, append-only guard, missing-key rollback, revoked grant denial verified.");
        } finally {cold.release();}
      }
      if (!disposable) {
      const { audienceGroups: _groups, ...fields } = opportunity;
      void _groups;
      const [restricted] = await db.insert(schema.opportunities).values({...fields, type:"internship", visibility:"MEMBERS", audienceMode:"targeted", tenantId, title:"Targeted fixture"}).returning();
      expect(await readPublisherOpportunityDrafts(validHeaders, testTenantSlug, restricted!.id)).toEqual({ status: "NOT_FOUND" });
      expect(await savePublisherOpportunityDraft(validHeaders, testTenantSlug, {...edit, opportunityId: restricted!.id}, opportunity)).toEqual({ outcome: "DENIED", code: "NOT_READY" });
      const oppList = await readPublisherOpportunityDrafts(validHeaders, testTenantSlug);
      expect(oppList).toMatchObject({ status:"LIST", drafts:[{id,version:2,title:"Updated Opportunity"}],nextAfterId:null });
      if (oppList.status === "LIST") expect(oppList.drafts[0]).not.toHaveProperty("applicationUrl");
      await db.insert(schema.opportunities).values(Array.from({length:51},(_,i)=>({...fields, type:"internship" as const, visibility:"MEMBERS" as const, audienceMode:"entire_tenant" as const, tenantId, title:"Opportunity page "+i, updatedAt:now})));
      const oppFirst = await readPublisherOpportunityDrafts(validHeaders,testTenantSlug);
      if (oppFirst.status !== "LIST") throw new Error("Expected Opportunity first page");
      expect(oppFirst.drafts).toHaveLength(50);
      const oppSecond = await readPublisherOpportunityDrafts(validHeaders,testTenantSlug,undefined,oppFirst.nextAfterId!);
      if (oppSecond.status !== "LIST") throw new Error("Expected Opportunity second page");
      expect(oppSecond.drafts).toHaveLength(2);
      expect(oppSecond.nextAfterId).toBeNull();
      expect(new Set([...oppFirst.drafts,...oppSecond.drafts].map(row=>row.id)).size).toBe(52);
      expect(await readPublisherOpportunityDrafts(validHeaders,testTenantSlug,undefined,restricted!.id)).toEqual({status:"LIST",drafts:[],nextAfterId:null});
      }
      await db.update(schema.tenantModuleStates).set({ enabled: false }).where(eq(schema.tenantModuleStates.tenantId, tenantId));
      expect(await readPublisherOpportunityDrafts(validHeaders,testTenantSlug,id)).toEqual({status:"DENIED"});
      expect(await savePublisherOpportunityDraft(validHeaders,testTenantSlug,{...edit,expectedVersion:2},opportunity)).toEqual(draftDenied);
      // Even an invalid or stale submitted version must not inspect the draft
      // or disclose its existence after module authority is lost.
      expect(await saveOrdinaryPublicationDraft(validHeaders, testTenantSlug, editTarget, form("Disabled module", 1))).toEqual(draftDenied);
      expect(await readOrdinaryPublicationDrafts(validHeaders, testTenantSlug)).toEqual({ status: "DENIED" });
    } finally {
      await db.delete(schema.opportunityAudienceCriteria).where(eq(schema.opportunityAudienceCriteria.tenantId, tenantId));
      await db.delete(schema.opportunities).where(eq(schema.opportunities.tenantId, tenantId));
      await db.delete(schema.publications).where(eq(schema.publications.tenantId, tenantId));
      await db.delete(schema.roleGrants).where(eq(schema.roleGrants.guildTermId, termId));
      await db.delete(schema.guildTerms).where(eq(schema.guildTerms.id, termId));
      await db.delete(schema.tenantModuleStates).where(eq(schema.tenantModuleStates.tenantId, tenantId));
    }

    // A separate PostgreSQL connection cannot change any locked authority row
    // while the consumer transaction owns its share locks.
    const invalidator = await runtime.pool.connect();
    try {
      await db.transaction(async tx => {
        expect(await lockCurrentMfaSessionInTransaction(tx, reference)).toBe(true);
        for (const [statement, value] of [
          ["UPDATE auth_users SET two_factor_enabled = false WHERE id = $1", testUserId],
          ["UPDATE auth_two_factors SET verified = false WHERE user_id = $1", testUserId],
          ["DELETE FROM auth_sessions WHERE id = $1", reference.sessionId],
        ]) {
          await invalidator.query("BEGIN");
          try {
            await invalidator.query("SET LOCAL lock_timeout = '200ms'");
            await expect(invalidator.query(statement!, [value])).rejects.toMatchObject({ code: "55P03" });
          } finally {
            await invalidator.query("ROLLBACK");
          }
        }
        expect(await lockCurrentMfaSessionInTransaction(tx, reference)).toBe(true);
      });
      // Invalidation can proceed after the consumer commits. Its committed
      // state is then observed by the next consumer, with no cached permission.
      await invalidator.query("UPDATE auth_two_factors SET verified = false WHERE user_id = $1", [testUserId]);
      expect(await locked(reference)).toBe(false);
      await invalidator.query("UPDATE auth_two_factors SET verified = true WHERE user_id = $1", [testUserId]);
      // Force expiry on this synthetic session only; restore the original
      // expiry for the subsequent replay and sign-out assertions.
      const originalExpiry = await invalidator.query("SELECT expires_at FROM auth_sessions WHERE id = $1", [reference.sessionId]);
      await invalidator.query("UPDATE auth_sessions SET expires_at = clock_timestamp() - interval '1 second' WHERE id = $1", [reference.sessionId]);
      expect(await locked(reference)).toBe(false);
      await invalidator.query("UPDATE auth_sessions SET expires_at = $2 WHERE id = $1", [reference.sessionId, originalExpiry.rows[0].expires_at]);
      expect(await locked(reference)).toBe(true);
    } finally {
      invalidator.release();
    }
    expect((await session())?.user.id).toBe(testUserId);
    expect(await proof()).toBeInstanceOf(Date);
    expect(await proof(old)).toBeNull();
    // Replay via server API bypasses HTTP rate limits, not challenge validation.
    restore(challengeCookie);
    let denied = false;
    try {
      await auth.api.verifyTOTP({
        headers: new Headers({ cookie: cookie() }),
        body: { code: code(), trustDevice: false },
      });
    } catch { denied = true; }
    expect(denied).toBe(true);
    expect(await session()).toBeNull();
    await auth.api.signOut({ headers: new Headers({ cookie: completed }) });
    expect(await session(completed)).toBeNull();
    expect(await preflight(completed)).toBeNull();
    expect(await locked(reference)).toBe(false);
    // The rejected trusted-device request cannot
    // skip the next password+factor challenge.
    restore(completed);
    const signInAgain = await signIn();
    expect(signInAgain.status).toBe(200);
    expect(await signInAgain.json()).toMatchObject({ twoFactorRedirect: true });
    expect(await session()).toBeNull();
  });
});

