import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EventDraftList, filterCurrentEventDrafts } from "./event-draft-list";

const rows = [
  { id: "one", title: "Library opening", campusLabel: "Main Campus", version: 1, startsUtc: "2027-01-04 10:30 UTC", editHref: "/publisher/events?draft=one", reviewHref: "/publisher/events?publish=one" },
  { id: "two", title: "First-year orientation", campusLabel: "North Campus", version: 2, startsUtc: "2027-01-05 10:30 UTC", editHref: "/publisher/events?draft=two", reviewHref: null },
];

describe("search inside the latest authorized event draft page", () => {
  it("filters the received title and campus labels without changing ordering", () => {
    expect(filterCurrentEventDrafts(rows, " ORIENTATION ")).toEqual([rows[1]]);
    expect(filterCurrentEventDrafts(rows, "main CAMPUS")).toEqual([rows[0]]);
    expect(filterCurrentEventDrafts(rows, "campus")).toEqual(rows);
  });
  it("does not treat other values, link targets or missing drafts as results", () => {
    for (const query of ["10:30", "draft=one", "foreign", "x".repeat(81)]) expect(filterCurrentEventDrafts(rows, query)).toEqual([]);
  });
  it("uses the exact received list when the search is cleared", () => {
    expect(filterCurrentEventDrafts(rows, " \t ")).toBe(rows);
  });
  it("server-renders all existing authorized links without a dead search control", () => {
    const html = renderToStaticMarkup(<EventDraftList drafts={rows} hasOlderDrafts emptyMessage="No drafts" linkClass="test-link" />);
    expect(html).toContain("2+ shown");
    expect(html).toContain('aria-label="Edit Library opening"');
    expect(html).toContain('aria-label="Edit First-year orientation"');
    expect(html).toContain("/publisher/events?publish=one");
    expect(html).not.toContain("/publisher/events?publish=two");
    expect(html).not.toContain('type="search"');
  });
});
