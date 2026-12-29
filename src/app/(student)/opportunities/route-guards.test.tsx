import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/actions", () => ({ signOutAction: vi.fn() }));

const read = vi.hoisted(() => vi.fn());
const staged = vi.hoisted(() => ({ enabled: false }));
vi.mock("@/server/opportunities/local-hosted-opportunity-mode", () => ({ isLocalHostedOpportunityReadMode: () => staged.enabled }));
vi.mock("@/server/opportunities/read-student-opportunities", () => ({ readStudentOpportunities: read }));
vi.mock("next/server", () => ({ connection: async () => undefined }));
const search = vi.hoisted(() => vi.fn(() => new URLSearchParams()));
vi.mock("next/navigation", () => ({ redirect: (path: string) => { throw new Error("REDIRECT:" + path); }, useSearchParams: search }));

import ListRoute from "./page";
import DetailRoute from "./[opportunityId]/page";

const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const campus = { tenantSlug: "campus-a", tenantDisplayName: "Campus A", tenantTimezone: "Africa/Kampala" };
const item = { id, type: "internship", title: "Engineering placement", providerName: "Provider", deadline: new Date("2026-12-19T12:00:00Z"), state: "active" };
const detail = { ...item, description: "Details", eligibility: "Students", applicationMethod: "Online", applicationUrl: "https://example.org/apply" };
const params = Promise.resolve({ opportunityId: id });

