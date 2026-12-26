import { afterEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(()=>({ execute: vi.fn() }));
vi.mock("@/server/db/client", () => ({ db: { execute: h.execute } }));
import { latchLocalMfaUnavailable, localMfaFixture, serializeLocalMfa } from "./local-mfa-fixture";

const actors = [
  { id: "00000000-1111-2222-3333-444444444444", email: "mfa-10000000-1111-2222-3333-444444444444@example.invalid", kind: "student" },
  { id: "10000000-1111-2222-3333-444444444444", email: "mfa-20000000-1111-2222-3333-444444444444@example.invalid", kind: "staff" },
];
const database = "campushub_mfa_delivery_0123456789abcdef";
const role = "campushub_mfa_auth_0123456789abcdef";
const fixture = {
  NODE_ENV: "development",
  CAMPUSHUB_LOCAL_MFA: "1",
  CAMPUSHUB_AUTH_ENGINEERING_MODE: "true",
  CAMPUSHUB_AUTH_URL: "http://127.0.0.1:40123",
  DATABASE_URL: "postgresql://" + role + ":" + "a".repeat(64) + "@127.0.0.1:50123/" + database,
  CAMPUSHUB_LOCAL_MFA_ACTORS: JSON.stringify(actors),
};

const root = globalThis as typeof globalThis & { campusHubLocalMfaQueue?: Promise<void>; campusHubLocalMfaBlocked?: boolean };
afterEach(() => {
  vi.unstubAllEnvs();
  h.execute.mockReset();
  delete root.campusHubLocalMfaBlocked;
  delete root.campusHubLocalMfaQueue;
});
function useFixture() {
  for (const [key,value] of Object.entries(fixture)) vi.stubEnv(key,value);
  h.execute.mockImplementation(async () => {
    const i = h.execute.mock.calls.length;
    return i % 2 === 1 ? { rows:[{name:database,role,login:role}] } : {
      rows:actors.map(a=>({id:a.id,email:a.email,email_verified:true})),
    };
  });
}

describe("Local account-security fixture contract", () => {
  it("admits only the exact isolated identifiers and two fictional identities", () => {
    expect(localMfaFixture(fixture)?.actors).toEqual(actors);
  });
  it.each([
    { NODE_ENV: "production" },
    { NODE_ENV: "test" },
    { CAMPUSHUB_LOCAL_MFA: undefined },
    { CAMPUSHUB_AUTH_ENGINEERING_MODE: "false" },
    { CAMPUSHUB_AUTH_URL: "http://0.0.0.0:40123" },
    { DATABASE_URL: fixture.DATABASE_URL.replace(role,"postgres") },
    { DATABASE_URL: fixture.DATABASE_URL.replace("50123","55435") },
    { DATABASE_URL: fixture.DATABASE_URL.replace(database,"campushub") },
    { CAMPUSHUB_LOCAL_MFA_ACTORS: JSON.stringify([actors[0],actors[0]]) },
    { CAMPUSHUB_LOCAL_MFA_ACTORS: JSON.stringify([actors[0],{...actors[1],email:"real@example.com"}]) },
  ])("rejects non-admitted configuration %#", override => {
    expect(localMfaFixture({...fixture,...override})).toBeNull();
  });
  it("keeps baseline work unchanged when fixture is not explicitly enabled", async () => {
    await expect(serializeLocalMfa(async () => "baseline")).resolves.toBe("baseline");
    expect(h.execute).not.toHaveBeenCalled();
  });
  it("rejects invalid explicit fixture flag instead of falling back", async () => {
    vi.stubEnv("CAMPUSHUB_LOCAL_MFA","1");
    const work = vi.fn();
    await expect(serializeLocalMfa(work)).rejects.toThrow("Local authentication unavailable");
    expect(work).not.toHaveBeenCalled();
  });
  it("requires actual in-queue database/login/roster proof", async () => {
    useFixture();
    h.execute.mockResolvedValueOnce({rows:[{name:"wrong-database",role,login:role}]});
    const work=vi.fn();
    await expect(serializeLocalMfa(work)).rejects.toThrow("Local authentication unavailable");
    expect(work).not.toHaveBeenCalled();
  });
  it("serializes operations and refuses all later queued mutation after the exact latch", async () => {
    useFixture();
    const order:string[]=[];
    let release=()=>{};
    const wait=new Promise<void>(resolve=>{release=resolve;});
    let entered=()=>{};
    const firstIn=new Promise<void>(resolve=>{entered=resolve;});
    const first=serializeLocalMfa(async()=>{order.push("first");entered();await wait;latchLocalMfaUnavailable();order.push("finish");});
    const second=serializeLocalMfa(async()=>{order.push("second");});
    const denied=expect(second).rejects.toThrow("Local authentication unavailable");
    await firstIn;
    expect(order).toEqual(["first"]);
    release();
    await first;
    await denied;
    expect(order).toEqual(["first","finish"]);
  });
});
