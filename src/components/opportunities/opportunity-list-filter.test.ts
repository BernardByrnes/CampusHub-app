import { describe, expect, it } from "vitest";
import { opportunitiesMatchingKeyword, opportunitiesOfType } from "./opportunity-list-filter";
const items=[{id:"a",type:"internship"},{id:"b",type:"scholarship"},{id:"c",type:"internship"}] as const;
describe("loaded opportunity list filter",()=>{
 it("returns original list in existing order when all types are selected",()=>{expect(opportunitiesOfType(items,"all")).toBe(items)});
 it("shows only selected type while preserving current authorized order",()=>{expect(opportunitiesOfType(items,"internship").map(x=>x.id)).toEqual(["a","c"])});
 it("returns no records for a type not present, without leaking any other rows",()=>{expect(opportunitiesOfType(items,"fellowship")).toEqual([])});
 it("falls back to checked list for invalid UI input, never contacts a new source",()=>{expect(opportunitiesOfType(items,"wrong")).toBe(items)});
});

const namedItems = [
  { id: "a", type: "internship", title: "Engineering placement", providerName: "Café Research Lab" },
  { id: "b", type: "scholarship", title: "Engineering scholarship", providerName: "Campus Guild" },
  { id: "c", type: "internship", title: "Campus placement", providerName: "Engineering Guild" },
] as const;

describe("keyword search within the loaded opportunities", () => {
  it("matches all normalized terms across the displayed title and provider in existing order", () => {
    expect(opportunitiesMatchingKeyword(namedItems, "  Guild   ENGINEERING ").map(x => x.id)).toEqual(["b", "c"]);
  });

  it("composes with the type filter rather than restoring items outside it", () => {
    const internships = opportunitiesOfType(namedItems, "internship");
    expect(opportunitiesMatchingKeyword(internships, "engineering guild").map(x => x.id)).toEqual(["c"]);
  });

  it("supports canonically equivalent Unicode names", () => {
    expect(opportunitiesMatchingKeyword(namedItems, "CAFE\u0301").map(x => x.id)).toEqual(["a"]);
  });

  it("keeps the same loaded list for blank input and reports no match for a missing term", () => {
    expect(opportunitiesMatchingKeyword(namedItems, "  ")).toBe(namedItems);
    expect(opportunitiesMatchingKeyword(namedItems, "engineering unknown")).toEqual([]);
  });
});
