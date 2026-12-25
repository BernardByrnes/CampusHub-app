import { describe, expect, it } from "vitest";
import { opportunitiesOfType } from "./opportunity-list-filter";
const items=[{id:"a",type:"internship"},{id:"b",type:"scholarship"},{id:"c",type:"internship"}] as const;
describe("loaded opportunity list filter",()=>{
 it("returns original list in existing order when all types are selected",()=>{expect(opportunitiesOfType(items,"all")).toBe(items)});
 it("shows only selected type while preserving current authorized order",()=>{expect(opportunitiesOfType(items,"internship").map(x=>x.id)).toEqual(["a","c"])});
 it("returns no records for a type not present, without leaking any other rows",()=>{expect(opportunitiesOfType(items,"fellowship")).toEqual([])});
 it("falls back to checked list for invalid UI input, never contacts a new source",()=>{expect(opportunitiesOfType(items,"wrong")).toBe(items)});
});
