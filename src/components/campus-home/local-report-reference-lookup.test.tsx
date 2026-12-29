import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { findVisibleReportReference, LocalReportReferenceLookup } from "./local-report-reference-lookup";

const own = "c983777a-cc10-43a5-a4bf-e31ec98cad22";
const other = "b1588da4-4a42-4c7b-b2a9-faa2e45675b4";

describe("local Reports reference lookup", () => {
  it("accepts one whole visible reference with optional surrounding whitespace", () => {
    expect(findVisibleReportReference(" " + own.toUpperCase() + " ", [own])).toEqual({
      kind: "match", headingId: "local-report-" + own,
    });
  });

  it("returns the same unavailable result for an unlisted reference and an empty queue", () => {
    expect(findVisibleReportReference(other, [own])).toEqual({ kind: "missing" });
    expect(findVisibleReportReference(own, [])).toEqual({ kind: "missing" });
  });

  it("finds an already visible financial-harm case using its separate heading and never resolves ambiguous references", () => {
    expect(findVisibleReportReference(other.toUpperCase(), [own], [other])).toEqual({ kind: "match", headingId: "local-serious-report-" + other });
    expect(findVisibleReportReference(own, [own], [own])).toEqual({ kind: "missing" });
    expect(findVisibleReportReference(own, [], [other])).toEqual({ kind: "missing" });
    expect(findVisibleReportReference(own, [own], [other])).toEqual({ kind: "match", headingId: "local-report-" + own });
  });

  it("does not allow partial, malformed, excessively long, combined or path-shaped lookup", () => {
    for (const value of ["", own.slice(0, 15), "x".repeat(65), own + " " + other, "#local-report-" + own, "/" + own]) {
      expect(findVisibleReportReference(value, [own])).toEqual({ kind: "invalid" });
    }
  });

  it("adds no unenhanced lookup form or references to the server-rendered HTML", () => {
    expect(renderToStaticMarkup(<LocalReportReferenceLookup visibleReferences={[own]} />)).toBe("");
  });
});
