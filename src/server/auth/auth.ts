import "server-only";

import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";

import { getServerEnv } from "@/server/config/env";
import { db } from "@/server/db/client";
import {
  authAccounts,
  authSessions,
  authUsers,
  authVerifications,
} from "@/server/db/schema";

const AUTH_SESSION_MAX_AGE_SECONDS = 3600;

function createAuth(baseURL: string, secret: string) {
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
      },
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      requireEmailVerification: false,
      minPasswordLength: 12,
    },
    session: {
      expiresIn: AUTH_SESSION_MAX_AGE_SECONDS,
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => ({
            data: {
              ...session,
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
      ipAddress: { ipAddressHeaders: [] },
      cookiePrefix: "campushub-auth",
      useSecureCookies,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: useSecureCookies,
      },
    },
    plugins: [nextCookies()],
  });
}

type AuthInstance = ReturnType<typeof createAuth>;

let authInstance: AuthInstance | undefined;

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

  if (authInstance) {
    return authInstance;
  }

  const baseURL = environment.CAMPUSHUB_AUTH_URL;
  const secret = environment.CAMPUSHUB_AUTH_SECRET;
  if (!baseURL || !secret) {
    return null;
  }

  authInstance = createAuth(baseURL, secret);
  return authInstance;
}

