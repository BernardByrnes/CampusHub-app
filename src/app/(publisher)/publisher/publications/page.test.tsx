import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PublicationManagementPage } from "@/components/publisher/publication-management-page";
import type { Publication } from "@/domain/content/publication";
import PublisherPublicationsRoute from "./page";
import type { DraftEditorState } from "@/components/publisher/publication-draft-form";

const target = "postgresql://localhost:55435/campushub_auth_test";
const state = vi.hoisted(() => ({
  env: {} as Record<string, unknown>,
  selectedTenant: "test-campus" as string | undefined,
  read: vi.fn(),
  save: vi.fn(),
  headers: new Headers(),
  fixture: vi.fn(), publisher: vi.fn(), reuse: vi.fn(),
}));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/headers", () => ({
  headers: async () => state.headers,
  cookies: async () => ({ get: () => state.selectedTenant ? { value: state.selectedTenant } : undefined }),
}));
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error("REDIRECT:" + url); } }));
vi.mock("@/server/config/env", () => ({ getServerEnv: () => state.env }));
vi.mock("@/server/auth/actions", () => ({ signOutAction: vi.fn(async () => undefined) }));
vi.mock("@/server/publications/read-ordinary-publication-drafts", () => ({ readOrdinaryPublicationDrafts: state.read }));
vi.mock("@/server/publications/save-ordinary-publication-draft", () => ({ saveOrdinaryPublicationDraft: state.save }));
vi.mock("@/server/publications/local-publication-fixture",()=>({localPublicationFixture:state.fixture}));
vi.mock("@/server/publications/local-publication-publishing",()=>({
  getLocalPublicationPublisher:state.publisher,readLocalReusablePublicationDraft:state.reuse,
}));

const tenantDisplayName = "Synthetic Verified University & Campus";
const draft: Publication = {
  id: "00000000-0000-4000-8000-000000000011",
  tenantId: "00000000-0000-4000-8000-000000000001",
  title: "Library opening hours", body: "Synthetic body", type: "notice",
  version: 1, authorOfficeLabel: "Synthetic Office", priority: "standard",
  visibility: "MEMBERS", audienceMode: "entire_tenant", lifecycle: "draft",
  publishAt: null, expiresAt: null, createdAt: new Date(), updatedAt: new Date(),
};

beforeEach(() => {
  state.env = { NODE_ENV: "development", CAMPUSHUB_AUTH_ENGINEERING_MODE: true,
    CAMPUSHUB_AUTH_URL: "http://localhost:3100", DATABASE_URL: target };
  vi.stubEnv("CAMPUSHUB_AUTH_TEST_INTEGRATION", "1");
  vi.stubEnv("CAMPUSHUB_AUTH_TEST_DATABASE_URL", target);
  state.selectedTenant = "test-campus";
  state.read.mockReset().mockResolvedValue({ status: "LIST", tenantDisplayName, drafts: [], nextAfterId: null });
  state.save.mockReset().mockResolvedValue({ outcome: "UPDATED", publication: draft });
  state.fixture.mockReset().mockReturnValue(null);
  state.publisher.mockReset().mockResolvedValue(null);
  state.reuse.mockReset().mockResolvedValue(null);
});
afterEach(() => vi.unstubAllEnvs());

