"use client";

import Link from "next/link";
import { useId, useRef, useState, useSyncExternalStore } from "react";

type DraftListRow = Readonly<{
  id: string;
  title: string;
  version: number;
  campusLabel: string;
  startsUtc: string;
  editHref: string;
  reviewHref: string | null;
}>;
const queryLimit = 80;
const subscribe = () => () => {};
const client = () => true;
const server = () => false;
const searchText = (value: string) => value.normalize("NFC").trim().toLowerCase();

export function filterCurrentEventDrafts<T extends Pick<DraftListRow, "title" | "campusLabel">>(drafts: readonly T[], query: string): readonly T[] {
  const needle = searchText(query.slice(0, queryLimit));
  if (!needle) return drafts;
  return drafts.filter((draft) => [draft.title, draft.campusLabel].some((label) => searchText(label).includes(needle)));
}

export function EventDraftList({
  drafts, hasOlderDrafts, emptyMessage, linkClass,
}: Readonly<{ drafts: readonly DraftListRow[]; hasOlderDrafts: boolean; emptyMessage: string; linkClass: string }>) {
  const hydrated = useSyncExternalStore(subscribe, client, server);
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const shown = filterCurrentEventDrafts(drafts, query);
  const filtering = Boolean(searchText(query));
  const summary = filtering ? `${shown.length} of ${drafts.length} shown` : `${drafts.length}${hasOlderDrafts ? "+" : ""} shown`;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 id="draft-list" className="text-xl font-semibold">Drafts</h2>
        <span role="status" className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700">{summary}</span>
      </div>
      {hydrated && drafts.length > 1 && (
        <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4">
          <label htmlFor={inputId} className="block font-semibold">Find a draft on this page</label>
          <p id={inputId + "-hint"} className="mt-1 text-sm text-slate-700">Search by title or campus. Older drafts are on other pages.</p>
          <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
            <input
              ref={input}
              id={inputId}
              type="search"
              maxLength={queryLimit}
              value={query}
              autoComplete="off"
              aria-describedby={inputId + "-hint"}
              aria-controls={inputId + "-results"}
              onChange={(event) => setQuery(event.currentTarget.value)}
              className="min-h-11 w-full min-w-0 rounded-lg border border-slate-600 bg-white px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 sm:w-auto sm:flex-1"
            />
            {query && <button type="button" className={linkClass} onClick={() => { setQuery(""); input.current?.focus(); }}>Clear search</button>}
          </div>
        </div>
      )}
      <div id={inputId + "-results"}>
        {shown.length === 0 ? (
          <p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm leading-6 text-slate-600">
            {filtering ? "No drafts on this page match that search." : emptyMessage}
          </p>
        ) : (
          <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
            {shown.map((draft) => (
              <li key={draft.id} className="flex flex-wrap items-center justify-between gap-4 p-5 sm:flex-nowrap">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-600">Draft · Version {draft.version}</p>
                  <h3 className="mt-1 wrap-anywhere text-lg font-semibold">{draft.title}</h3>
                  <p className="mt-1 wrap-anywhere text-sm text-slate-600">{draft.campusLabel} · {draft.startsUtc}</p>
                </div>
                <div className="flex min-w-0 flex-wrap gap-2">
                  <Link href={draft.editHref} prefetch={false} className={linkClass} aria-label={"Edit " + draft.title}>Edit draft</Link>
                  {draft.reviewHref && <Link href={draft.reviewHref} prefetch={false} className={linkClass}>Review to publish</Link>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
