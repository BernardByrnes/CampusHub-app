import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
vi.mock("@/server/auth/actions",()=>({signOutAction:vi.fn()}));
vi.mock("@/server/events/student-rsvp-action",()=>({changeStudentEventParticipationAction:vi.fn()}));
import { CampusHomeNavigation } from "./campus-home-navigation";
import { CampusHomeHighlights } from "./campus-home-highlights";
import { EventsPage, EventsUnavailableState } from "@/components/events/event-surfaces";
import { OpportunityCollectionPage, OpportunitiesUnavailable } from "@/components/opportunities/opportunity-surfaces";
import { StudentFixturesPage } from "@/components/sports/fixture-surfaces";
import { StudentResultsPage } from "@/components/sports/result-surfaces";

const campus={tenantSlug:"campus-a",tenantDisplayName:"Campus A",tenantTimezone:"Africa/Kampala"};
const cases=[
 ["Events",()=>renderToStaticMarkup(<EventsPage {...campus} items={[]} now={new Date("2026-12-25T00:00:00Z")}/>)],
 ["Opportunities",()=>renderToStaticMarkup(<OpportunityCollectionPage campus={campus} opportunities={[]} complete/>)],
 ["Fixtures",()=>renderToStaticMarkup(<StudentFixturesPage {...campus} items={[]}/>)],
 ["Results",()=>renderToStaticMarkup(<StudentResultsPage {...campus} items={[]}/>)],
] as const;
function nav(html:string){return html.match(/<nav\b(?=[^>]*aria-label="Student navigation")[^>]*>[\s\S]*?<\/nav>/)?.[0]??""}
function links(html:string){return [...nav(html).matchAll(/<a\b[^>]*>(.*?)<\/a>/g)]}
const destinations=[["Campus Home","/?tenant=campus-a"],["Fixtures","/sports/fixtures?tenant=campus-a"],["Results","/sports/results?tenant=campus-a"],["Events","/events?tenant=campus-a"],["Opportunities","/opportunities?tenant=campus-a"]];
describe("compact unified signed student list navigation",()=>{
 it.each(cases)("offers all five trusted scoped destinations from %s with one exact current page and direct session actions",(current,render)=>{
  const html=render(),a=links(html);
  expect(a.map(x=>[x[1],x[0].match(/href="([^"]+)"/)?.[1]])).toEqual(destinations);
  expect(a.filter(x=>x[0].includes('aria-current="page"')).map(x=>x[1])).toEqual([current]);
  for(const x of a){expect(x[0]).toContain("min-h-11");expect(x[0]).toContain("min-w-11");expect(x[0]).toContain("focus-visible:outline-2");}
  expect(html.match(/<a\b[^>]*>Switch university<\/a>/g)).toHaveLength(1);
  expect(html.match(/<button\b[^>]*>Sign out<\/button>/g)).toHaveLength(1);
  expect(nav(html)).not.toContain("Switch university");
 });
 it("Home remains current but older/error flow preserves no incorrect current-page claim",()=>{
  expect(links(renderToStaticMarkup(<CampusHomeNavigation tenantSlug={campus.tenantSlug}/>)).filter(x=>x[0].includes('aria-current="page"')).map(x=>x[1])).toEqual(["Campus Home"]);
  expect(links(renderToStaticMarkup(<CampusHomeNavigation tenantSlug={campus.tenantSlug} isCampusHomeLinkCurrent={false}/>)).filter(x=>x[0].includes('aria-current="page"'))).toHaveLength(0);
  const omit=renderToStaticMarkup(<CampusHomeNavigation tenantSlug={campus.tenantSlug} omitCampusHomeLink/>);
  expect(links(omit).map(x=>x[1])).toEqual(["Fixtures","Results","Events","Opportunities"]);
  expect(omit).not.toContain('aria-current="page"');
 });
 it("offers the fixture-only Play link only on opted-in signed local Home navigation",()=>{
   expect(links(renderToStaticMarkup(<CampusHomeNavigation tenantSlug={campus.tenantSlug}/>)).map(x=>x[1])).not.toContain("Play Daily Quiz");
   const eligible=links(renderToStaticMarkup(<CampusHomeNavigation tenantSlug={campus.tenantSlug} showLocalPlay/>));
   expect(eligible.at(-1)?.[1]).toBe("Play Daily Quiz");
   expect(eligible.at(-1)?.[0]).toContain('href="/play"');
  });
  it("generic denied surfaces do not get scoped module navigation",()=>{
  expect(nav(renderToStaticMarkup(<EventsUnavailableState/>))).toBe("");
  expect(nav(renderToStaticMarkup(<OpportunitiesUnavailable/>))).toBe("");
 });
});


describe("decorative highlight artwork is lazy and does not block card semantics",()=>{
 it("renders the existing own event card and an independently lazy decorative tile",()=>{
  const html=renderToStaticMarkup(<CampusHomeHighlights items={[{kind:"event",id:"00000000-0000-4000-8000-000000000011",title:"Fictional event",at:new Date("2027-01-05T12:00:00Z")}]} tenantSlug={campus.tenantSlug} tenantTimezone={campus.tenantTimezone}/>);
  expect(html).toContain("Fictional event");expect(html).toContain('href="/events/00000000-0000-4000-8000-000000000011?tenant=campus-a"');
  const image=html.match(/<img\b[^>]*>/)?.[0];expect(image).toBeDefined();expect(image).toContain('loading="lazy"');expect(image).toContain('decoding="async"');expect(image).toContain('alt=""');expect(image).toContain('width="252"');expect(image).toContain('height="252"');
 });
});
