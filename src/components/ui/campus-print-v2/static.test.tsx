import {describe,it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {CategoryArt,categoryArtKey,Notice,DemoNotice,EventSkeleton,EventCard,EventPosterTicket,EventPosterTitle,usesCompactEventPosterTitle,FieldError,categoryKeys} from "./static";
import {CampusIdentity,demoCrestForLabel} from "./campus-identity";
import {EventMediaView,localRehearsalEventMedia} from "./event-media";
import {demoEventMedia as media} from "./demo-event-media";
import {EVENT_CATEGORIES} from "@/domain/events/student-event-proposal";
describe("approved Campus Print V2 presentation adapters",()=>{
 it("uses distinct original decorative demo crests, without renaming or inferring membership",()=>{
    const a=renderToStaticMarkup(<CampusIdentity label="Kivara University"/>), c=renderToStaticMarkup(<CampusIdentity label="Maruvo University"/>);
    expect(a).toContain('data-crest="kivara"');expect(c).toContain('data-crest="maruvo"');expect(a).toContain("Kivara University");expect(c).toContain("Maruvo University");
    expect(demoCrestForLabel("Kivara University extension")).toBeUndefined();
    expect(renderToStaticMarkup(<CampusIdentity label="Another university"/>)).not.toContain("data-crest");
 });
 it("keeps demo restrictions readable without making genuine warnings informational",()=>{
   expect(renderToStaticMarkup(<DemoNotice><p>Read-only. No sending.</p></DemoNotice>)).toContain('role="note"');
   expect(renderToStaticMarkup(<DemoNotice><p>Read-only. No sending.</p></DemoNotice>)).toContain("Read-only. No sending.");
   expect(renderToStaticMarkup(<Notice tone="error" announce="alert" title="Unavailable"/>)).toContain('data-tone="error"');
 });
 it("uses the local bundled media only for the explicitly named local rehearsal, and retains full portrait information",()=>{
    const value=localRehearsalEventMedia(true,false,"Kivara University","Cultural Night");expect(value).toEqual({sample:"kivara-cultural-night",focal:"center"});
    expect(localRehearsalEventMedia(true,true,"Kivara University","Cultural Night")).toBeUndefined();
    expect(localRehearsalEventMedia(false,false,"Kivara University","Cultural Night")).toBeUndefined();
    expect(localRehearsalEventMedia(true,false,"Maruvo University","Cultural Night")).toBeUndefined();
    expect(localRehearsalEventMedia(true,false,"Maruvo University","Freshers’ Welcome Week")).toBeUndefined();
    expect(localRehearsalEventMedia(true,false,"Maruvo University","Career & Internship Fair")).toEqual({sample:"maruvo-career-fair",focal:"center"});
    expect(localRehearsalEventMedia(true,false,"Kivara University","Interfaculty Debate")).toEqual({sample:"kivara-debate",focal:"center"});
    expect(localRehearsalEventMedia(true,false,"Kivara University","Campus Photography Walk")).toBeUndefined();
    expect(localRehearsalEventMedia(true,true,"Maruvo University","Freshers’ Welcome Week")).toBeUndefined();
    expect(localRehearsalEventMedia(true,false,"Kivara University","Another event")).toBeUndefined();
    const card=renderToStaticMarkup(<EventPosterTicket art="culture" title={<h3>Cultural Night</h3>} media={{...value!,focal:"top"}}><p>Main Auditorium</p></EventPosterTicket>);
    expect(card).toContain('data-media="true"');expect(card).toContain('data-focal="top"');expect(card).toContain(media["kivara-cultural-night"].cover.src);expect(card).not.toContain(media["kivara-cultural-night"].detail.src);expect(card).not.toContain("data-art=");
    const detail=renderToStaticMarkup(<EventMediaView value={value!} mode="detail"/>);expect(detail).toContain(media["kivara-cultural-night"].detail.src);expect(detail).toContain('width="'+media["kivara-cultural-night"].detail.width+'"');expect(detail).toContain('height="'+media["kivara-cultural-night"].detail.height+'"');expect(detail).toContain("Full original demo poster");expect(detail).toContain("Cultural Night poster");
 });

 it("keeps all persistent category keys and maps only arts to music artwork",()=>{
  expect(Object.keys(EVENT_CATEGORIES)).toHaveLength(7);
  expect(Object.keys(EVENT_CATEGORIES).map(x=>categoryArtKey(x as keyof typeof EVENT_CATEGORIES))).toEqual(categoryKeys);
  expect(categoryArtKey("arts")).toBe("music");
  expect(renderToStaticMarkup(<CategoryArt id="music"/>)).toContain('aria-hidden="true"');
 });
 it("retains honest notice content and one static role, no live alert on static guidance",()=>{
  const html=renderToStaticMarkup(<Notice tone="warning" note><p>Fictional read-only test.</p></Notice>);
  expect(html).toContain('role="note"');expect(html).toContain("Fictional read-only test.");expect(html).not.toContain('role="alert"');
  expect(renderToStaticMarkup(<Notice tone="error" title="Try again" announce="alert"/>)).toContain('role="alert"');
  expect(renderToStaticMarkup(<FieldError id="reason">Enter a reason.</FieldError>)).toContain('id="reason"');
  expect(renderToStaticMarkup(<EventSkeleton label="Loading events"/>)).toContain('role="status"');
 });
 it("artwork card is pure, no payment, entitlement or mutation",()=>{
  const html=renderToStaticMarkup(<EventCard id="other" category="Community service" top="Campus" bottom="day" day="5 Jan" time="10 AM" place="Hall"/>);
  expect(html).toContain("Community service");expect(html).toContain("Campus");expect(html).not.toContain("<form");expect(html).not.toContain("<button");
 });
  it("uses honest generic event art without manufacturing a persisted category",()=>{
    const generic=renderToStaticMarkup(<EventPosterTicket title={<h3><EventPosterTitle id="actual" title="Fictional Orientation"/></h3>}><p>Actual hall</p></EventPosterTicket>);
    expect(generic).toContain('class="cp-ticket cp-live-ticket"');expect(generic).toContain('cp-generic-event-art');expect(generic).not.toContain('data-category=');expect(generic).not.toContain('data-art="other"');expect(generic).toContain("Actual hall");expect(generic).toContain('cp-poster-accent');expect(generic).not.toContain("<button");
    const known=renderToStaticMarkup(<EventPosterTicket art={categoryArtKey("arts")} title={<h3>Actual event</h3>}><p>Music &amp; Arts</p></EventPosterTicket>);
    expect(known).toContain('data-category="music"');expect(known).toContain('data-art="music"');expect(known).not.toContain("cp-generic-event-art");
  });
  it("avoids broken words in narrow illustrated title columns",()=>{
   expect(usesCompactEventPosterTitle("Cultural Night")).toBe(true);
   expect(usesCompactEventPosterTitle("Interfaculty Debate")).toBe(false);
   expect(renderToStaticMarkup(<EventPosterTitle id="t" title="Campus Photography Walk"/>)).not.toContain("cp-poster-accent");
 });
 it("preserves arbitrary long real title as ordinary escaped text",()=>{
    const title="A long scheduled & authorized event with a descriptive name";
    const html=renderToStaticMarkup(<EventPosterTitle id="title" title={title}/>);
    expect(html).toContain("A long scheduled &amp; authorized event with a descriptive name");expect(html).not.toContain("cp-poster-accent");
  });
});
