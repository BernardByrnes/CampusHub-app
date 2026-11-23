import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  auth: {} as unknown,
  handlerCalls: 0,
}));

vi.mock("@/server/auth/auth", () => ({
  getAuth: () => state.auth,
}));
vi.mock("better-auth/next-js", () => ({
  toNextJsHandler: () => ({
    POST: async () => {
      state.handlerCalls += 1;
      return Response.json({ ok: true });
    },
  }),
}));

import * as route from "./route";

describe("public Auth route allowlist", () => {
  beforeEach(() => {
    state.auth = {};
    state.handlerCalls = 0;
  });

  it("exposes only POST and accepts only the email sign-in path", async () => {
    expect("GET" in route).toBe(false);

    const allowed = await route.POST(
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
      }),
    );
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get("cache-control")).toBe(
      "private, no-store, max-age=0",
    );

    for (const pathname of [
      "/api/auth/sign-up/email",
      "/api/auth/get-session",
      "/api/auth/sign-out",
      "/api/auth/request-password-reset",
      "/api/auth/sign-in/social",
    ]) {
      const blocked = await route.POST(
        new Request("http://localhost:3000" + pathname, { method: "POST" }),
      );
      expect(blocked.status).toBe(404);
      expect(blocked.headers.get("cache-control")).toContain("no-store");
    }

    expect(state.handlerCalls).toBe(1);
  });

  it("returns unavailable when the engineering Auth gate is off", async () => {
    state.auth = null;
    const response = await route.POST(
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",
      }),
    );
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(state.handlerCalls).toBe(0);
  });
});

