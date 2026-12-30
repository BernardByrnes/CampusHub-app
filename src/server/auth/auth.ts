import "server-only";

import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import { and, eq, gt, lte, sql } from "drizzle-orm";

import type { MfaSessionReference } from "@/domain/authorization/mfa-session-reference";
import {localRegistrationConfigured,localRegistrationFixture} from "./local-registration-fixture";
import { getServerEnv } from "@/server/config/env";
import { verifyRemoteLearnerV4Database } from "@/server/auth/remote-learner-v4-database";
import { verifyRemoteLearnerDatabase } from "@/server/auth/remote-learner-proof-database";
import { readRemoteHostedTestContract } from "@/server/config/remote-hosted-proof-contract";
import { reviewedRemoteHostedBuild } from "@/server/config/remote-hosted-build-identity";
import { verifyRemoteHostedTestDatabase } from "./remote-hosted-proof-database";
import { readLocalHostedTestContract } from "@/server/config/local-hosted-proof-contract";
import { verifyLocalHostedTestDatabase } from "./local-hosted-proof-database";
import { db, pool, type CampusHubDatabase } from "@/server/db/client";
import {
  authAccounts,
  authSessions,
  authUsers,
  authVerifications,
  authTwoFactors,
} from "@/server/db/schema";

const AUTH_SESSION_MAX_AGE_SECONDS = 3600;

function createAuth(baseURL: string, secret: string, registration=false, cookiePrefix="campushub-auth") {
  const useSecureCookies = new URL(baseURL).protocol === "https:";
  return betterAuth({
    appName: "CampusHub",
    baseURL,
    basePath: "/api/auth",
    secret,
    trustedOrigins: [baseURL],
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: {
        user: authUsers,
        session: authSessions,
        account: authAccounts,
        verification: authVerifications,
        twoFactor: authTwoFactors,
      },
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      requireEmailVerification: registration,
      minPasswordLength: 12,
    },
    session: {
      expiresIn: AUTH_SESSION_MAX_AGE_SECONDS,
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
      additionalFields: {
        mfaVerifiedAt: { type: "date", required: false, input: false, returned: false },
      },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session, context) => ({
            data: {
              ...session,
              // Only a successful unauthenticated TOTP challenge creates login proof.
              // Enrollment rotation is not login.
              mfaVerifiedAt:
                context?.path === "/two-factor/verify-totp" &&
                context.context.session === null
                  ? session.createdAt
                  : null,
              expiresAt: new Date(
                Math.min(
                  session.expiresAt.getTime(),
                  session.createdAt.getTime() +
                    AUTH_SESSION_MAX_AGE_SECONDS * 1000,
                ),
              ),
            },
          }),
        },
      },
    },
    rateLimit: {
      enabled: true,
      storage: "memory",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
      },
    },
    advanced: {
      // Keep the actual provider controls active in local QA as well as runtime.
      // Its test-environment default otherwise skips the origin checks.
      disableOriginCheck: false,
      disableCSRFCheck: false,
      ipAddress: { ipAddressHeaders: [] },
      cookiePrefix,
      useSecureCookies,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: useSecureCookies,
      },
    },
    plugins: [
      twoFactor({ skipVerificationOnEnable: false, trustDeviceMaxAge: 0 }),
      nextCookies(),
    ],
  });
}

type AuthInstance = ReturnType<typeof createAuth>;

let authInstance: AuthInstance | undefined;
let localHostedTestInstance: AuthInstance | undefined;
let remoteHostedTestInstance: AuthInstance | undefined;

/**
 * Authentication is available only in an explicitly enabled local/test
 * engineering environment. No default secret or production fallback exists.
 */
export function getAuth(): AuthInstance | null {
  const environment = getServerEnv();

  if (
    !environment.CAMPUSHUB_AUTH_ENGINEERING_MODE ||
    environment.NODE_ENV === "production"
  ) {
    return null;
  }

  const registration=localRegistrationFixture();
  if(localRegistrationConfigured()&&!registration)return null;
  if (authInstance) {
    return authInstance;
  }

  const baseURL = environment.CAMPUSHUB_AUTH_URL;
  const secret = environment.CAMPUSHUB_AUTH_SECRET;
  if (!baseURL || !secret) {
    return null;
  }

  authInstance = createAuth(baseURL, secret, registration!==null);
  return authInstance;
}


