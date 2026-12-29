import {describe,it,expect} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {CategoryArt,categoryArtKey,Notice,EventSkeleton,EventCard,FieldError,categoryKeys} from "./static";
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
});
