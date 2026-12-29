import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CampusHomePage } from "@/components/campus-home/campus-home-page";
import { PublicationDetail } from "@/components/campus-home/publication-detail";
import { OpportunityCollectionPage, OpportunityDetailPage } from "@/components/opportunities/opportunity-surfaces";

vi.mock("@/server/auth/actions", () => ({ signOutAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));

const campus = {tenantSlug:"campus-alpha", tenantDisplayName:"Fictional University Alpha", tenantTimezone:"Africa/Kampala"};
const publication = {id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", type:"notice" as const, priority:"priority" as const,
  title:"Registration", excerpt:"Fictional office update", body:"Original update body.", authorOfficeLabel:"Fictional office",
  publishedAt:new Date("2026-01-01T12:00Z"), publishedAtLabel:"1 Jan 2026, 15:00"};
const item = {id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",type:"scholarship" as const,state:"active" as const,
  title:"Engineering scholarship",providerName:"Fictional provider",deadline:new Date("2027-01-01T12:00Z")};

describe("Campus Print learner visual composition",()=>{
  it("keeps the original Home and Updates poster, real header and visible compact fixture notice",()=>{
    for(const browseUpdates of [false,true]){
      const html = renderToStaticMarkup(<CampusHomePage {...campus} items={[publication]} nextCursor={null} browseUpdates={browseUpdates}
        localReadOnlyProof showLocalHostedOpportunities showLocalProfile localNotificationUnread={1}/>);
      expect(html).toContain('class="learner-surface-header');
      expect(html).toContain(browseUpdates?'class="feed-intro"':'class="cover"');
      expect(html).toContain("Fictional local hosted-test proof.");
      expect(html.indexOf("CampusHub")).toBeLessThan(html.indexOf("Fictional local hosted-test proof."));
      expect(html.match(/aria-label="Dark mode"/g)).toHaveLength(1);
    }
  });
  it("places the real board filters in a shared visual panel and keeps the authorized list and pagination",()=>{
    const html=renderToStaticMarkup(<OpportunityCollectionPage campus={campus} opportunities={[item]} complete={true}
      hostedType="scholarship" pagination={{afterId:null,nextAfterId:item.id}}/>);
    expect(html).toContain("learner-opportunity-hero");
    expect(html).toContain("learner-opportunity-controls");
    expect(html).toContain("learner-opportunity-card");
    expect(html).toContain("Filter the board by type");
    expect(html).toContain("Searches available listings across all pages.");
    expect(html).toContain("Engineering scholarship");
    expect(html).toContain("More opportunities");
    expect(html).not.toContain("Continue to external application");
  });
  it("keeps the opportunity detail back links separate from header and never renders an illustrative application",()=>{
    const html=renderToStaticMarkup(<OpportunityDetailPage campus={campus} opportunity={{...item,description:"Fictional details",eligibility:"Students"}} hostedReadOnly />);
    expect(html).toContain('class="learner-surface-header');
    expect(html).toContain('aria-label="Opportunity navigation"');
    expect(html).toContain("All opportunities");
    expect(html).toContain("This listing is fictional.");
    expect(html).not.toContain("Continue to external application");
    expect(html.match(/aria-label="Dark mode"/g)).toHaveLength(1);
  });
  it("gives a publication a real branded header, accessible back link and truthful warning",()=>{
    const html=renderToStaticMarkup(<PublicationDetail {...campus} publication={publication} browseUpdates hostedReadOnly="local"
      publicationQuery="library" reportSection={<p>NOT AUTHORIZED REPORT</p>}/>);
    expect(html).toContain('class="learner-surface-header');
    expect(html).toContain("Back to campus updates");
    expect(html).toContain("Original update body.");
    expect(html).toContain("This notice is read-only.");
    expect(html).not.toContain("NOT AUTHORIZED REPORT");
    expect(html.match(/aria-label="Dark mode"/g)).toHaveLength(1);
  });
});
