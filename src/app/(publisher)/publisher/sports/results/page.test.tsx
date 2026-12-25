import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Route from "./page";
import type { ResultDraftEditorState } from "@/components/publisher/result-draft-form";

const fixtureId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const resultId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const target = "postgresql://127.0.0.1:55123/campushub_sports_0123456789abcdef_auth_test";
const state = vi.hoisted(() => ({ env: {} as Record<string, unknown>, tenant: "campus-a" as string | undefined,
  read: vi.fn(), save: vi.fn(), headers: new Headers() }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/headers", () => ({ headers: async () => state.headers,
  cookies: async () => ({ get: () => state.tenant ? { value: state.tenant } : undefined }) }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error("REDIRECT:" + url); } }));
vi.mock("@/server/config/env", () => ({ getServerEnv: () => state.env }));
vi.mock("@/server/auth/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("@/server/sports/publisher-result-drafts", () => ({
  readPublisherResultDrafts: state.read, savePublisherResultDraft: state.save,
}));
const common = { fixtureId, sportName: "Football", competitionName: "Synthetic League", homeTeamName: "Campus A Lions",
  awayTeamName: "Campus A Tigers", campusLabel: "Main campus", startsAt: new Date("2026-12-01T10:00:00Z") };
const createFixture = { ...common, kind: "create" as const };
const editFixture = { ...common, kind: "edit" as const, resultId, version: 2, homeScore: 0, awayScore: 1 };
const info = { tenantDisplayName: "Campus A University", tenantTimezone: "Africa/Kampala" };
const form = (edit = false) => {
  const data = new FormData(); data.append("homeScore", "0"); data.append("awayScore", "0");
  if (edit) data.append("expectedVersion", "2"); return data;
};
beforeEach(() => {
  state.env = { NODE_ENV: "development", CAMPUSHUB_AUTH_ENGINEERING_MODE: true,
    CAMPUSHUB_AUTH_URL: "http://127.0.0.1:3102", DATABASE_URL: target };
  state.tenant = "campus-a";
  vi.stubEnv("CAMPUSHUB_AUTH_TEST_INTEGRATION", "1");
  vi.stubEnv("CAMPUSHUB_AUTH_TEST_DATABASE_URL", target);
  state.read.mockReset().mockResolvedValue({ status: "LIST", ...info, items: [createFixture], nextAfterFixtureId: null });
  state.save.mockReset().mockResolvedValue({ outcome: "SAVED", id: resultId, version: 1 });
});
afterEach(() => vi.unstubAllEnvs());
const page = (params: Record<string, string | string[] | undefined> = {}) => Route({ searchParams: Promise.resolve(params) });
function findAction(node: unknown): ((previous: ResultDraftEditorState, data: FormData) => Promise<ResultDraftEditorState>) | undefined {
  if (Array.isArray(node)) { for (const child of node) { const action = findAction(child); if (action) return action; } return undefined; }
  if (node && typeof node === "object" && "props" in node) {
    const props = (node as ReactElement<{ action?: (previous: ResultDraftEditorState, data: FormData) => Promise<ResultDraftEditorState>; children?: unknown }>).props;
    return props.action ?? findAction(props.children);
  }
}
async function getAction(edit = false) {
  state.read.mockResolvedValue({ status: "FOUND", ...info, fixture: edit ? editFixture : createFixture });
  const action = findAction(await page(edit ? { draft: resultId } : { fixture: fixtureId }));
  if (!action) throw new Error("No draft action");
  return action;
}
describe("Sports Publisher completed Fixture score drafts (engineering only)", () => {
  it("renders only the currently selected eligible fixture and its create action", async () => {
    const html = renderToStaticMarkup(await page());
    expect(state.read).toHaveBeenCalledWith(state.headers, "campus-a", { kind: "list" });
    expect(html).toContain("Campus A University");
    expect(html).toContain("Campus A Lions");
    expect(html).toContain("Record score");
    expect(html).not.toContain(">Publish<");
  });
  it("renders a private 0 score editor with no publishing or fixture-state control", async () => {
    state.read.mockResolvedValue({ status: "FOUND", ...info, fixture: editFixture });
    const html = renderToStaticMarkup(await page({ draft: resultId }));
    expect(html).toContain("Home score"); expect(html).toContain("Away score");
    expect(html).toContain("Save draft"); expect(html).toContain('value="0"');
    expect(html).not.toContain(">Publish<");
  });
  it("binds server-derived create and edit IDs, exact version, signed headers and selected Tenant", async () => {
    const create = await getAction();
    await expect(create("idle",form())).rejects.toThrow("REDIRECT:/publisher/sports/results");
    expect(state.save).toHaveBeenCalledWith(state.headers,"campus-a",{kind:"create",fixtureId,homeScore:0,awayScore:0});
    const edit = await getAction(true);
    await expect(edit("idle",form(true))).rejects.toThrow("REDIRECT:/publisher/sports/results");
    expect(state.save).toHaveBeenLastCalledWith(state.headers,"campus-a",{kind:"edit",resultId,expectedVersion:2,homeScore:0,awayScore:0});
  });
  it("rejects switched Tenant after rendering, not a second-campus write", async () => {
    const action = await getAction(true); state.tenant = "campus-b";
    await expect(action("idle",form(true))).rejects.toThrow("REDIRECT:/publisher/sports/results");
    expect(state.save).not.toHaveBeenCalled();
  });
  it.each([
    { NODE_ENV: "production" }, { CAMPUSHUB_AUTH_ENGINEERING_MODE: false },
    { DATABASE_URL: "postgresql://127.0.0.1:55435/campushub_auth_test" },
    { DATABASE_URL: "postgresql://127.0.0.1:5432/campushub_sports_0123456789abcdef_auth_test" },
    { DATABASE_URL: "postgresql://127.0.0.1:55123/campushub_sports_auth_test" }, { CAMPUSHUB_AUTH_URL: "https://example.invalid" },
    { DATABASE_MIGRATION_URL: "postgresql://127.0.0.1/other" },
  ])("denies non-Sports test environment before read: %j", async overrides => {
    Object.assign(state.env, overrides);
    if (overrides.DATABASE_URL) vi.stubEnv("CAMPUSHUB_AUTH_TEST_DATABASE_URL", overrides.DATABASE_URL);
    expect(renderToStaticMarkup(await page())).toContain("Result management unavailable");
    expect(state.read).not.toHaveBeenCalled();
  });
  it("requires current integration flag, matching test DSN and valid selected university", async () => {
    vi.stubEnv("CAMPUSHUB_AUTH_TEST_INTEGRATION","0"); await page(); vi.stubEnv("CAMPUSHUB_AUTH_TEST_INTEGRATION","1");
    vi.stubEnv("CAMPUSHUB_AUTH_TEST_DATABASE_URL","postgresql://127.0.0.1/other"); await page();
    vi.stubEnv("CAMPUSHUB_AUTH_TEST_DATABASE_URL",target); state.tenant=undefined; await page();
    expect(state.read).not.toHaveBeenCalled();
  });
  it.each(["DENIED","NOT_FOUND"])("does not render foreign or unavailable detail: %s", async status => {
    state.read.mockResolvedValue({status});
    expect(renderToStaticMarkup(await page({draft:resultId}))).toContain("Result management unavailable");
  });
  it("rebinds exact server response to requested editor ID and rejects inconsistent response", async () => {
    state.read.mockResolvedValue({status:"FOUND",...info,fixture:createFixture});
    expect(renderToStaticMarkup(await page({draft:resultId}))).toContain("Result management unavailable");
  });
  it.each(["", "-1", "1.5", "2e1", "2147483648", "00", " ", "NaN"])("rejects invalid score %s",async score => {
    const action=await getAction();
    const data=form();data.set("homeScore",score);
    expect(await action("idle",data)).toBe("invalid"); expect(state.save).not.toHaveBeenCalled();
  });
  it.each(["tenantId","identitySubjectId","fixtureId","resultId","publish","lifecycle","homeScore"])("rejects injected or duplicate field %s",async key => {
    const action=await getAction();const data=form();data.append(key,"1");
    expect(await action("idle",data)).toBe("invalid");expect(state.save).not.toHaveBeenCalled();
  });
  it("rejects stale version, maps collision and failure safely and redirects on lost authority",async () => {
    const action=await getAction(true);
    const stale=form(true);stale.set("expectedVersion","1");
    expect(await action("idle",stale)).toBe("conflict");expect(state.save).not.toHaveBeenCalled();
    state.save.mockResolvedValue({outcome:"DENIED",code:"VERSION_CONFLICT"});expect(await action("idle",form(true))).toBe("conflict");
    state.save.mockResolvedValue({outcome:"DENIED",code:"INVALID_STATE"});expect(await action("idle",form(true))).toBe("conflict");
    state.save.mockResolvedValue({outcome:"DENIED",code:"PERSISTENCE_FAILED"});expect(await action("idle",form(true))).toBe("failed");
    state.save.mockResolvedValue({outcome:"DENIED",code:"PERMISSION_DENIED"});
    await expect(action("idle",form(true))).rejects.toThrow("REDIRECT:/publisher/sports/results");
  });
  it("denies action if engineering mode or isolated target changed after render",async () => {
    const action=await getAction();
    state.env.NODE_ENV="production";
    await expect(action("idle",form())).rejects.toThrow("REDIRECT:/publisher/sports/results");
    expect(state.save).not.toHaveBeenCalled();
  });
  it.each([{fixture:["x"]},{fixture:fixtureId,draft:resultId},{after:"bad"},{tenant:"campus-b"},{publish:"1"}])("denies unexpected query without read: %j", async params => {
    const html=renderToStaticMarkup(await page(params));
    expect(html).toContain("Result management unavailable"); expect(state.read).not.toHaveBeenCalled();
  });
});
