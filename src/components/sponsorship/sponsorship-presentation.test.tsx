import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it,vi} from "vitest";
import {SponsoredPlacementCard,SponsorshipAdminRehearsal,type SponsorshipRehearsalState} from "./sponsorship-presentation";
const card={placementId:"opaque-placement",label:"Sponsored" as const,sponsorName:"Example Cinema",title:"Fictional movie night",
 creativeRef:"opaque-creative",ctaLabel:"See offer",audienceExplanation:"Shown to students at this university."};
const draft={sponsorName:"Example Cinema",category:"cinema",title:"Fictional movie night",ctaLabel:"See offer",
 destinationUrl:"https://cinema.example.invalid/offer",audience:"university" as const,startsOn:"2027-01-01",endsOn:"2027-01-02"};
const actions={onChange:vi.fn(),onPreview:vi.fn(),onEdit:vi.fn(),onAffirm:vi.fn(),onPublish:vi.fn(),onSuspend:vi.fn()};
const base:SponsorshipRehearsalState={stage:"draft",draft,revision:1,previewRevision:null,card:null,policy:"unknown",affirmed:false};
const checked:SponsorshipRehearsalState={...base,stage:"preview",card,previewRevision:1,policy:"eligible",affirmed:true};
const render=(state:SponsorshipRehearsalState)=>renderToStaticMarkup(<SponsorshipAdminRehearsal state={state} {...actions}/>);
describe("unmounted fictional sponsorship presentation",()=>{
 it("student card has persistent Sponsored and sponsor name before title, no direct destination or identifier",()=>{
  const html=renderToStaticMarkup(<SponsoredPlacementCard card={card} onCta={vi.fn()}/>);
  expect(html).toContain("Sponsored");expect(html).toContain("Example Cinema");expect(html).toContain("Fictional movie night");
  expect(html.indexOf(">Sponsored<")).toBeLessThan(html.indexOf(">Fictional movie night<"));
  expect(html.indexOf(">Example Cinema<")).toBeLessThan(html.indexOf(">Fictional movie night<"));
  expect(html).toContain("Why am I seeing this?");expect(html).toContain(card.audienceExplanation);
  expect(html).toContain('type="button"');expect(html).not.toMatch(/href=|src=|https?:\/\/|opaque-placement|opaque-creative|<form|<img/);
 });
 it("campus explanation is visible and distinct without identity detail",()=>{
  const html=renderToStaticMarkup(<SponsoredPlacementCard card={{...card,audienceExplanation:"Shown to students at this campus."}} onCta={vi.fn()}/>);
  expect(html).toContain("Shown to students at this campus.");expect(html).not.toContain("at this university.");
 });
 it("draft has native labelled fictional input controls and only preview, no network form or publication button",()=>{
  const html=render(base);
  for(const label of ["Sponsor name","Category","Placement title","Call to action","Destination URL","Audience","Start date","End date"])expect(html).toContain(label);
  expect(html).toContain("Example University");expect(html).toContain("Fictional rehearsal");expect(html).toContain("Preview placement");
  expect(html).not.toMatch(/<form|<a |Publish demo placement|type="password"|type="tel"/);
  const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(match=>match[1]);
  expect(new Set(ids).size).toBe(ids.length);
  for(const [,id] of html.matchAll(/<label[^>]*\sfor="([^"]+)"/g)){
   expect([...html.matchAll(/<(?:input|select)\b[^>]*\sid="([^"]+)"/g)].map(match=>match[1])).toContain(id);
  }
 });
 it("requires current exact preview affirmation and states real secure confirmation without OTP",()=>{
  const notAffirmed=render({...checked,affirmed:false});
  expect(notAffirmed).toContain('type="checkbox"');expect(notAffirmed).toContain("I have checked this exact preview");
  expect(notAffirmed).toMatch(/<button[^>]*disabled=""[^>]*>Publish demo placement<\/button>/);
  const affirmed=render(checked);expect(affirmed).not.toMatch(/<button[^>]*disabled=""[^>]*>Publish demo placement<\/button>/);
  expect(affirmed).toContain("fresh secure confirmation");
  expect(affirmed).not.toMatch(/type="password"|type="tel"|one-time code|<form|href=/i);
 });
 it.each([{policy:"blocked" as const},{policy:"unknown" as const},{policy:"stale" as const},{revision:2},{previewRevision:null},{card:null}])
  ("unknown/stale preview cannot render an enabled publish even if external affirmation remained %j",patch=>{
   const html=render({...checked,...patch});
   expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Publish demo placement<\/button>/);
   expect(html).not.toMatch(/<input[^>]*type="checkbox"[^>]*checked=""/);
 });
 it("published demo exposes suspension, suspended exposes neither card nor resume",()=>{
  const published=render({...checked,stage:"published"});
  expect(published).toContain("Published in demo only");expect(published).toContain("Suspend demo placement");
  const suspended=render({...checked,stage:"suspended"});
  expect(suspended).toContain("Suspended in demo");expect(suspended).not.toMatch(/Fictional movie night|Resume|Publish demo placement|Suspend demo placement|<form/);
 });
});
