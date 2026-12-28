import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LocalMyReportList, filterOwnReportReceipts } from "./local-my-report-list";

const rows = [
  { caseId: "pending-ref", kind: "notice", category: "incorrect_information", status: "pending" },
  { caseId: "closed-ref", kind: "complaint", category: "conflict_of_interest", status: "closed" },
  { caseId: "hold-ref", kind: "notice", category: "inappropriate_content", status: "held_content" },
  { caseId: "independent-ref", kind: "complaint", category: "conflict_of_interest", status: "held_independent" },
] as const;

describe("student private report status filter", () => {
  it("retains the original own receipts and their order under All", () => {
    expect(filterOwnReportReceipts(rows, "all")).toBe(rows);
  });
  it("distinguishes an independent hold before review from a notice held after a decision", () => {
    expect(filterOwnReportReceipts(rows, "awaiting")).toEqual([rows[0], rows[3]]);
    expect(filterOwnReportReceipts(rows, "reviewed")).toEqual([rows[1], rows[2]]);
  });
  it("server-renders all original statuses and copyable text with no dead filter controls", () => {
    const html = renderToStaticMarkup(<LocalMyReportList rows={rows} />);
    for (const row of rows) expect(html).toContain(row.caseId);
    expect(html).toContain("No external escalation was sent.");
    expect(html).not.toContain("<select");
  });
  it("labels the ordinary lane separately when financial-harm reports have their own panel",()=>{const html=renderToStaticMarkup(<LocalMyReportList rows={[]} ordinaryOnly/>);expect(html).toContain("Publication reports and administrator complaints");expect(html).toContain("No publication reports or administrator complaints yet.");expect(html).not.toContain("No reports submitted yet.")});
  it("keeps the no-reports message and offers no false activity", () => {
    const html = renderToStaticMarkup(<LocalMyReportList rows={[]} />);
    expect(html).toContain("No reports submitted yet.");
    expect(html).not.toContain("<select");
  });
});
