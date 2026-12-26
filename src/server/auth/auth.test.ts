import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  environment: {
    DATABASE_URL: "postgresql://offline:offline@localhost:5432/campushub_test",
    NODE_ENV: "test" as "test" | "production",
    CAMPUSHUB_AUTH_ENGINEERING_MODE: false,
    CAMPUSHUB_AUTH_URL: undefined as string | undefined,
    CAMPUSHUB_AUTH_SECRET: undefined as string | undefined,
  },
}));

vi.mock("@/server/config/env", () => ({
  getServerEnv: () => state.environment,
}));
vi.mock("@/server/db/client", () => ({ db: {} }));
vi.mock("@better-auth/drizzle-adapter", () => ({
  drizzleAdapter: vi.fn((_database, config) => ({ config })),
}));
vi.mock("better-auth", () => ({
  betterAuth: vi.fn((options) => ({ options })),
}));
vi.mock("better-auth/next-js", () => ({
  nextCookies: vi.fn(() => ({ id: "next-cookies" })),
}));
// Match the existing provider configuration-unit boundary: no real plugin
// implementation is evaluated here. Real provider behavior has separate tests.
vi.mock("better-auth/plugins", () => ({
  twoFactor: vi.fn(() => ({ id: "two-factor" })),
}));

async function loadAuthTestContext() {
  vi.clearAllMocks();
  vi.resetModules();
  const { betterAuth: betterAuthFactory } = await import("better-auth");
  const { drizzleAdapter: drizzleAdapterFactory } =
    await import("@better-auth/drizzle-adapter");
  const { twoFactor: twoFactorFactory } = await import("better-auth/plugins");
  const { nextCookies: nextCookiesFactory } = await import("better-auth/next-js");
  const { getAuth } = await import("./auth");
  return { getAuth, betterAuthFactory, drizzleAdapterFactory, twoFactorFactory, nextCookiesFactory };
}

const cookieProtocolCases: Array<[string, boolean]> = [
  ["https://campushub.example.invalid", true],
  ["HTTPS://campushub.example.invalid", true],
  ["hTtPs://campushub.example.invalid", true],
  ["http://localhost:3000", false],
];

describe("CampusHub Better Auth configuration", () => {
  it("fails closed unless explicitly enabled and uses a narrow session configuration", async () => {
    const { getAuth, betterAuthFactory, drizzleAdapterFactory, twoFactorFactory, nextCookiesFactory } =
      await loadAuthTestContext();
    state.environment = {
      DATABASE_URL: "postgresql://offline:offline@localhost:5432/campushub_test",
      NODE_ENV: "production",
      CAMPUSHUB_AUTH_ENGINEERING_MODE: true,
      CAMPUSHUB_AUTH_URL: "https://campushub.example.invalid",
      CAMPUSHUB_AUTH_SECRET: "a".repeat(32),
    };
    expect(getAuth()).toBeNull();

    state.environment = {
      ...state.environment,
      NODE_ENV: "test",
      CAMPUSHUB_AUTH_ENGINEERING_MODE: false,
    };
    expect(getAuth()).toBeNull();
    expect(vi.mocked(betterAuthFactory)).not.toHaveBeenCalled();
    expect(vi.mocked(twoFactorFactory)).not.toHaveBeenCalled();
    expect(vi.mocked(nextCookiesFactory)).not.toHaveBeenCalled();

    state.environment = {
      ...state.environment,
      CAMPUSHUB_AUTH_ENGINEERING_MODE: true,
      CAMPUSHUB_AUTH_URL: "http://localhost:3000",
      CAMPUSHUB_AUTH_SECRET: "a".repeat(32),
    };
    expect(getAuth()).not.toBeNull();

    const options = vi.mocked(betterAuthFactory).mock.calls[0]?.[0];
    expect(options).toMatchObject({
      baseURL: "http://localhost:3000",
      basePath: "/api/auth",
      emailAndPassword: {
        enabled: true,
        disableSignUp: true,
        requireEmailVerification: false,
      },
      session: {
        expiresIn: 3600,
        disableSessionRefresh: true,
        cookieCache: { enabled: false },
      },
      databaseHooks: {
        session: { create: { before: expect.any(Function) } },
      },
      rateLimit: {
        enabled: true,
        storage: "memory",
        customRules: {
          "/sign-in/email": { window: 60, max: 5 },
        },
      },
      advanced: {
        ipAddress: { ipAddressHeaders: [] },
        cookiePrefix: "campushub-auth",
        useSecureCookies: false,
        defaultCookieAttributes: {
          httpOnly: true,
          sameSite: "lax",
          secure: false,
        },
      },
    });
    expect(options?.user).toBeUndefined();
    expect(vi.mocked(drizzleAdapterFactory)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(twoFactorFactory)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(twoFactorFactory)).toHaveBeenCalledWith({
      skipVerificationOnEnable: false,
      trustDeviceMaxAge: 0,
    });
    expect(vi.mocked(nextCookiesFactory)).toHaveBeenCalledTimes(1);
    expect(options?.plugins).toHaveLength(2);
    expect(options?.plugins?.[0]).toBe(vi.mocked(twoFactorFactory).mock.results[0]?.value);
    expect(options?.plugins?.[1]).toBe(vi.mocked(nextCookiesFactory).mock.results[0]?.value);
  });

  it.each(cookieProtocolCases)(
    "derives Better Auth Secure cookie flags from the parsed protocol for %s",
    async (baseURL, secure) => {
      const { getAuth, betterAuthFactory } = await loadAuthTestContext();
      state.environment = {
        DATABASE_URL: "postgresql://offline:offline@localhost:5432/campushub_test",
        NODE_ENV: "test",
        CAMPUSHUB_AUTH_ENGINEERING_MODE: true,
        CAMPUSHUB_AUTH_URL: baseURL,
        CAMPUSHUB_AUTH_SECRET: "a".repeat(32),
      };

      expect(getAuth()).not.toBeNull();
      expect(vi.mocked(betterAuthFactory)).toHaveBeenCalledTimes(1);
      const options = vi.mocked(betterAuthFactory).mock.calls[0]?.[0];
      expect(options?.baseURL).toBe(baseURL);
      expect(options?.advanced).toMatchObject({
        useSecureCookies: secure,
        defaultCookieAttributes: {
          httpOnly: true,
          sameSite: "lax",
          secure,
        },
      });
    },
  );
});

