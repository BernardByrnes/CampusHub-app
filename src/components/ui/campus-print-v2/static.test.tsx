import {describe,it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {CategoryArt,categoryArtKey,Notice,EventSkeleton,EventCard,EventPosterTicket,EventPosterTitle,FieldError,categoryKeys} from "./static";
import {EVENT_CATEGORIES} from "@/domain/events/student-event-proposal";
describe("approved Campus Print V2 presentation adapters",()=>{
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
  it("preserves arbitrary long real title as ordinary escaped text",()=>{
    const title="A long scheduled & authorized event with a descriptive name";
    const html=renderToStaticMarkup(<EventPosterTitle id="title" title={title}/>);
    expect(html).toContain("A long scheduled &amp; authorized event with a descriptive name");expect(html).not.toContain("cp-poster-accent");
  });
});
