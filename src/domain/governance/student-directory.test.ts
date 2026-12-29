import { describe, expect, it } from "vitest";
import { parseStudentDirectoryForm } from "./student-directory";

const id = "11111111-1111-4111-8111-111111111111";
function form(fields: Record<string, string | undefined> = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ name: "", campus: "", status: "", ...fields })) if (value !== undefined) data.set(key, value);
  return data;
}

describe("private student membership search request", () => {
  it("retains only bounded name, campus and lifecycle filters", () => {
    expect(parseStudentDirectoryForm(form({ name: "  Hélène  ", campus: id, status: "pending_review" })))
      .toEqual({ name: "Hélène", campus: id, status: "pending_review" });
  });
  it.each(["next", "previous"])("accepts the %s direction only with an opaque record anchor", direction => {
    expect(parseStudentDirectoryForm(form({ direction, anchor: id })))
      .toMatchObject({ cursor: { anchor: id, direction } });
    expect(parseStudentDirectoryForm(form({ direction }))).toBeNull();
    expect(parseStudentDirectoryForm(form({ direction, anchor: "bad" }))).toBeNull();
  });
  it.each([
    { name: "a".repeat(81) }, { name: "a\nb" }, { status: "alumni" },
    { campus: "unknown" }, { direction: "other", anchor: id }, { tenantId: id }, { limit: "10000" },
  ])("refuses unbounded, invalid or client authority inputs", fields => {
    expect(parseStudentDirectoryForm(form(fields))).toBeNull();
  });
  it("rejects duplicate values and unexpected binary payloads", () => {
    const f = form(); f.append("name", "duplicate");
    expect(parseStudentDirectoryForm(f)).toBeNull();
    f.set("name", new Blob(["file"]));
    expect(parseStudentDirectoryForm(f)).toBeNull();
  });
});