describe("isolated ordinary Publisher route", () => {
  it.each([
    { NODE_ENV: "production" },
    { CAMPUSHUB_AUTH_ENGINEERING_MODE: false },
    { DATABASE_URL: "postgresql://localhost:55435/campushub" },
    { CAMPUSHUB_AUTH_URL: "https://example.invalid" },
  ])("denies nonengineering configuration before reading drafts: %j", async override => {
    Object.assign(state.env, override);
    expect(renderToStaticMarkup(await PublisherPublicationsRoute({}))).toContain("Publications unavailable");
    expect(state.read).not.toHaveBeenCalled();
  });
  it("requires explicit isolated integration opt-in", async () => {
    vi.stubEnv("CAMPUSHUB_AUTH_TEST_INTEGRATION", "0");
    expect(renderToStaticMarkup(await PublisherPublicationsRoute({}))).toContain("Publications unavailable");
    expect(state.read).not.toHaveBeenCalled();
  });
  it("requires selected Tenant and valid draft identifier", async () => {
    state.selectedTenant = undefined;
    await PublisherPublicationsRoute({});
    state.selectedTenant = "test-campus";
    await PublisherPublicationsRoute({ searchParams: Promise.resolve({ draft: ["a", "b"] }) });
    expect(state.read).not.toHaveBeenCalled();
  });
  it("renders authorized list with links and explicit cap, not body", async () => {
    const { body: _body, ...summary } = draft;
    void _body;
    state.read.mockResolvedValue({ status: "LIST", tenantDisplayName, drafts: [summary], nextAfterId: draft.id });
    const html = renderToStaticMarkup(await PublisherPublicationsRoute({}));
    expect(state.read).toHaveBeenCalledWith(state.headers, "test-campus", undefined, undefined);
    expect(html).toContain(draft.title);
    expect(html).toContain("Edit draft");
    expect(html).toContain("Find listed drafts");
    expect(html).toContain("Search this page only");
    expect(html).toContain("1 of 1 listed items");
    expect(html).toContain("Older drafts");
    expect(html).toContain(`after=${draft.id}`);
    expect(html).not.toContain(draft.body);
  });

  it("offers an independent search for already authorized published headings without publishing or retracting", () => {
    const published = [{ id: draft.id, title: "Published fixture news", version: 3, authorOfficeLabel: "Fictional office" }];
    const html = renderToStaticMarkup(<PublicationManagementPage tenantDisplayName={tenantDisplayName} drafts={[]} nextAfterId={null} isOlderPage={false} published={published} />);
    expect(html).toContain("Find listed publications");
    expect(html).toContain("Published fixture news");
    expect(html).toContain("Correct publication");
    expect(html).not.toContain("Find listed drafts");
    expect(html).not.toContain("Review retraction");
    const admitted=renderToStaticMarkup(<PublicationManagementPage tenantDisplayName={tenantDisplayName} drafts={[]} nextAfterId={null} isOlderPage={false} published={published} retractEnabled />);
    expect(admitted).toContain("Review retraction");
    expect(admitted).toContain("retract="+draft.id);
  });
  it("renders the current verified university and direct session escape on the authorized list and editor", async () => {
    const list = renderToStaticMarkup(await PublisherPublicationsRoute({}));
    expect(list).toContain("Synthetic Verified University &amp; Campus");
    expect(list).toContain("Switch university");
    expect(list).toContain('href="/select-university"');
    expect(list).toContain("Sign out");
    expect(list).not.toContain("Foreign Campus");
    state.read.mockResolvedValue({ status: "FOUND", tenantDisplayName, draft });
    const editor = renderToStaticMarkup(await PublisherPublicationsRoute({ searchParams: Promise.resolve({ draft: draft.id }) }));
    expect(editor).toContain("Synthetic Verified University &amp; Campus");
    expect(editor).toContain("Switch university");
    expect(editor).toContain("Sign out");
    expect(editor).toContain("Back to publications");
    expect((editor.match(/<form/g) ?? []).length).toBe(2);
    state.read.mockResolvedValue({ status: "DENIED", tenantDisplayName: "Foreign Campus" });
    const denied = renderToStaticMarkup(await PublisherPublicationsRoute({}));
    expect(denied).not.toContain("Foreign Campus");
    expect(denied).not.toContain("Switch university");
    expect(denied).not.toContain("Sign out");
  });
  it("passes only a valid older-page identifier and links back to latest", async () => {
    const html = renderToStaticMarkup(await PublisherPublicationsRoute({ searchParams: Promise.resolve({ after: draft.id }) }));
    expect(state.read).toHaveBeenCalledWith(state.headers, "test-campus", undefined, draft.id);
    expect(html).toContain("Latest drafts");
    expect(html).toContain("No older drafts on this page");
  });
  it.each([{ after: "bad" }, { after: [draft.id] }, { after: draft.id, draft: draft.id }])("denies malformed or ambiguous pagination: %j", async params => {
    const page = await PublisherPublicationsRoute({ searchParams: Promise.resolve(params) });
    expect(renderToStaticMarkup(page)).toContain("Publications unavailable");
    expect(state.read).not.toHaveBeenCalled();
  });
  it("denies unavailable detail without disclosing content", async () => {
    state.read.mockResolvedValue({ status: "NOT_FOUND" });
    expect(renderToStaticMarkup(await PublisherPublicationsRoute({ searchParams: Promise.resolve({ draft: draft.id }) }))).toContain("Publications unavailable");
    expect(state.save).not.toHaveBeenCalled();
  });
  async function getSave() {
    state.read.mockResolvedValue({ status: "FOUND", tenantDisplayName, draft });
    const page = await PublisherPublicationsRoute({ searchParams: Promise.resolve({ draft: draft.id }) });
    const children = page.props.children as ReactElement<{ action: (previous: DraftEditorState, form: FormData) => Promise<DraftEditorState> }>[];
    const editor = children.find(child => typeof child?.props.action === "function");
      if (!editor) throw new Error("Draft form action missing.");
      return editor.props.action;
  }
  it("rechecks selected Tenant on save and denies a changed selection", async () => {
    const action = await getSave();
    state.selectedTenant = "other-campus";
    await expect(action("idle", new FormData())).rejects.toThrow("REDIRECT:/publisher/publications");
    expect(state.save).not.toHaveBeenCalled();
  });
  it("rechecks isolated environment on save", async () => {
    const action = await getSave();
    state.env.NODE_ENV = "production";
    await expect(action("idle", new FormData())).rejects.toThrow("REDIRECT:/publisher/publications");
    expect(state.save).not.toHaveBeenCalled();
  });
  it("forwards form only with server-bound target and current headers", async () => {
    const action = await getSave();
    const form = new FormData();
    await expect(action("idle", form)).rejects.toThrow("REDIRECT:/publisher/publications");
    expect(state.save).toHaveBeenCalledExactlyOnceWith(state.headers, "test-campus", { kind: "edit", publicationId: draft.id }, form);
  });
  it.each(["INVALID_INPUT", "PERSISTENCE_FAILED"] as const)("returns a recoverable state for %s without redirect", async code => {
    const action = await getSave();
    state.save.mockResolvedValue({ outcome: "DENIED", code });
    await expect(action("idle", new FormData())).resolves.toBe(code === "INVALID_INPUT" ? "invalid" : "failed");
  });
  it.each(["PERMISSION_DENIED", "NOT_FOUND", "INVALID_STATE"] as const)("leaves editor after %s", async code => {
    const action = await getSave();
    state.save.mockResolvedValue({ outcome: "DENIED", code });
    await expect(action("failed", new FormData())).rejects.toThrow("REDIRECT:/publisher/publications");
  });
  it("reports stale conflict rather than pretending save succeeded", async () => {
    const action = await getSave();
    state.save.mockResolvedValue({ outcome: "DENIED", code: "VERSION_CONFLICT" });
    await expect(action("idle", new FormData())).resolves.toBe("conflict");
  });
});

