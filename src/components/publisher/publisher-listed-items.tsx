"use client";

import { Fragment, useId, useRef, useState, type ReactNode } from "react";

type ListedItem = Readonly<{ id: string; visibleFields: readonly string[]; row: ReactNode }>;

/** Search the text already displayed by the authorized list. No request,
 * URL, storage, hidden draft body, or additional server read is needed. */
export function PublisherListedItems({ label, fields, items }: Readonly<{ label: string; fields: string; items: readonly ListedItem[] }>) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const normalized = query.trim().toLocaleLowerCase("en");
  const visible = normalized
    ? items.filter(item => item.visibleFields.some(field => field.toLocaleLowerCase("en").includes(normalized)))
    : items;
  return <div className="min-w-0">
    <div className="mb-4 min-w-0 rounded-xl border border-slate-200 bg-white p-4">
      <label htmlFor={id} className="block text-sm font-semibold">{label}</label>
      <p id={id + "-help"} className="mt-1 text-sm leading-6 text-slate-600">Search this page only by {fields}.</p>
      <div className="mt-2 flex min-w-0 flex-wrap items-center gap-2">
        <input ref={input} id={id} type="search" maxLength={80} value={query} aria-describedby={id + "-help"}
          onChange={event => setQuery(event.currentTarget.value)}
          className="min-h-11 w-full min-w-0 flex-1 rounded-lg border border-slate-500 px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950 sm:basis-64" />
        {query !== "" && <button type="button" className="inline-flex min-h-11 shrink-0 items-center rounded-lg border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2"
          onClick={() => { setQuery(""); input.current?.focus(); }}>Clear search</button>}
      </div>
      <p role="status" className="mt-2 text-sm text-slate-700">{visible.length} of {items.length} listed items</p>
    </div>
    {visible.length === 0
      ? <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-700">No listed items match your search.</p>
      : <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">{visible.map(item => <Fragment key={item.id}>{item.row}</Fragment>)}</ul>}
  </div>;
}