describe("student Opportunity routes", () => {
  beforeEach(() => { read.mockReset(); search.mockReturnValue(new URLSearchParams()); });
  it.each([{ status: "AUTH_REQUIRED", path: "/sign-in" }, { status: "SELECTION_REQUIRED", path: "/select-university" }])("redirects both routes at $status", async ({ status, path }) => {
    read.mockResolvedValue({ status });
    await expect(ListRoute({})).rejects.toThrow("REDIRECT:" + path);
    await expect(DetailRoute({ params })).rejects.toThrow("REDIRECT:" + path);
  });
  it("passes malformed tenant query as a denying hint", async () => {
    read.mockResolvedValue({ status: "DENIED" });
    expect(renderToStaticMarkup(await ListRoute({ searchParams: Promise.resolve({ tenant: ["a", "b"] }) }))).toContain("Opportunities unavailable");
    expect(read).toHaveBeenCalledWith({ expectedTenantSlug: "",page:{afterId:null} });
  });
  it("renders authorized summaries and an explicit incomplete message", async () => {
    read.mockResolvedValue({ status: "COLLECTION", ...campus, opportunities: [item], complete: false });
    const html = renderToStaticMarkup(await ListRoute({ searchParams: Promise.resolve({ tenant: "campus-a" }) }));
    expect(html).toContain("Engineering placement");
    expect(html.match(/<a\b[^>]*>Switch university<\/a>/)?.[0]).toContain('href="/select-university"');
    expect(html?.match(/<button\b[^>]*>Sign out<\/button>/g)).toHaveLength(1);
    expect(html).toContain("/opportunities/" + id + "?tenant=campus-a");
    expect(html).toContain("This list may be incomplete");
    expect(html).not.toContain("example.org");
  });
  it("restores the selected type from browser URL without changing the scoped read", async () => {
    search.mockReturnValue(new URLSearchParams("tenant=campus-a&type=scholarship"));
    read.mockResolvedValue({ status: "COLLECTION", ...campus, opportunities: [item, { ...item, id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", type: "scholarship", title: "Study support" }], complete: true });
    const html = renderToStaticMarkup(await ListRoute({ searchParams: Promise.resolve({ tenant: "campus-a", type: "scholarship" }) }));
    expect(html).toContain("Study support");
    expect(html).not.toContain("Engineering placement");
    expect(read).toHaveBeenCalledWith({ expectedTenantSlug: "campus-a",page:{afterId:null} });
  });
  it.each(["type=unknown", "type=scholarship&type=internship"])("falls back to authorized loaded results for malformed type: %s", async query => {
    search.mockReturnValue(new URLSearchParams(query));
    read.mockResolvedValue({ status: "COLLECTION", ...campus, opportunities: [item], complete: true });
    const html = renderToStaticMarkup(await ListRoute({ searchParams: Promise.resolve({ tenant: "campus-a" }) }));
    expect(html).toContain("Engineering placement");
    expect(read).toHaveBeenCalledWith({ expectedTenantSlug: "campus-a",page:{afterId:null} });
  });
  it("renders the external destination warning and active application link", async () => {
    read.mockResolvedValue({ status: "DETAIL", ...campus, opportunity: detail });
    const html = renderToStaticMarkup(await DetailRoute({ params, searchParams: Promise.resolve({ tenant: "campus-a" }) }));
    expect(read).toHaveBeenCalledWith({ opportunityId: id, expectedTenantSlug: "campus-a" });
    expect(html).toContain("You will leave CampusHub");
    expect(html.match(/<a\b[^>]*>Switch university<\/a>/)?.[0]).toContain('href="/select-university"');
    expect(html?.match(/<button\b[^>]*>Sign out<\/button>/g)).toHaveLength(1);
    expect(html).toContain('href="https://example.org/apply"');
  });
  it("renders expired detail without the application link", async () => {
    read.mockResolvedValue({ status: "DETAIL", ...campus, opportunity: { ...detail, state: "expired" } });
    const html = renderToStaticMarkup(await DetailRoute({ params }));
    expect(html).toContain("Expired");
    expect(html).not.toContain('href="https://example.org/apply"');
  });
  it.each(["DENIED", "NOT_FOUND"] as const)("uses the same unavailable surface for %s", async status => {
    read.mockResolvedValue({ status });
    const html = renderToStaticMarkup(await DetailRoute({ params }));
    expect(html).toContain("This opportunity or campus view is not available.");
    expect(html).not.toContain(item.title);
  });
});

it("carries only authorized list page links and safe detail return hints",async()=>{
  const anchor="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  read.mockResolvedValue({status:"COLLECTION",...campus,opportunities:[item],complete:true,pagination:{afterId:anchor,nextAfterId:id}});
  const html=renderToStaticMarkup(await ListRoute({searchParams:Promise.resolve({tenant:"campus-a",after:anchor})}));
  expect(read).toHaveBeenCalledWith({expectedTenantSlug:"campus-a",page:{afterId:anchor}});
  expect(html).toContain("More opportunities");expect(html).toContain("First page");expect(html).toContain("after="+id);expect(html).toContain("/opportunities/"+id+"?tenant=campus-a&amp;after="+anchor);
  read.mockResolvedValue({status:"DETAIL",...campus,opportunity:detail});
  expect(renderToStaticMarkup(await DetailRoute({params,searchParams:Promise.resolve({tenant:"campus-a",after:anchor,type:"internship"})}))).toContain("/opportunities?tenant=campus-a&amp;type=internship&amp;after="+anchor);
  read.mockResolvedValue({status:"INVALID_PAGE",...campus});
  expect(renderToStaticMarkup(await ListRoute({searchParams:Promise.resolve({tenant:"campus-a",after:["a","b"]})}))).toContain("Restart opportunity list");
});

describe("exact local fictional Opportunity presentation",()=>{
  beforeEach(()=>{read.mockReset();search.mockReturnValue(new URLSearchParams());});
  it("presents the server-side type filter, honest search scope, and contained nav",async()=>{
    staged.enabled=true;
    try{
      read.mockResolvedValue({status:"COLLECTION",...campus,hostedReadOnly:true,opportunities:[item],complete:true,pagination:{afterId:null,nextAfterId:id}});
      const html=renderToStaticMarkup(await ListRoute({searchParams:Promise.resolve({tenant:"campus-a",type:"internship",q:"ignored"})}));
      expect(read).toHaveBeenCalledExactlyOnceWith({expectedTenantSlug:"campus-a",page:{afterId:null,type:"internship"}});
      expect(html).toContain("Fictional test opportunities");
      expect(html).toContain("Searches available listings across all pages");
      expect(html).toContain("Apply type filter");
      expect(html).toContain("?tenant=campus-a&amp;type=internship&amp;after="+id);
      expect(html).not.toMatch(/Filter loaded opportunities|Play Daily Quiz|Sports Fixtures|ignored/);
    }finally{staged.enabled=false;}
  });
  it("labels fictional details and does not render real application actions",async()=>{
    read.mockResolvedValue({status:"DETAIL",...campus,hostedReadOnly:true,opportunity:detail});
    const html=renderToStaticMarkup(await DetailRoute({params}));
    expect(html).toContain("This listing is fictional");
    expect(html).not.toMatch(/example\.org|Continue to external application|Application method|Save opportunity/);
  });
});
