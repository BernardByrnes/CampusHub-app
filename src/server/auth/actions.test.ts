import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  events: [] as string[],
  tenantCookieWrites: [] as Array<{
    name: string;
    value: string;
    options: Record<string, unknown>;
  }>,
  authURL: "http://localhost:3000" as string | undefined,
  auth: null as unknown,
  selectionResult: {
    status: "READY",
    tenantSlug: "campus-a",
  } as unknown,
}));

vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "test" }),
  cookies: async () => ({
    set: (...args: [string, string, Record<string, unknown>]) => {
      const [name, value, options] = args;
      state.tenantCookieWrites.push({ name, value, options });
      state.events.push("set:" + String(options.httpOnly));
    },
    delete: () => {
      state.events.push("delete-tenant-hint");
    },
  }),
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    state.events.push("redirect:" + path);
    throw new Error("redirect:" + path);
  },
}));
vi.mock("@/server/auth/auth", () => ({
  getAuth: () => state.auth,
}));
vi.mock("@/server/config/env", () => ({
  getServerEnv: () => ({
    CAMPUSHUB_AUTH_URL: state.authURL,
  }),
}));
vi.mock("@/server/context/student-home-context", () => ({
  resolveStudentHomeContext: async () => state.selectionResult,
}));

import { selectUniversityAction, signOutAction } from "./actions";

describe("AUTH-01 server actions", () => {
  beforeEach(() => {
    state.events = [];
    state.tenantCookieWrites = [];
    state.authURL = "http://localhost:3000";
    state.auth = null;
    state.selectionResult = {
      status: "READY",
      tenantSlug: "campus-a",
    };
  });

  it("revokes the database session before clearing the selected Tenant hint", async () => {
    state.auth = {
      api: {
        signOut: async () => {
          state.events.push("revoke-session");
        },
      },
    };

    await expect(signOutAction()).rejects.toThrow("redirect:/sign-in");
    expect(state.events).toEqual([
      "revoke-session",
      "delete-tenant-hint",
      "redirect:/sign-in",
    ]);
  });

  it("retains the selected Tenant hint when session revocation fails", async () => {
    state.auth = {
      api: {
        signOut: async () => {
          state.events.push("revoke-session");
          throw new Error("database unavailable");
        },
      },
    };

    await expect(signOutAction()).rejects.toThrow("database unavailable");
    expect(state.events).toEqual(["revoke-session"]);
  });

  it.each([
    ["https://campushub.example.invalid", true],
    ["HTTPS://campushub.example.invalid", true],
    ["hTtPs://campushub.example.invalid", true],
    ["http://localhost:3000", false],
    [undefined, false],
  ] as Array<[string | undefined, boolean]>)(
    "passes parsed Secure cookie options for auth origin %s",
    async (authURL, secure) => {
      state.authURL = authURL;
      const formData = new FormData();
      formData.set("tenantSlug", "campus-a");

      await expect(selectUniversityAction(null, formData)).rejects.toThrow(
        "redirect:/",
      );
      expect(state.tenantCookieWrites).toEqual([
        {
          name: "campushub-selected-tenant",
          value: "campus-a",
          options: {
            httpOnly: true,
            sameSite: "lax",
            secure,
            path: "/",
            maxAge: 60 * 60,
          },
        },
      ]);
      expect(state.events).toEqual(["set:true", "redirect:/"]);
    },
  );

  it("uses the generic selection copy for missing and malformed choices", async () => {
    const missing = new FormData();
    const malformed = new FormData();
    malformed.set("tenantSlug", "Campus A");

    await expect(selectUniversityAction(null, missing)).resolves.toBe(
      "We couldn’t verify that university. Check the code and try again.",
    );
    await expect(selectUniversityAction(null, malformed)).resolves.toBe(
      "We couldn’t verify that university. Check the code and try again.",
    );
    expect(state.events).toEqual([]);
  });

  it("asks students to retry when university selection is unavailable without setting a cookie or redirecting", async () => {
    const unavailable = new FormData();
    unavailable.set("tenantSlug", "campus-b");
    state.selectionResult = { status: "UNAVAILABLE" };
    await expect(selectUniversityAction(null, unavailable)).resolves.toBe(
      "University selection is temporarily unavailable. Please try again in a moment.",
    );
    expect(state.events).toEqual([]);
    expect(state.tenantCookieWrites).toEqual([]);
  });

  it("confirms local proof selection only after authorized cookie write; denied selection never confirms", async()=>{
    const run="abcdef0123456789";
    const vars={NODE_ENV:"production",CAMPUSHUB_AUTH_ENGINEERING_MODE:"false",CAMPUSHUB_HOSTED_TEST_MODE:"local-proof",CAMPUSHUB_AUTH_URL:"https://127.0.0.1:41799",CAMPUSHUB_AUTH_SECRET:"a".repeat(64),DATABASE_URL:"postgresql://campushub_hosted_student_"+run+":"+"b".repeat(64)+"@127.0.0.1:57891/campushub_hosted_local_"+run+"_auth_test"};
    try {
      for(const [key,value] of Object.entries(vars))vi.stubEnv(key,value);
      state.authURL=vars.CAMPUSHUB_AUTH_URL;
      const choice=new FormData();choice.set("tenantSlug","campus-a");
      state.selectionResult={status:"DENIED"};
      expect(typeof await selectUniversityAction(null,choice)).toBe("string");
      expect(state.tenantCookieWrites).toEqual([]);
      state.selectionResult={status:"READY",tenantSlug:"campus-a"};
      expect(await selectUniversityAction(null,choice)).toEqual({localHostedSelectionConfirmed:true});
      expect(state.events).toEqual(["set:true"]);
      expect(state.tenantCookieWrites[0]?.options.secure).toBe(true);
    }finally{vi.unstubAllEnvs();}
  });

  it("sets the selected Tenant cookie only after the context resolver grants access", async () => {
    const denied = new FormData();
    denied.set("tenantSlug", "campus-b");
    state.selectionResult = { status: "DENIED" };

    await expect(selectUniversityAction(null, denied)).resolves.toBe(
      "We couldn’t verify that university. Check the code and try again.",
    );
    expect(state.events).toEqual([]);

    const authorized = new FormData();
    authorized.set("tenantSlug", "campus-a");
    state.selectionResult = { status: "READY", tenantSlug: "campus-a" };

    await expect(selectUniversityAction(null, authorized)).rejects.toThrow(
      "redirect:/",
    );
    expect(state.events).toEqual(["set:true", "redirect:/"]);
  });
});
