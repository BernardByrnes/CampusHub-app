import { describe, expect, it } from "vitest";
import { matchesOpportunityBoardFilter, parseOpportunityBoardFilter } from "./opportunity-search";

describe("fictional opportunity board search", () => {
  it("normalizes bounded terms and checks every term across title and provider", () => {
    const filter = parseOpportunityBoardFilter("scholarship", "  Café  Foundation  ");
    expect(filter).toEqual({ type: "scholarship", terms: ["café", "foundation"] });
    const row = {type:"scholarship" as const, title:"Cafe\u0301 Award", providerName:"Made-Up Foundation"};
    expect(matchesOpportunityBoardFilter(row, filter!)).toBe(true);
    expect(matchesOpportunityBoardFilter({ ...row, type:"internship" }, filter!)).toBe(false);
    expect(matchesOpportunityBoardFilter({ ...row, providerName:"Other group" }, filter!)).toBe(false);
  });
  it("treats punctuation literally and never expands wildcard-shaped input", () => {
    const filter = parseOpportunityBoardFilter(null, "10%");
    expect(matchesOpportunityBoardFilter({type:"internship", title:"10 places", providerName:"Campus Labs"}, filter!)).toBe(false);
    expect(matchesOpportunityBoardFilter({type:"internship", title:"10% tuition award", providerName:"Campus Labs"}, filter!)).toBe(true);
  });
  it.each([
    [null, "x".repeat(81)], [null, "x x x x x x x x x"], [null, "test\u0000term"],
    [["internship"], "campus"], ["unrecognized", "campus"], [null, ["campus"]],
  ])("rejects invalid type or text rather than broadening it", (type, keyword) => {
    expect(parseOpportunityBoardFilter(type, keyword)).toBeNull();
  });
  it("uses an explicit no-type, no-keyword representation", () => {
    expect(parseOpportunityBoardFilter(null, " ")).toEqual({ type: null, terms: [] });
  });
});
