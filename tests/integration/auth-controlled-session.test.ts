import { randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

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

    const tables = await runtime.db.execute(sql.raw(
      "SELECT " +
        "to_regclass('public.auth_users') AS auth_users, " +
        "to_regclass('public.auth_accounts') AS auth_accounts, " +
        "to_regclass('public.auth_sessions') AS auth_sessions, " +
        "to_regclass('public.auth_verifications') AS auth_verifications",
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

  it("signs in through the public allowlist, resolves one Tenant, and revokes the DB session", async () => {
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

    await runtime.auth.api.signOut({ headers: requestHeaders });
    const revoked = await runtime.auth.api.getSession({
      headers: requestHeaders,
      query: { disableCookieCache: true },
    });
    expect(revoked).toBeNull();
  });
});