describe("local publisher reuse of a saved draft",()=>{
  function activate(){
    state.fixture.mockReturnValue({});
    state.publisher.mockResolvedValue({plan:{officeLabel:draft.authorOfficeLabel}});
    state.reuse.mockResolvedValue({tenantDisplayName,authorOfficeLabel:draft.authorOfficeLabel,content:{type:draft.type,title:draft.title,body:draft.body}});
  }
  const params={reuse:draft.id,version:"1"};
  const page=()=>PublisherPublicationsRoute({searchParams:Promise.resolve(params)});
  async function getCreate(){
    const view=await page();
    const children=view.props.children as ReactElement<{action:(previous:DraftEditorState,form:FormData)=>Promise<DraftEditorState>}>[];
    const editor=children.find(child=>typeof child?.props.action==="function");
    if(!editor)throw Error("No reuse editor");
    return editor.props.action;
  }
  it("rejects missing fixture, malformed or mixed routes before reading reusable content",async()=>{
    expect(renderToStaticMarkup(await page())).toContain("Publications unavailable");
    activate();
    for(const invalid of [{reuse:draft.id},{...params,version:"01"},{...params,new:"1"},{...params,draft:draft.id},{version:"1"}])
      expect(renderToStaticMarkup(await PublisherPublicationsRoute({searchParams:Promise.resolve(invalid)}))).toContain("Publications unavailable");
    expect(state.reuse).not.toHaveBeenCalled();
  });
  it("shows the link only when the exact current draft is reusable",async()=>{
    activate();
    state.read.mockResolvedValue({status:"FOUND",tenantDisplayName,draft});
    const render=async()=>renderToStaticMarkup(await PublisherPublicationsRoute({searchParams:Promise.resolve({draft:draft.id})}));
    expect(await render()).toContain("Reuse as new draft");
    state.reuse.mockResolvedValue(null);
    expect(await render()).not.toContain("Reuse as new draft");
  });
  it("opens current admitted content without saving and creates using the existing create route only on explicit action",async()=>{
    activate();const action=await getCreate();
    expect(state.reuse).toHaveBeenCalledExactlyOnceWith(state.headers,"test-campus",draft.id,1);
    expect(state.save).not.toHaveBeenCalled();
    const form=new FormData();form.set("title","New");
    state.save.mockResolvedValue({outcome:"CREATED"});
    await expect(action("idle",form)).rejects.toThrow("REDIRECT:/publisher/publications");
    expect(state.reuse).toHaveBeenCalledTimes(2);
    expect(state.save).toHaveBeenCalledExactlyOnceWith(state.headers,"test-campus",{kind:"create",authorOfficeLabel:draft.authorOfficeLabel},form);
  });
  it("revalidates the source and never creates if it became unavailable",async()=>{
    activate();const action=await getCreate();
    state.reuse.mockResolvedValue(null);
    await expect(action("idle",new FormData())).rejects.toThrow("REDIRECT:/publisher/publications");
    expect(state.save).not.toHaveBeenCalled();
  });
  it("denies switched tenant without fresh private read or write",async()=>{
    activate();const action=await getCreate();
    state.selectedTenant="other-campus";
    await expect(action("idle",new FormData())).rejects.toThrow("REDIRECT:/publisher/publications");
    expect(state.reuse).toHaveBeenCalledTimes(1);
    expect(state.save).not.toHaveBeenCalled();
  });
});
