import { describe, expect, it, vi } from "vitest";
vi.mock("@/server/auth/auth", () => ({ getAuth: () => null }));

import { localUniversityJoinFixture, readLocalUniversityJoinInput } from "./local-university-join";

const db = "campushub_join_delivery_0123456789abcdef";
const good = {
  NODE_ENV: "development",
  CAMPUSHUB_LOCAL_L1_JOIN: "1",
  CAMPUSHUB_AUTH_ENGINEERING_MODE: "true",
  CAMPUSHUB_AUTH_URL: "http://127.0.0.1:40123",
  DATABASE_URL: "postgresql://campushub_join_auth_0123456789abcdef:" + "1".repeat(64) + "@127.0.0.1:50123/" + db,
  CAMPUSHUB_LOCAL_L1_JOIN_DATABASE_URL: "postgresql://campushub_join_delivery:" + "2".repeat(64) + "@127.0.0.1:50123/" + db,
};

describe("Local university join fixture admission", () => {
  it("only accepts matched, separate, loopback fixture identities", () => {
    expect(localUniversityJoinFixture(good)?.database).toBe(db);
  });

  it.each([
    { NODE_ENV: "production" },
    { NODE_ENV: "test" },
    { CAMPUSHUB_LOCAL_L1_JOIN: undefined },
    { CAMPUSHUB_AUTH_ENGINEERING_MODE: "false" },
    { CAMPUSHUB_AUTH_URL: "https://127.0.0.1:40123" },
    { CAMPUSHUB_AUTH_URL: "http://0.0.0.0:40123" },
    { CAMPUSHUB_LOCAL_L1_JOIN_DATABASE_URL: good.CAMPUSHUB_LOCAL_L1_JOIN_DATABASE_URL.replace("50123", "55435") },
    { CAMPUSHUB_LOCAL_L1_JOIN_DATABASE_URL: good.CAMPUSHUB_LOCAL_L1_JOIN_DATABASE_URL.replace("50123", "50124") },
    { CAMPUSHUB_LOCAL_L1_JOIN_DATABASE_URL: good.CAMPUSHUB_LOCAL_L1_JOIN_DATABASE_URL.replace("127.0.0.1", "example.invalid") },
    { CAMPUSHUB_LOCAL_L1_JOIN_DATABASE_URL: good.CAMPUSHUB_LOCAL_L1_JOIN_DATABASE_URL.replace("campushub_join_delivery:", "postgres:") },
    { CAMPUSHUB_LOCAL_L1_JOIN_DATABASE_URL: good.CAMPUSHUB_LOCAL_L1_JOIN_DATABASE_URL.replace(db, "campushub") },
    { CAMPUSHUB_LOCAL_L1_JOIN_DATABASE_URL: good.CAMPUSHUB_LOCAL_L1_JOIN_DATABASE_URL + "?application_name=test" },
    { DATABASE_URL: good.DATABASE_URL.replace("50123", "40123") },
    { DATABASE_URL: good.DATABASE_URL.replace("1".repeat(64), "2".repeat(64)) },
  ])("rejects non-admitted configuration %#", (override) => {
    expect(localUniversityJoinFixture({ ...good, ...override })).toBeNull();
  });
});

function req(body: string, length?: string) {
  return new Request("http://localhost:40123/api/local/university-join", {
    method: "POST",
    headers: length === undefined ? undefined : { "Content-Length": length },
    body,
  });
}

describe("Local university join bounded input", () => {
  const code = "CAMPUS-AB".padEnd(31, "E");
  it("normalizes only the supported invitation shape", async () => {
    expect(await readLocalUniversityJoinInput(req(JSON.stringify({ action: "preview", code: " " + code.toLowerCase() + " " }))))
      .toEqual({ action: "preview", code });
  });
  it("accepts exactly the confirmation key and proof", async () => {
    const input = { action: "confirm", proof: "1".repeat(48) };
    expect(await readLocalUniversityJoinInput(req(JSON.stringify(input)))).toEqual(input);
  });
  it.each([
    ["tenant input", { action: "preview", code, tenant: "foreign" }],
    ["subject input", { action: "preview", code, subject: "different" }],
    ["assurance input", { action: "preview", code, assurance: "L3" }],
    ["invalid proof", { action: "confirm", proof: "prefix" }],
    ["wrong code", { action: "preview", code: "" }],
    ["array", ["preview", code]],
    ["null", null],
  ])("rejects %s", async (_label, input) => {
    expect(await readLocalUniversityJoinInput(req(JSON.stringify(input)))).toBeNull();
  });
  it("rejects malformed JSON and both declared and streamed excess", async () => {
    expect(await readLocalUniversityJoinInput(req("{"))).toBeNull();
    expect(await readLocalUniversityJoinInput(req("{}", "385"))).toBeNull();
    expect(await readLocalUniversityJoinInput(req(" ".repeat(385) + "{}", "1"))).toBeNull();
  });
});
