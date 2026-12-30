import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/actions", () => ({ signOutAction: vi.fn() }));

const read = vi.hoisted(() => vi.fn());
const ordinary = vi.hoisted(() => vi.fn());
const staged = vi.hoisted(() => ({ enabled: false }));
vi.mock("@/server/opportunities/local-hosted-opportunity-mode", () => ({ isLocalHostedOpportunityReadMode: () => staged.enabled }));
vi.mock("@/server/opportunities/read-student-opportunities", () => ({ readStudentOpportunities: read, readOrdinaryOpportunityBoard: ordinary, readOrdinaryOpportunityBoardAction: vi.fn() }));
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
  beforeEach(() => { read.mockReset(); ordinary.mockReset(); search.mockReturnValue(new URLSearchParams()); });
  it.each([{ status: "AUTH_REQUIRED", path: "/sign-in" }, { status: "SELECTION_REQUIRED", path: "/select-university" }])("redirects both routes at $status", async ({ status, path }) => {
    read.mockResolvedValue({ status }); ordinary.mockResolvedValue({ status });
    await expect(ListRoute({})).rejects.toThrow("REDIRECT:" + path);
    await expect(DetailRoute({ params })).rejects.toThrow("REDIRECT:" + path);
  });
  it("passes malformed tenant query as a denying hint", async () => {
    ordinary.mockResolvedValue({ status: "DENIED" });
    expect(renderToStaticMarkup(await ListRoute({ searchParams: Promise.resolve({ tenant: ["a", "b"] }) }))).toContain("Opportunities unavailable");
    expect(ordinary).toHaveBeenCalledWith({ expectedTenantSlug: "",page:{afterId:null,beforeId:null,type:null,keyword:""} });
  });
  it("renders authorized summaries and an explicit incomplete message", async () => {
    ordinary.mockResolvedValue({ status: "COLLECTION", ...campus, opportunities: [item], complete: false,pagination:{afterId:null,beforeId:null,nextAfterId:null,previousBeforeId:null} });
    const html = renderToStaticMarkup(await ListRoute({ searchParams: Promise.resolve({ tenant: "campus-a" }) }));
    expect(html).toContain("Engineering placement");
    expect(html.match(/<a\b[^>]*>Switch university<\/a>/)?.[0]).toContain('href="/select-university"');
    expect(html?.match(/<button\b[^>]*>Sign out<\/button>/g)).toHaveLength(1);
    expect(html).toContain("/opportunities/" + id + "?tenant=campus-a");
    expect(html).toContain("This list may be incomplete");
    expect(html).not.toContain("example.org");
  });
  it("restores selected type via a DB-scoped read; does not filter loaded rows", async () => {
    ordinary.mockResolvedValue({status:"COLLECTION",...campus,opportunities:[{...item,type:"scholarship",title:"Study support"}],complete:true,pagination:{afterId:null,beforeId:null,nextAfterId:null,previousBeforeId:null}});
    const html=renderToStaticMarkup(await ListRoute({searchParams:Promise.resolve({tenant:"campus-a",type:"scholarship",q:"private ignored"})}));
    expect(html).toContain("Study support");
    expect(html).not.toContain("Engineering placement");
    expect(html).not.toContain("private ignored");
    expect(ordinary).toHaveBeenCalledWith({expectedTenantSlug:"campus-a",page:{afterId:null,beforeId:null,type:"scholarship",keyword:""}});
  });
  it.each([{value:"unknown"},{value:["scholarship","internship"]}])("rejects malformed type after scope: $value",async({value})=>{
    ordinary.mockResolvedValue({status:"INVALID_PAGE",...campus});
    const html=renderToStaticMarkup(await ListRoute({searchParams:Promise.resolve({tenant:"campus-a",type:value})}));
    expect(html).toContain("Restart opportunity list");
    expect(html).not.toContain("Engineering placement");
    expect(ordinary).toHaveBeenCalledWith({expectedTenantSlug:"campus-a",page:{afterId:null,beforeId:null,type:value,keyword:""}});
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
  ordinary.mockResolvedValue({status:"COLLECTION",...campus,opportunities:[item],complete:true,pagination:{afterId:anchor,beforeId:null,nextAfterId:id,previousBeforeId:id}});
  const html=renderToStaticMarkup(await ListRoute({searchParams:Promise.resolve({tenant:"campus-a",after:anchor})}));
  expect(ordinary).toHaveBeenCalledWith({expectedTenantSlug:"campus-a",page:{afterId:anchor,beforeId:null,type:null,keyword:""}});
  expect(html).toContain("Next page");expect(html).toContain("Previous page");expect(html).toContain('name="anchor"');expect(html).toContain("/opportunities/"+id+"?tenant=campus-a&amp;after="+anchor);
  read.mockResolvedValue({status:"DETAIL",...campus,opportunity:detail});
  expect(renderToStaticMarkup(await DetailRoute({params,searchParams:Promise.resolve({tenant:"campus-a",after:anchor,type:"internship"})}))).toContain("/opportunities?tenant=campus-a&amp;type=internship&amp;after="+anchor);
  ordinary.mockResolvedValue({status:"INVALID_PAGE",...campus});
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
