import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import type {ReactElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import Route from "./page";
import type {EventEditorState} from "@/components/publisher/event-draft-form";
const id="00000000-0000-4000-8000-000000000011",campus="00000000-0000-4000-8000-000000000012";
const db="postgresql://127.0.0.1:56381/campushub_event_1234567890abcdef_auth_test";
const state=vi.hoisted(()=>({env:{} as Record<string,unknown>,tenant:"campus-a" as string|undefined,read:vi.fn(),save:vi.fn(),preview:vi.fn(),publish:vi.fn(),localPublish:false,localRsvpPublish:false,headers:new Headers()}));
vi.mock("next/server",()=>({connection:async()=>undefined}));
vi.mock("next/headers",()=>({headers:async()=>state.headers,cookies:async()=>({get:()=>state.tenant?{value:state.tenant}:undefined})}));
vi.mock("next/navigation",()=>({redirect:(url:string)=>{throw new Error("REDIRECT:"+url)}}));
vi.mock("@/server/config/env",()=>({getServerEnv:()=>state.env}));
vi.mock("@/server/auth/actions",()=>({signOutAction:vi.fn(async()=>undefined)}));
vi.mock("@/server/events/local-event-publish-fixture",()=>({localEventPublicationExercise:()=>state.localPublish?{plans:[],rsvpEnabled:state.localRsvpPublish}:null}));
vi.mock("@/server/events/publisher-event-drafts",()=>({readPublisherEventDrafts:state.read,savePublisherEventDraft:state.save,
  readPublisherEventPublishPreview:state.preview,publishPublisherEventDraft:state.publish}));
const draft={title:"Synthetic orientation",description:"Private fixture details",venue:"Hall",campusId:campus,startsAt:new Date("2027-01-02T12:34:56.789Z"),endsAt:null,rsvpEnabled:true};
const choices=[{id:campus,label:"Synthetic Campus"}],display="Synthetic University & Innovation";
const form=(edit=false)=>{const f=new FormData();for(const [k,v] of Object.entries(draft)){if(k==="rsvpEnabled")f.append(k,"yes");else f.append(k,v instanceof Date?v.toISOString().slice(0,-1):v===null?"":String(v))}if(edit)f.append("expectedVersion","2");return f};
const page=(params:Record<string,string|string[]|undefined>={})=>Route({searchParams:Promise.resolve(params)});
beforeEach(()=>{state.env={NODE_ENV:"development",CAMPUSHUB_AUTH_ENGINEERING_MODE:true,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:3100",DATABASE_URL:db};
  state.tenant="campus-a";state.localPublish=false;state.localRsvpPublish=false;state.preview.mockReset().mockResolvedValue(null);state.publish.mockReset();vi.stubEnv("CAMPUSHUB_AUTH_TEST_INTEGRATION","1");vi.stubEnv("CAMPUSHUB_AUTH_TEST_DATABASE_URL",db);
  state.read.mockReset().mockResolvedValue({status:"LIST",tenantDisplayName:display,campuses:choices,drafts:[],nextAfterId:null});
  state.save.mockReset().mockResolvedValue({outcome:"SAVED",id,version:3,changed:true});
});
afterEach(()=>vi.unstubAllEnvs());
async function action(edit=false){
  if(edit)state.read.mockResolvedValue({status:"FOUND",id,version:2,tenantDisplayName:display,campuses:choices,draft});
  const r=await page(edit?{draft:id}:{create:"1"});return (r.props.children as ReactElement<{action:(previous:EventEditorState,data:FormData)=>Promise<EventEditorState>}>[]).at(-1)!.props.action;
}
describe("local engineering ordinary Event Publisher route",()=>{
  it.each([{NODE_ENV:"production"},{CAMPUSHUB_AUTH_ENGINEERING_MODE:false},{DATABASE_URL:"postgresql://127.0.0.1:55435/campushub_auth_test"},
    {DATABASE_URL:"postgresql://127.0.0.1:5432/campushub_event_1234567890abcdef_auth_test"},
    {CAMPUSHUB_AUTH_URL:"https://example.invalid"},{DATABASE_MIGRATION_URL:"postgresql://127.0.0.1/other"}])("fails closed before any draft read %j",async patch=>{
    Object.assign(state.env,patch);expect(renderToStaticMarkup(await page())).toContain("Event management unavailable");expect(state.read).not.toHaveBeenCalled();
  });
  it.each([{draft:"bad"},{after:"bad"},{create:"1",draft:id},{create:["1"]},{tenantId:id}])("reject ambiguous/foreign query %j",async q=>{
    expect(renderToStaticMarkup(await page(q))).toContain("Event management unavailable");expect(state.read).not.toHaveBeenCalled();
  });
  it("list scoped summaries/context, private links, no publishing control",async()=>{
    state.read.mockResolvedValue({status:"LIST",tenantDisplayName:display,campuses:choices,drafts:[{id,title:draft.title,version:2,startsAt:draft.startsAt,campusLabel:choices[0].label}],nextAfterId:id});
    const html=renderToStaticMarkup(await page({after:id}));expect(html).toContain("Event drafts");expect(html).toContain("Synthetic University &amp; Innovation");
    expect(html).toContain("Switch university");expect(html).toContain("Sign out");expect(html).toContain("New event");expect(html).toContain(draft.title);
    expect(html).toContain("Older drafts");expect(html).not.toContain(draft.description);expect(html).not.toContain(">Publish<");
  });
  it("shows the designated saved-event preview and explicit confirmation in the local publishing exercise",async()=>{
    state.localPublish=true;
    state.read.mockResolvedValue({status:"LIST",tenantDisplayName:display,campuses:choices,
      drafts:[{id,title:draft.title,version:2,startsAt:draft.startsAt,campusLabel:choices[0].label}],nextAfterId:null,publishId:id});
    const list=renderToStaticMarkup(await page());expect(list).toContain("Review to publish");
    state.preview.mockResolvedValue({status:"FOUND",id,version:2,tenantDisplayName:display,campuses:choices,campusLabel:choices[0].label,draft:{...draft,rsvpEnabled:false}});
    const html=renderToStaticMarkup(await page({publish:id}));expect(html).toContain("Publish event");
    expect(html).toContain("Synthetic orientation");expect(html).toContain("Version 2");expect(html).toContain("Confirm publication of this saved event.");expect(html).toContain("Publish this event");
  });
  it("truthfully labels the exact locally admitted saved RSVP-enabled preview",async()=>{
    state.localPublish=true;state.localRsvpPublish=true;
    state.preview.mockResolvedValue({status:"FOUND",id,version:2,tenantDisplayName:display,campuses:choices,campusLabel:choices[0].label,draft});
    const html=renderToStaticMarkup(await page({publish:id}));expect(html).toContain("On for this exercise");expect(html).not.toContain("Off for this exercise");
  });
  it("shows the exact same saved timestamp in university time and UTC, including the next local day",async()=>{
    state.localPublish=true;
    const saved={...draft,startsAt:new Date("2027-01-02T22:15:00.000Z")};
    state.preview.mockResolvedValue({status:"FOUND",id,version:2,tenantDisplayName:display,tenantTimezone:"Africa/Kampala",campuses:choices,campusLabel:choices[0].label,draft:saved});
    const html=renderToStaticMarkup(await page({publish:id}));
    expect(html).toContain("Students see <strong>Africa/Kampala</strong> time.");
    expect(html).toContain('dateTime="2027-01-02T22:15:00.000Z"');
    expect(html).toContain("3 Jan 2027, 01:15");expect(html).toContain("2027-01-02 22:15 UTC");expect(html).toContain("Not specified");
    expect(state.publish).not.toHaveBeenCalled();
  });
  it("retains truthful UTC without a guess when the authorized university setting is unrecognized",async()=>{
    state.localPublish=true;
    state.preview.mockResolvedValue({status:"FOUND",id,version:2,tenantDisplayName:display,tenantTimezone:"Not/A_Zone",campuses:choices,campusLabel:choices[0].label,draft});
    const html=renderToStaticMarkup(await page({publish:id}));
    expect(html).toContain("University time is unavailable. The saved UTC schedule is shown.");
    expect(html).toContain("2027-01-02 12:34 UTC");expect(html).not.toContain("Not/A_Zone");
    expect(state.publish).not.toHaveBeenCalled();
  });
  it("render detail/create only after authoritative response",async()=>{
    state.read.mockResolvedValue({status:"NOT_FOUND"});expect(renderToStaticMarkup(await page({draft:id}))).toContain("Event management unavailable");
    state.read.mockResolvedValue({status:"DENIED"});expect(renderToStaticMarkup(await page({create:"1"}))).toContain("Event management unavailable");
  });
  it("create and edit use exact trusted selected context, target, version and UTC",async()=>{
    await expect((await action())("idle",form())).rejects.toThrow("REDIRECT:/publisher/events");
    expect(state.save).toHaveBeenCalledWith(state.headers,"campus-a",{kind:"create"},expect.objectContaining({...draft,visibility:"MEMBERS",audienceMode:"entire_tenant",organiserId:null}));
    await expect((await action(true))("idle",form(true))).rejects.toThrow("REDIRECT:/publisher/events");
    expect(state.save).toHaveBeenLastCalledWith(state.headers,"campus-a",{kind:"edit",id,expectedVersion:2},expect.objectContaining({expectedVersion:2,startsAt:draft.startsAt}));
  });
  it("stale selected Tenant or malformed version never invokes writer",async()=>{
    const save=await action(true);state.tenant="campus-b";await expect(save("idle",form(true))).rejects.toThrow("REDIRECT:/publisher/events");
    state.tenant="campus-a";const edit=form(true);edit.set("expectedVersion","3");expect(await save("idle",edit)).toBe("conflict");expect(state.save).not.toHaveBeenCalled();
  });
  it.each(["tenantId","membershipId","visibility","audienceMode","organiserId","lifecycle","title"])("rejects forged/duplicated field %s",async name=>{
    const save=await action(),data=form();data.append(name,"forged");expect(await save("idle",data)).toBe("invalid");expect(state.save).not.toHaveBeenCalled();
  });
  it.each(["2027-02-30T10:00","2027-01-02T25:00","2027-01-02T12:34:56Z"])("rejects malformed or shifted native UTC date %s",async date=>{
    const save=await action(),data=form();data.set("startsAt",date);expect(await save("idle",data)).toBe("invalid");expect(state.save).not.toHaveBeenCalled();
  });
});
