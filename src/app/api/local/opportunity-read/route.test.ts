import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const state = vi.hoisted(() => ({ origin: null as string | null, read: vi.fn() }));
vi.mock("@/server/opportunities/local-hosted-opportunity-mode", () => ({ localHostedOpportunityOrigin: () => state.origin }));
vi.mock("@/server/opportunities/read-student-opportunities", () => ({ readStudentOpportunities: state.read }));

const origin = "https://127.0.0.1:34699";
const tenant = "hosted-alpha-0123456789abcdef";
const requestBody = { tenant, type: "scholarship", keyword: "fictional award", afterId: null };
const make = (body: unknown = requestBody, overrides: Record<string,string> = {}) =>
  new Request(origin + "/api/local/opportunity-read", {
    method: "POST", body: JSON.stringify(body),
    headers: { origin, host: "127.0.0.1:34699", "content-type": "application/json", ...overrides },
  });

describe("read-only Opportunity search route", () => {
  beforeEach(() => { state.read.mockReset(); state.origin = origin; });
  it("does not read at all outside the exact local proof", async () => {
    state.origin = null;
    const response = await POST(make());
    expect(response.status).toBe(404);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(state.read).not.toHaveBeenCalled();
  });
  it.each([["origin","https://different.example.invalid"], ["host","localhost:34699"], ["content-type","text/plain"]])(
    "requires the exact origin, host and JSON request (%s)", async (name,value) => {
      expect((await POST(make(requestBody, {[name]:value}))).status).toBe(403);
      expect(state.read).not.toHaveBeenCalled();
    });
  it.each([
    { ...requestBody, tenant: "invalid tenant" }, { ...requestBody, keyword: " " },
    { ...requestBody, keyword: "word ".repeat(250) }, { ...requestBody, type: ["internship"] },
    { ...requestBody, afterId: "not-a-uuid" }, { ...requestBody, membershipId: "not part of the read" },
  ])("rejects inputs that do not fit the constrained request", async input => {
    expect((await POST(make(input))).status).toBe(400);
    expect(state.read).not.toHaveBeenCalled();
  });
  it("binds normalized POST text and no other input to the fresh authorizer, with private output", async () => {
    state.read.mockResolvedValue({ status: "COLLECTION", hostedReadOnly: true, opportunities: [], complete: true, pagination: { nextAfterId: null }, tenantSlug: tenant, secret: "not selected" });
    const reply = await POST(make({ ...requestBody, keyword: " Fictional  Award " }));
    expect(state.read).toHaveBeenCalledExactlyOnceWith({ expectedTenantSlug: tenant, page: { afterId: null, type: "scholarship", keyword: "fictional award" } });
    expect(reply.status).toBe(200);
    expect(reply.headers.get("cache-control")).toContain("no-store");
    expect(await reply.json()).toEqual({ opportunities: [], complete: true, nextAfterId: null });
  });
  it.each([{ status: "AUTH_REQUIRED" }, { status: "DENIED" }, { status: "COLLECTION" }])("does not return any data without a confirmed staged reader", async value => {
    state.read.mockResolvedValue({ ...value, opportunities: [{ title: "Never returned" }] });
    const reply = await POST(make());
    expect(reply.status).toBe(403);
    expect(await reply.text()).not.toContain("Never returned");
  });
  it("gives a neutral outcome for an expired/wrong filter cursor", async () => {
    state.read.mockResolvedValue({ status: "INVALID_PAGE", tenantSlug: tenant });
    const reply = await POST(make());
    expect(reply.status).toBe(409);
    expect(await reply.text()).not.toContain(tenant);
  });
});
