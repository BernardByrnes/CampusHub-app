import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Route from "./page";
import type { OpportunityEditorState } from "@/components/publisher/opportunity-draft-form";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const target = "postgresql://127.0.0.1:55435/campushub_auth_test";
const state = vi.hoisted(() => ({
  env: {} as Record<string, unknown>, tenant: "campus-a" as string | undefined,
  read: vi.fn(), save: vi.fn(), headers: new Headers(),
}));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/headers", () => ({
  headers: async () => state.headers,
  cookies: async () => ({ get: () => state.tenant ? { value: state.tenant } : undefined }),
}));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error("REDIRECT:" + url); } }));
vi.mock("@/server/config/env", () => ({ getServerEnv: () => state.env }));
vi.mock("@/server/opportunities/publisher-opportunity-drafts", () => ({
  readPublisherOpportunityDrafts: state.read, savePublisherOpportunityDraft: state.save,
}));
const draft = {
  type: "internship", title: "Synthetic placement", providerName: "Synthetic provider",
  description: "Private draft description", eligibility: "Students", applicationMethod: "Online",
  applicationUrl: "https://example.invalid/apply", deadline: new Date("2027-01-02T12:34:56.789Z"),
  visibility: "MEMBERS", audienceMode: "entire_tenant", audienceGroups: [],
};
const form = (edit = false) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(draft)) {
    if (!["visibility", "audienceMode", "audienceGroups"].includes(key)) data.append(key, value instanceof Date ? value.toISOString().slice(0, -1) : String(value));
  }
  if (edit) data.append("expectedVersion", "2");
  return data;
};
beforeEach(() => {
  state.env = { NODE_ENV: "development", CAMPUSHUB_AUTH_ENGINEERING_MODE: true,
    CAMPUSHUB_AUTH_URL: "http://localhost:3100", DATABASE_URL: target };
  state.tenant = "campus-a";
  vi.stubEnv("CAMPUSHUB_AUTH_TEST_INTEGRATION", "1");
  vi.stubEnv("CAMPUSHUB_AUTH_TEST_DATABASE_URL", target);
  state.read.mockReset().mockResolvedValue({ status: "LIST", drafts: [], nextAfterId: null });
  state.save.mockReset().mockResolvedValue({ outcome: "SAVED", id, version: 3 });
});
afterEach(() => vi.unstubAllEnvs());
const page = (params: Record<string, string | string[] | undefined> = {}) => Route({ searchParams: Promise.resolve(params) });
async function getAction(edit = false) {
  if (edit) state.read.mockResolvedValue({ status: "FOUND", id, version: 2, draft });
  const rendered = await page(edit ? { draft: id } : { create: "1" });
  const children = rendered.props.children as ReactElement<{ action: (previous: OpportunityEditorState, data: FormData) => Promise<OpportunityEditorState> }>[];
  return children[1]!.props.action;
}
describe("publisher opportunity engineering route", () => {
  it.each([
    { NODE_ENV: "production" }, { CAMPUSHUB_AUTH_ENGINEERING_MODE: false },
    { DATABASE_URL: "postgresql://127.0.0.1:55435/campushub" },
    { CAMPUSHUB_AUTH_URL: "https://example.invalid" }, { DATABASE_MIGRATION_URL: "postgresql://localhost/other" },
  ])("fails closed before read for %j", async override => {
    Object.assign(state.env, override);
    expect(renderToStaticMarkup(await page())).toContain("Opportunity management unavailable");
    expect(state.read).not.toHaveBeenCalled();
  });
  it("requires the integration opt-in and selected Tenant", async () => {
    vi.stubEnv("CAMPUSHUB_AUTH_TEST_INTEGRATION", "0");
    await page(); vi.stubEnv("CAMPUSHUB_AUTH_TEST_INTEGRATION", "1");
    state.tenant = undefined; await page();
    expect(state.read).not.toHaveBeenCalled();
  });
  it.each([{ create: ["1"] }, { draft: "bad" }, { after: "bad" }, { create: "1", draft: id }, { draft: id, after: id }])("rejects ambiguous or invalid query %j", async params => {
    expect(renderToStaticMarkup(await page(params))).toContain("Opportunity management unavailable");
    expect(state.read).not.toHaveBeenCalled();
  });
  it.each(["DENIED", "NOT_FOUND"])("never renders create or detail without authority: %s", async status => {
    state.read.mockResolvedValue({ status });
    expect(renderToStaticMarkup(await page({ create: "1" }))).toContain("Opportunity management unavailable");
    expect(renderToStaticMarkup(await page({ draft: id }))).toContain("Opportunity management unavailable");
  });
  it("renders a scoped list and older-page navigation without private descriptions", async () => {
    state.read.mockResolvedValue({ status: "LIST", drafts: [{ id, title: draft.title, type: draft.type, version: 2 }], nextAfterId: id });
    const html = renderToStaticMarkup(await page({ after: id }));
    expect(state.read).toHaveBeenCalledWith(state.headers, "campus-a", undefined, id);
    expect(html).toContain("New opportunity");
    expect(html).toContain(draft.title);
    expect(html).toContain("Latest drafts");
    expect(html).toContain("Older drafts");
    expect(html).not.toContain(draft.description);
  });
  it("renders accessible creation and editing controls without publish action", async () => {
    const html = renderToStaticMarkup(await page({ create: "1" }));
    expect(html).toContain("Application deadline (UTC)");
    expect(html).toContain("Save draft");
    expect(html).not.toContain(">Publish<");
    state.read.mockResolvedValue({ status: "FOUND", id, version: 2, draft });
    const edited = renderToStaticMarkup(await page({ draft: id }));
    expect(edited).toContain(draft.title);
    expect(edited).toContain("2027-01-02T12:34:56.789");
  });
  it("binds create and edit to current headers and the server-selected Tenant and target", async () => {
    let action = await getAction();
    await expect(action("idle", form())).rejects.toThrow("REDIRECT:/publisher/opportunities");
    const input = { ...draft, deadline: new Date("2027-01-02T12:34:56.789Z") };
    expect(state.save).toHaveBeenCalledWith(state.headers, "campus-a", { kind: "create" }, input);
    action = await getAction(true);
    await expect(action("idle", form(true))).rejects.toThrow("REDIRECT:/publisher/opportunities");
    expect(state.save).toHaveBeenLastCalledWith(state.headers, "campus-a", { kind: "edit", opportunityId: id, expectedVersion: 2 }, input);
  });
  it("rejects tenant change and production activation after rendering", async () => {
    const action = await getAction(true);
    state.tenant = "campus-b";
    await expect(action("idle", form(true))).rejects.toThrow("REDIRECT:/publisher/opportunities");
    state.tenant = "campus-a"; state.env.NODE_ENV = "production";
    await expect(action("idle", form(true))).rejects.toThrow("REDIRECT:/publisher/opportunities");
    expect(state.save).not.toHaveBeenCalled();
  });
  it.each(["tenantId", "membershipId", "visibility", "audienceMode", "publishAt", "opportunityId", "title"])("rejects injected or duplicate %s", async key => {
    const action = await getAction();
    const data = form(); data.append(key, "forged");
    expect(await action("idle", data)).toBe("invalid");
    expect(state.save).not.toHaveBeenCalled();
  });
  it.each(["2027-02-30T12:00", "2027-01-02T24:00", "2027-01-02T12:00Z", "2027-01-02T12:00+03:00"])("rejects invalid or offset deadline %s", async deadline => {
    const action = await getAction();
    const data = form(); data.set("deadline", deadline);
    expect(await action("idle", data)).toBe("invalid");
    expect(state.save).not.toHaveBeenCalled();
  });
  it("rejects stale submitted version and maps gateway not-ready without losing form", async () => {
    const action = await getAction(true);
    const stale = form(true); stale.set("expectedVersion", "1");
    expect(await action("idle", stale)).toBe("conflict");
    expect(state.save).not.toHaveBeenCalled();
    state.save.mockResolvedValue({ outcome: "DENIED", code: "NOT_READY" });
    expect(await action("idle", form(true))).toBe("conflict");
    state.save.mockResolvedValue({ outcome: "DENIED", code: "PERSISTENCE_FAILED" });
    expect(await action("idle", form(true))).toBe("failed");
    state.save.mockResolvedValue({ outcome: "DENIED", code: "PERMISSION_DENIED" });
    await expect(action("idle", form(true))).rejects.toThrow("REDIRECT:/publisher/opportunities");
  });
});
