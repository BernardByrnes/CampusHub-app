"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { LocalMyReportReference } from "./local-my-report-reference";

const labels = {
  pending: "Pending review",
  closed: "Closed",
  held_content: "Notice held from local student view",
  held_independent: "Held for independent review",
} as const;
type ReportStatus = keyof typeof labels;
type ReceiptFilter = "all" | "awaiting" | "reviewed";
type Receipt = Readonly<{ caseId: string; kind: "notice" | "complaint"; category: string; status: ReportStatus }>;
const subscribe = () => () => {};
const client = () => true;
const server = () => false;

export function filterOwnReportReceipts<T extends Pick<Receipt, "status">>(receipts: readonly T[], filter: ReceiptFilter): readonly T[] {
  if (filter === "all") return receipts;
  return receipts.filter((receipt) =>
    filter === "awaiting"
      ? receipt.status === "pending" || receipt.status === "held_independent"
      : receipt.status === "closed" || receipt.status === "held_content"
  );
}

export function LocalMyReportList({ rows, ordinaryOnly=false }: Readonly<{ rows: readonly Receipt[]; ordinaryOnly?: boolean }>) {
  const hydrated = useSyncExternalStore(subscribe, client, server);
  const id = useId();
  const [filter, setFilter] = useState<ReceiptFilter>("all");
  const shown = filterOwnReportReceipts(rows, filter);
  const empty = filter === "awaiting" ? ordinaryOnly?"No ordinary reports are awaiting review.":"No reports are awaiting review." : ordinaryOnly?"No ordinary reports have a recorded decision yet.":"No reports have a recorded decision yet.";

  return (
    <section aria-labelledby={id + "-heading"} className="my-6 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
      <h2 id={id + "-heading"} className="text-xl font-semibold">{ordinaryOnly?"Publication reports and administrator complaints":"Your reports"}</h2>
      {rows.length === 0 ? <p role="status" className="mt-3 text-sm">{ordinaryOnly?"No publication reports or administrator complaints yet.":"No reports submitted yet."}</p> : (
        <>
          {hydrated && (
            <div className="mt-3 flex min-w-0 flex-wrap items-end gap-2">
              <div className="min-w-0">
                <label htmlFor={id + "-filter"} className="block text-sm font-semibold">Show reports</label>
                <select
                  id={id + "-filter"}
                  value={filter}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setFilter(value === "awaiting" || value === "reviewed" ? value : "all");
                  }}
                  aria-controls={id + "-results"}
                  className="mt-1 min-h-11 max-w-full rounded-lg border border-slate-600 bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2"
                >
                  <option value="all">All reports</option>
                  <option value="awaiting">Awaiting review</option>
                  <option value="reviewed">Reviewed</option>
                </select>
              </div>
              <p role="status" className="pb-2 text-sm text-slate-700">{shown.length} of {rows.length} shown</p>
            </div>
          )}
          <div id={id + "-results"}>
            {shown.length === 0 ? <p className="mt-3 text-sm">{empty}</p> : (
              <ul className="mt-3 grid gap-3">
                {shown.map((receipt) => (
                  <li key={receipt.caseId} className="min-w-0 rounded border p-3">
                    <p className="font-semibold">{receipt.kind === "notice" ? "Publication report" : "Administrator complaint"}</p>
                    <p className="mt-1 text-sm capitalize">{receipt.category.replaceAll("_", " ")}</p>
                    <LocalMyReportReference reference={receipt.caseId} />
                    <p className="mt-2 font-semibold">{labels[receipt.status]}</p>
                    {receipt.status === "held_independent" && <p className="text-sm">No independent fictional administrator is currently eligible. No external escalation was sent.</p>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
