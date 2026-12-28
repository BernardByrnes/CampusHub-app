import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  auth: {} as unknown,
  handlerCalls: 0,
  response: null as Response | null,
  submittedBodies: [] as unknown[],
  throwHandler: false,
}));

vi.mock("@/server/auth/auth", () => ({
  getAuth: () => state.auth,
}));
vi.mock("better-auth/next-js", () => ({
  toNextJsHandler: () => ({
    POST: async (request:Request) => {
      state.handlerCalls += 1;
      state.submittedBodies.push(await request.json());
      if (state.throwHandler) throw Error("synthetic provider error with private fields");
      return state.response ?? Response.json({ user: { id: "synthetic-own-user" } });
    },
  }),
}));

import * as route from "./route";

describe("public Auth route allowlist", () => {
  beforeEach(() => {
    state.auth = {};
    state.handlerCalls = 0;
    state.response = null;
    state.throwHandler = false;
    state.submittedBodies = [];
  });

  it("exposes only POST and accepts controlled sign-in and blocks other provider routes", async () => {
    expect("GET" in route).toBe(false);

    const allowed = await route.POST(
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({email:"test@example.invalid",password:"synthetic-test-password"}),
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
      "/api/auth/two-factor/enable",
      "/api/auth/two-factor/disable",
      "/api/auth/two-factor/verify-backup-code",
    ]) {
      const blocked = await route.POST(
        new Request("http://localhost:3000" + pathname, { method: "POST" }),
      );
      expect(blocked.status).toBe(404);
      expect(blocked.headers.get("cache-control")).toContain("no-store");
    }

    expect(state.handlerCalls).toBe(1);
  });

  it("rejects invalid ordinary authentication input before the provider and forwards only the closed valid shape",async()=>{
    const url="http://localhost:3000/api/auth/sign-in/email";
    const post=(body:string,contentType="application/json",length?:string)=>route.POST(new Request(url,{method:"POST",
      headers:{"content-type":contentType,...(length?{"content-length":length}:{})},body}));
    const valid={email:"student@example.invalid",password:"fictional secure password",rememberMe:false};
    for(const invalid of [
      null,[],{}, {...valid,redirectTo:"https://example.invalid/"}, {...valid,rememberMe:"false"},
      {...valid,email:"not-an-email"}, {...valid,password:""}, {...valid,password:"x".repeat(257)}
    ])expect((await post(JSON.stringify(invalid))).status).toBe(400);
    expect((await post("{incomplete")).status).toBe(400);
    expect((await post(JSON.stringify(valid),"text/plain")).status).toBe(400);
    expect((await post(JSON.stringify(valid),"application/json","4097")).status).toBe(400);
    expect((await post(JSON.stringify({...valid,password:"x".repeat(5000)}))).status).toBe(400);
    expect(state.handlerCalls).toBe(0);
    expect((await post(JSON.stringify(valid))).status).toBe(200);
    expect(state.handlerCalls).toBe(1);
    expect(state.submittedBodies).toEqual([valid]);
  });
  it("allows only a six-digit code at the TOTP endpoint", async () => {
    const verify = (body: unknown) => route.POST(new Request(
      "http://localhost:3000/api/auth/two-factor/verify-totp",
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
    ));
    for (const body of [null, {}, { code: "12345" }, { code: "123456", trustDevice: true }, { code: 123456 }]) {
      expect((await verify(body)).status).toBe(400);
    }
    expect(state.handlerCalls).toBe(0);
    const allowed = await verify({ code: "123456" });
    expect(allowed.status).toBe(200);
    expect(allowed.headers.get("cache-control")).toContain("no-store");
    expect(state.handlerCalls).toBe(1);
  });

  function controlled(totp = false) {
    return route.POST(new Request("http://localhost:3000/api/auth/" + (totp ? "two-factor/verify-totp" : "sign-in/email"), {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify(totp ? { code: "123456" } : { email: "test@example.invalid", password: "synthetic-test-password" }),
    }));
  }

  it("minimizes both password and TOTP successful bodies and copies every exact cookie, not other upstream headers", async () => {
    const cookies = [
      "campushub-auth.session_token=synthetic; HttpOnly; SameSite=Lax; Path=/; Expires=Fri, 25 Dec 2026 14:00:00 GMT",
      "campushub-auth.two_factor=; Max-Age=0; HttpOnly; SameSite=Lax; Path=/",
    ];
    for (const totp of [false, true]) {
      const headers = new Headers({
        "content-type": "application/json", "cache-control": "public", "content-length": "999",
        "content-encoding": "gzip", location: "https://example.invalid/redirect",
        authorization: "Bearer synthetic-secret", "x-provider-token": "synthetic-secret",
      });
      cookies.forEach(cookie => headers.append("set-cookie", cookie));
      state.response = new Response(JSON.stringify({
        token: "synthetic-secret", session: { token: "synthetic-nested" }, redirect: true, url: "https://example.invalid/",
        user: { id: "synthetic-own-user", email: "test@example.invalid", name: "Synthetic Name", password: "synthetic-secret" },
      }), { status: 200, statusText: "Synthetic provider detail", headers });
      const result = await controlled(totp);
      expect(result.status).toBe(200);
      expect(await result.json()).toEqual({ user: { id: "synthetic-own-user" } });
      expect(result.headers.getSetCookie()).toEqual(cookies);
      expect(result.headers.get("cache-control")).toBe("private, no-store, max-age=0");
      expect(result.headers.get("content-type")).toContain("application/json");
      for (const key of ["content-length", "content-encoding", "location", "authorization", "x-provider-token"]) {
        expect(result.headers.has(key)).toBe(false);
      }
      expect(result.statusText).not.toBe("Synthetic provider detail");
    }
  });

  it("allows only a valid password TOTP challenge projection and preserves distinct challenge cookies", async () => {
    const cookies = [
      "campushub-auth.two_factor=synthetic; HttpOnly; SameSite=Lax; Path=/; Expires=Fri, 25 Dec 2026 14:00:00 GMT",
      "campushub-auth.session_token=; Max-Age=0; HttpOnly; Path=/",
    ];
    const challenge = () => {
      const headers = new Headers();
      cookies.forEach(cookie => headers.append("set-cookie", cookie));
      return Response.json({ twoFactorRedirect: true, twoFactorMethods: ["totp", "otp", "backup"], token: "synthetic-secret", user: { id: "synthetic-own-user" } }, { headers });
    };
    state.response = challenge();
    const result = await controlled();
    expect(await result.json()).toEqual({ twoFactorRedirect: true, twoFactorMethods: ["totp"] });
    expect(result.headers.getSetCookie()).toEqual(cookies);
    state.response = challenge();
    expect((await controlled(true)).status).toBe(502);
    state.response = Response.json({ twoFactorRedirect: true, twoFactorMethods: ["otp"], token: "synthetic-secret" });
    expect((await controlled()).status).toBe(502);
  });

  it("fails closed on unexpected successful provider payloads without forwarding body", async () => {
    for (const upstream of [Response.json(null), Response.json([]), Response.json({ token: "synthetic-secret" }),
      Response.json({ user: { id: " " }, token: "synthetic-secret" }),
      Response.json({ twoFactorRedirect: "true", user: { id: "synthetic-id" } }),
      new Response("synthetic-private-text", { headers: { "content-type": "text/plain" } }),
      new Response("{malformed", { headers: { "content-type": "application/json" } }),
      new Response(null, { status: 204 }), new Response(null, { status: 302, headers: { location: "https://example.invalid/" } })]) {
      state.response = upstream;
      const result = await controlled();
      expect(result.status).toBe(502);
      expect(await result.json()).toEqual({ message: "Authentication is unavailable" });
      expect(result.headers.has("location")).toBe(false);
    }
  });

  it("preserves valid error status and validated rate-limit header, never provider error details", async () => {
    for (const status of [400, 401, 403, 429, 500, 503]) {
      state.response = Response.json({ message: "synthetic provider private detail", token: "synthetic-secret", stack: "synthetic-stack" }, {
        status, headers: { "X-Retry-After": status === 429 ? "17" : "synthetic-secret", authorization: "Bearer synthetic-secret" },
      });
      const result = await controlled();
      expect(result.status).toBe(status);
      expect(await result.json()).toEqual({ message: status >= 500 ? "Authentication is unavailable" : "Authentication request failed" });
      expect(result.headers.get("x-retry-after")).toBe(status === 429 ? "17" : null);
      expect(result.headers.has("authorization")).toBe(false);
    }
    state.response = Response.json({ message: "synthetic-secret" }, { status: 429, headers: { "X-Retry-After": "not-a-number" } });
    expect((await controlled()).headers.has("x-retry-after")).toBe(false);
    state.throwHandler = true;
    state.response = null;
    const failed = await controlled();
    expect(failed.status).toBe(503);
    expect(await failed.json()).toEqual({ message: "Authentication is unavailable" });
  });

  it("returns unavailable when the engineering Auth gate is off", async () => {
    state.auth = null;
    const response = await route.POST(
      new Request("http://localhost:3000/api/auth/sign-in/email", {
        method: "POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({email:"test@example.invalid",password:"synthetic-test-password"}),
      }),
    );
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(state.handlerCalls).toBe(0);
  });
});

