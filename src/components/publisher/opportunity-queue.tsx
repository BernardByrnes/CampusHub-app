"use client";

import { useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { OPPORTUNITY_TYPES, OPPORTUNITY_LIFECYCLES } from "@/domain/opportunities/opportunity-vocabulary";
import { opportunityLabels } from "@/components/opportunities/opportunity-list-filter";
import { filterOpportunityQueueRows, opportunityQueueQueryLimit, opportunityReviewStateLabel, type OpportunityQueueRow } from "./opportunity-queue-filter";

type Entry = OpportunityQueueRow & Readonly<{ content: ReactNode }>;
const subscribe = () => () => {};
const client = () => true;
const server = () => false;
const fieldClass = "min-h-11 w-full min-w-0 rounded-lg border border-slate-500 bg-white px-3 py-2 text-base text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2";
const clearClass = "inline-flex min-h-11 max-w-full items-center rounded-sm font-semibold text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4";

export function OpportunityQueue({
  entries, mode, hasOlder = false, emptyMessage,
}: Readonly<{ entries: readonly Entry[]; mode: "drafts" | "review"; hasOlder?: boolean; emptyMessage: string }>) {
  const hydrated = useSyncExternalStore(subscribe, client, server);
  const inputId = useId();
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const isDrafts = mode === "drafts";
  const categories = isDrafts ? OPPORTUNITY_TYPES : OPPORTUNITY_LIFECYCLES;
  const shown = filterOpportunityQueueRows(entries, query, category, categories);
  const visible = new Set(shown.map(row=>row.id));
  const filtering = query.trim() !== "" || category !== "all";
  const title = isDrafts ? "Drafts" : "Current fictional opportunities";
  const summary = filtering ? `${shown.length} of ${entries.length} shown` : `${entries.length}${hasOlder?"+":""} shown`;
  const categoryLabel = isDrafts ? "Opportunity type" : "Publication status";
  const empty = isDrafts ? "No drafts on this page match those filters." : "No opportunities in this review queue match those filters.";

  return <section aria-label={title} className="mt-5 min-w-0">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-semibold">{title}</h2>
      <span role="status" className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700">{summary}</span>
    </div>
    {hydrated && entries.length>0 && <div className="mb-4 rounded-xl border border-slate-200 bg-white p-4">
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        <div className="min-w-0">
          <label htmlFor={inputId} className="block font-semibold">Find {isDrafts?"a draft":"an opportunity"}</label>
          <p id={inputId+"-hint"} className="mt-1 text-sm leading-6 text-slate-600">{isDrafts?"Search titles on this page. Older drafts are on other pages.":"Search titles already in your current review queue."}</p>
          <input id={inputId} ref={search} type="search" maxLength={opportunityQueueQueryLimit} value={query}
            onChange={event=>setQuery(event.currentTarget.value)} autoComplete="off"
            aria-describedby={inputId+"-hint"} aria-controls={inputId+"-results"} className={fieldClass+" mt-2"}/>
        </div>
        <div className="min-w-0">
          <label htmlFor={inputId+"-category"} className="block font-semibold">{categoryLabel}</label>
          <select id={inputId+"-category"} aria-controls={inputId+"-results"} value={category}
            onChange={event=>setCategory(event.currentTarget.value)} className={fieldClass+" mt-2"}>
            <option value="all">{isDrafts?"All types":"All statuses"}</option>
            {categories.map(value=><option key={value} value={value}>{isDrafts ? opportunityLabels[value as keyof typeof opportunityLabels] : opportunityReviewStateLabel(value)}</option>)}
          </select>
        </div>
      </div>
      {filtering && <button type="button" className={clearClass+" mt-3"} onClick={()=>{setQuery("");setCategory("all");search.current?.focus();}}>Clear filters</button>}
    </div>}
    <div id={inputId+"-results"}>
      {shown.length===0 && <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-700">{filtering?empty:emptyMessage}</p>}
      {/* Keep existing authorized review forms mounted while filtering; only visibility changes.
          No client action, data lookup, URL, storage or permission is introduced. */}
      {isDrafts ? <ul className={shown.length?"divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white":"hidden"}>
        {entries.map(entry=><li key={entry.id} hidden={!visible.has(entry.id)} className={visible.has(entry.id)?"flex flex-wrap items-center justify-between gap-4 p-5":"hidden"}>{entry.content}</li>)}
      </ul> : <div className="space-y-4">
        {entries.map(entry=><div key={entry.id} hidden={!visible.has(entry.id)} className={!visible.has(entry.id)?"hidden":undefined}>{entry.content}</div>)}
      </div>}
    </div>
  </section>;
}
