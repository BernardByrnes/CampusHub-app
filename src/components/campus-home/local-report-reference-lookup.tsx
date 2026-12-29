"use client";

import { useId, useState, useSyncExternalStore, type FormEvent } from "react";

const referencePattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const subscribe = () => () => {};
const client = () => true;
const server = () => false;

export type LocalReportLookupResult =
  | { kind: "invalid" }
  | { kind: "missing" }
  | { kind: "match"; headingId: string };

export function findVisibleReportReference(raw: string, visibleReferences: readonly string[], visibleSeriousReferences: readonly string[] = []): LocalReportLookupResult {
  if (raw.length > 64) return { kind: "invalid" };
  const reference = raw.trim().toLowerCase();
  if (!referencePattern.test(reference)) return { kind: "invalid" };
  const ordinary = visibleReferences.includes(reference);
  const serious = visibleSeriousReferences.includes(reference);
  // Never infer a different scope or select an ambiguous case.
  return ordinary === serious ? { kind: "missing" } : { kind: "match", headingId: `${serious ? "local-serious-report" : "local-report"}-${reference}` };
}

export function LocalReportReferenceLookup({ visibleReferences, visibleSeriousReferences = [] }: Readonly<{ visibleReferences: readonly string[]; visibleSeriousReferences?: readonly string[] }>) {
  const hydrated = useSyncExternalStore(subscribe, client, server);
  const inputId = useId();
  const [value, setValue] = useState("");
  const [message, setMessage] = useState("");

  if (!hydrated || (visibleReferences.length === 0 && visibleSeriousReferences.length === 0)) return null;

  function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const match = findVisibleReportReference(value, visibleReferences, visibleSeriousReferences);
    if (match.kind === "invalid") {
      setMessage("Enter the full report reference.");
      return;
    }
    const heading = match.kind === "match" ? document.getElementById(match.headingId) : null;
    if (!heading) {
      setMessage("No matching report in this queue.");
      return;
    }
    setMessage("Report found in this queue.");
    heading.focus();
  }

  return (
    <form onSubmit={lookup} className="mt-5 rounded-xl border border-slate-200 bg-white p-4" aria-label="Find a report">
      <label htmlFor={inputId} className="block font-semibold">Find a report by reference</label>
      <p id={inputId + "-hint"} className="mt-1 text-sm text-slate-700">Search the reports already visible in this queue.</p>
      <div className="mt-2 flex min-w-0 flex-col gap-2 sm:flex-row">
        <input
          id={inputId}
          type="search"
          autoComplete="off"
          spellCheck={false}
          maxLength={64}
          aria-describedby={inputId + "-hint"}
          value={value}
          onChange={(event) => { setValue(event.currentTarget.value); setMessage(""); }}
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-slate-600 px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-2"
        />
        <button type="submit" className="min-h-11 rounded-lg bg-slate-950 px-4 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950">Find report</button>
      </div>
      <p role="status" className={message ? "mt-2 text-sm text-slate-700" : "sr-only"}>{message}</p>
    </form>
  );
}