// Separate proof-only student auth. Existing getAuth() remains closed in
// production; privileged and mutation paths cannot consume this session.
export async function getLocalHostedStudentAuth(requestHeaders: Headers): Promise<AuthInstance | null> {
  const contract=readLocalHostedTestContract(process.env);
  if (!contract || requestHeaders.get("host")!==new URL(contract.origin).host) return null;
  if (!await verifyLocalHostedTestDatabase(pool,contract)) return null;
  const secret=getServerEnv().CAMPUSHUB_AUTH_SECRET;
  if (!secret) return null;
  localHostedTestInstance ??= createAuth(contract.origin,secret,true,"campushub-hosted-proof");
  return localHostedTestInstance;
}

// Separate reviewed remote provider, never reachable in the unqualified build.
// Existing getAuth and local-only provider are unchanged.
export async function getRemoteHostedStudentAuth(requestHeaders:Headers):Promise<AuthInstance|null>{
 const contract=readRemoteHostedTestContract(process.env,reviewedRemoteHostedBuild());
 if(!contract||requestHeaders.get("host")!==new URL(contract.origin).host)return null;
 if(!await (contract.learnerRevision==="fictional-v4"?verifyRemoteLearnerV4Database(pool,contract):contract.learnerRevision==="fictional-v3"?verifyRemoteLearnerDatabase(pool,contract):verifyRemoteHostedTestDatabase(pool,contract)))return null;
 const secret=getServerEnv().CAMPUSHUB_AUTH_SECRET;if(!secret)return null;
 remoteHostedTestInstance??=createAuth(contract.origin,secret,true,"campushub-remote-fictional");
 return remoteHostedTestInstance;
}

/**
 * Read-only MFA login preflight for the current server-authenticated session.
 * Never use this result as a capability grant or a transaction write permit.
 * Factor reset/replacement remains closed until its invalidation protocol is reviewed.
 */
export async function readCurrentMfaSession(
  requestHeaders: Headers,
): Promise<MfaSessionReference | null> {
  try {
    const auth = getAuth();
    if (!auth) return null;
    const current = await auth.api.getSession({
      headers: requestHeaders,
      query: { disableCookieCache: true },
    });
    if (!current) return null;

    return await readMfaSessionProof(db, { identitySubjectId: current.user.id, sessionId: current.session.id });
  } catch {
    return null;
  }
}

type MfaTransaction = Pick<CampusHubDatabase, "select">;

async function readMfaSessionProof(
  database: Pick<CampusHubDatabase, "select">,
  reference: MfaSessionReference,
): Promise<MfaSessionReference | null> {
  const now = sql<Date>`clock_timestamp()`;
  const [verified] = await database
    .select({ identitySubjectId: authUsers.id, sessionId: authSessions.id })
    .from(authSessions)
    .innerJoin(authUsers, eq(authSessions.userId, authUsers.id))
    .innerJoin(authTwoFactors, eq(authTwoFactors.userId, authUsers.id))
    .where(and(
      eq(authSessions.id, reference.sessionId),
      eq(authUsers.id, reference.identitySubjectId),
      eq(authUsers.twoFactorEnabled, true),
      eq(authTwoFactors.verified, true),
      eq(authSessions.mfaVerifiedAt, authSessions.createdAt),
      lte(authSessions.mfaVerifiedAt, now),
      gt(authSessions.expiresAt, now),
    ))
    .limit(1);
  return verified ?? null;
}

/**
 * Engineering-only transaction primitive. Reference must originate from the
 * server's current provider session, not request parameters. Acquire after
 * existing Tenant/grant locks, before resource locks; call again after any
 * blocking resource wait. The caller retains locks until commit or rollback.
 * Factor replacement/reset remains closed; this is not a capability decision.
 */
export async function lockCurrentMfaSessionInTransaction(
  transaction: MfaTransaction,
  reference: MfaSessionReference,
): Promise<boolean> {
  if (!getAuth() || !reference?.identitySubjectId || !reference.sessionId) return false;
  // Stable order: global account, factor, exact session. Select no credentials.
  const accounts = await transaction.select({ id: authUsers.id }).from(authUsers)
    .where(eq(authUsers.id, reference.identitySubjectId)).for("share");
  if (accounts.length !== 1) return false;
  const factors = await transaction.select({ id: authTwoFactors.id }).from(authTwoFactors)
    .where(eq(authTwoFactors.userId, reference.identitySubjectId)).for("share");
  if (factors.length !== 1) return false;
  const sessions = await transaction.select({ id: authSessions.id }).from(authSessions)
    .where(and(
      eq(authSessions.id, reference.sessionId),
      eq(authSessions.userId, reference.identitySubjectId),
    )).for("share");
  if (sessions.length !== 1) return false;
  // Evaluate using a fresh database-clock query after all blocking waits.
  return (await readMfaSessionProof(transaction, reference)) !== null;
}
