import { beforeEach, describe, expect, it, vi } from "vitest";

const AUTH_URL = "http://localhost:3000";
const FIXTURE_PASSWORD = "fixture-password-long-enough";

const state = vi.hoisted(() => ({
  environment: {
    DATABASE_URL: "postgresql://offline:offline@127.0.0.1:5432/campushub_auth_memory_test",
    NODE_ENV: "test" as const,
    CAMPUSHUB_AUTH_ENGINEERING_MODE: true,
    CAMPUSHUB_AUTH_URL: "http://localhost:3000",
    CAMPUSHUB_AUTH_SECRET: "offline-test-secret-".padEnd(32, "x"),
  },
  database: {} as Record<string, unknown[]>,
}));

vi.mock("@/server/config/env", () => ({
  getServerEnv: () => state.environment,
}));
vi.mock("@/server/db/client", () => ({ db: {} }));
vi.mock("@better-auth/drizzle-adapter", async () => {
  const memory = await vi.importActual<
    typeof import("better-auth/adapters/memory")
  >("better-auth/adapters/memory");

  return {
    drizzleAdapter: () => memory.memoryAdapter(state.database as never),
  };
});

type SignInBody = Readonly<{
  email: string;
  password: string;
  rememberMe?: boolean;
}>;

async function createAuthFixture() {
  vi.resetModules();
  state.database = {
    user: [],
    account: [],
    session: [],
    verification: [],
    twoFactor: [],
  };

  const { getAuth } = await import("./auth");
  const auth = getAuth();
  if (auth === null) {
    throw new Error("The isolated Auth fixture failed to initialize.");
  }

  const context = await auth.$context;
  const user = await context.internalAdapter.createUser(
    {
      name: "Auth Behavior Fixture",
      email: "auth-behavior@example.invalid",
      emailVerified: true,
      image: null,
    },
    { method: "test" },
  );
  const password = await context.password.hash(FIXTURE_PASSWORD);
  await context.internalAdapter.createAccount({
    userId: user.id,
    accountId: user.id,
    providerId: "credential",
    password,
  });

  return { auth, context, database: state.database };
}

function signInRequest(
  auth: { handler: (request: Request) => Promise<Response> },
  body: SignInBody,
  forwardedFor?: string,
): Promise<Response> {
  const headers = new Headers({
    "content-type": "application/json",
    origin: AUTH_URL,
  });
  if (forwardedFor !== undefined) {
    headers.set("x-forwarded-for", forwardedFor);
  }

  return auth.handler(
    new Request(AUTH_URL + "/api/auth/sign-in/email", {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
  );
}

function sessionCookiePair(response: Response, cookieName: string): string {
  const headers = response.headers as Headers & {
    getSetCookie?: () => string[];
  };
  const lines =
    headers.getSetCookie?.() ?? [response.headers.get("set-cookie") ?? ""];
  const pair = lines
    .map((line) => line.split(";")[0] ?? "")
    .find((cookie) => cookie.startsWith(cookieName + "="));

  if (!pair) {
    throw new Error("The Auth response did not include its session cookie.");
  }

  return pair;
}

describe("CampusHub real Auth handler behavior", () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  it("keeps the sign-in limit shared when forwarded headers rotate or are absent", async () => {
    const { auth } = await createAuthFixture();
    const forwardedHeaders = [
      "192.0.2.20",
      "192.0.2.21",
      undefined,
      "192.0.2.22",
      undefined,
      "192.0.2.23",
    ];
    const statuses: number[] = [];

    for (const forwardedFor of forwardedHeaders) {
      const response = await signInRequest(
        auth,
        {
          email: "auth-behavior@example.invalid",
          password: "incorrect-password",
          rememberMe: false,
        },
        forwardedFor,
      );
      statuses.push(response.status);
    }

    expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);

    const withoutForwardedHeader = await signInRequest(auth, {
      email: "auth-behavior@example.invalid",
      password: "incorrect-password",
      rememberMe: false,
    });
    expect(withoutForwardedHeader.status).toBe(429);
  }, 30000);

  it("caps real persisted sessions for every rememberMe value and rejects an expired cookie", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 61_000);
    const { auth, context, database } = await createAuthFixture();
    const variants: ReadonlyArray<SignInBody> = [
      {
        email: "auth-behavior@example.invalid",
        password: FIXTURE_PASSWORD,
        rememberMe: false,
      },
      {
        email: "auth-behavior@example.invalid",
        password: FIXTURE_PASSWORD,
        rememberMe: true,
      },
      {
        email: "auth-behavior@example.invalid",
        password: FIXTURE_PASSWORD,
      },
    ];
    const sessionRows = database.session as Array<Record<string, unknown>>;
    const signInResponses: Response[] = [];

    for (const body of variants) {
      const response = await signInRequest(auth, body);
      expect(response.status).toBe(200);
      signInResponses.push(response);

      const row = sessionRows.at(-1);
      expect(row).toBeDefined();
      const createdAt = new Date(row?.createdAt as string | number | Date);
      const expiresAt = new Date(row?.expiresAt as string | number | Date);
      const lifetime = expiresAt.getTime() - createdAt.getTime();

      expect(lifetime).toBeGreaterThan(0);
      expect(lifetime).toBeLessThanOrEqual(60 * 60 * 1000);
    }

    const expiredRow = sessionRows[0];
    expect(expiredRow).toBeDefined();
    const expiredToken = expiredRow?.token;
    if (typeof expiredToken !== "string") {
      throw new Error("The Auth adapter did not persist the session token.");
    }
    expiredRow.expiresAt = new Date(Date.now() - 1000);

    const firstSignIn = signInResponses[0];
    if (!firstSignIn) {
      throw new Error("The Auth fixture did not produce the nonremembered session.");
    }
    const cookiePair = sessionCookiePair(
      firstSignIn,
      context.authCookies.sessionToken.name,
    );
    const replay = await auth.handler(
      new Request(AUTH_URL + "/api/auth/get-session", {
        headers: { cookie: cookiePair },
      }),
    );

    expect(replay.status).toBe(200);
    await expect(replay.json()).resolves.toBeNull();
    const remainingSessions = database.session as Array<Record<string, unknown>>;
    expect(
      remainingSessions.some((row) => row.token === expiredToken),
    ).toBe(false);
  });
  it("keeps a normal local session intact for an untrusted Origin and accepts its own sign-out",async()=>{
    vi.useFakeTimers({toFake:["Date"]});
    vi.setSystemTime(Date.now()+122_000);
    const {auth,context,database}=await createAuthFixture();
    const login=await signInRequest(auth,{email:"auth-behavior@example.invalid",password:FIXTURE_PASSWORD});
    expect(login.status).toBe(200);
    const cookie=sessionCookiePair(login,context.authCookies.sessionToken.name);
    expect(database.session).toHaveLength(1);
    const request=(origin:string)=>auth.handler(new Request(AUTH_URL+"/api/auth/sign-out",{
      method:"POST",headers:{origin,cookie,"content-type":"application/json"},body:"{}",
    }));
    const denied=await request("https://untrusted-origin.example.invalid");
    expect(denied.status).toBe(403);
    expect(database.session).toHaveLength(1);
    const accepted=await request(AUTH_URL);
    expect(accepted.status).toBe(200);
    expect(database.session).toHaveLength(0);
  },30000);
});
