import { describe, expect, it } from "vitest";
import { browseCampusUpdates, campusUpdatesHref, filterCampusUpdateCards, normalizeCampusUpdatesQuery, publicationCardHref } from "./campus-updates-browse";

describe("bounded existing Campus updates view", () => {
  it("accepts only the closed browse mode and normalizes a bounded plain query", () => {
    expect(browseCampusUpdates("updates")).toBe(true);
    expect(browseCampusUpdates(["updates"])).toBe(false);
    expect(browseCampusUpdates(undefined)).toBe(false);
    expect(normalizeCampusUpdatesQuery("  notice  ")).toBe("notice");
    expect(normalizeCampusUpdatesQuery(["notice"])).toBe("");
    expect(normalizeCampusUpdatesQuery("🎓".repeat(81))).toBe("🎓".repeat(80));
  });
  it("matches only already-readable visible fields, preserving order and the source list", () => {
    const cards = [
      { title: "Orientation", authorOfficeLabel: "Registrar", excerpt: "Bring your schedule" },
      { title: "Guild news", authorOfficeLabel: "Guild", excerpt: "Orientation volunteers" },
      { title: "Sport", authorOfficeLabel: "Coach", excerpt: "Football" },
    ];
    expect(filterCampusUpdateCards(cards, " orientation ")).toEqual(cards.slice(0,2));
    expect(filterCampusUpdateCards(cards, "REGISTRAR")).toEqual(cards.slice(0,1));
    expect(filterCampusUpdateCards(cards, "not listed")).toEqual([]);
    expect(filterCampusUpdateCards(cards, "")).toBe(cards);
  });
  it("uses fixed destinations and preserves the compact Home/direct return defaults", () => {
    expect(campusUpdatesHref("campus-a","cursor")).toBe("/?tenant=campus-a&cursor=cursor");
    expect(campusUpdatesHref("campus-a","cursor",true,"Guild news")).toBe("/?tenant=campus-a&cursor=cursor&view=updates&q=Guild%20news");
    expect(campusUpdatesHref("campus-a",undefined,true)).toBe("/?tenant=campus-a&view=updates");
    expect(publicationCardHref("campus-a","pub","cursor")).toBe("/publications/pub?tenant=campus-a&fromCursor=cursor");
    expect(publicationCardHref("campus-a","pub","cursor",true,"Guild news")).toBe("/publications/pub?tenant=campus-a&fromCursor=cursor&fromView=updates&fromQ=Guild%20news");
  });
});
