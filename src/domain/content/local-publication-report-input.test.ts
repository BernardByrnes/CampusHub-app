import { describe, expect, it } from "vitest";
import { parseLocalReportInput } from "./local-publication-report-input";

function form(reason: string, note = "") {
  const data = new FormData();
  data.set("reason",reason);
  data.set("note",note);
  return data;
}

describe("ordinary report input", () => {
  it("accepts each displayed reason and optional plain note", () => {
    for (const reason of ["incorrect_information","inappropriate_content","other"]) {
      expect(parseLocalReportInput(form(reason))).toEqual({ reason, note:null });
      expect(parseLocalReportInput(form(reason,"  Fictional note  "))).toEqual({ reason,note:"Fictional note" });
    }
  });
  it("honors the displayed character limit and reason selection", () => {
    expect(parseLocalReportInput(form("", ""))).toBeNull();
    expect(parseLocalReportInput(form("other", "a".repeat(300)))?.note?.length).toBe(300);
    expect(parseLocalReportInput(form("other", "a".repeat(301)))).toBeNull();
  });
  it("rejects malformed or duplicate inputs rather than changing the received report", () => {
    const duplicate=form("other","Fictional note");
    duplicate.append("reason","incorrect_information");
    expect(parseLocalReportInput(duplicate)).toBeNull();
    expect(parseLocalReportInput(form("not an option"))).toBeNull();
  });
});
