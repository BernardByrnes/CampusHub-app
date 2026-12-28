"use client";

import { useCallback, useEffect, useRef, useSyncExternalStore, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import type { OpportunityCollectionItem } from "@/application/opportunities/read-opportunity";
import { OPPORTUNITY_TYPES } from "@/domain/opportunities/opportunity-vocabulary";
import {
  deadlineLabel,
  normalizeOpportunityKeyword,
  opportunitiesMatchingKeyword,
  opportunitiesOfType,
  opportunityLabels,
  opportunityListHref,
  OPPORTUNITY_KEYWORD_LIMIT,
} from "./opportunity-list-filter";

const linkStyle = "inline-flex min-h-11 items-center rounded-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950";
const fieldStyle = "min-h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-3 py-2 text-base text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950";
const keywordChangeEvent = "campushub:opportunity-keyword";
const emptyKeyword = () => "";
const noSubscription = () => () => {};
const hydrated = () => true;
const notHydrated = () => false;

function subscribeToKeyword(notify: () => void) {
  window.addEventListener("popstate", notify);
  window.addEventListener(keywordChangeEvent, notify);
  return () => {
    window.removeEventListener("popstate", notify);
    window.removeEventListener(keywordChangeEvent, notify);
  };
}

function getKeyword(tenantSlug: string,afterId:string|null): string {
  const entry = window.history.state?.campusHubOpportunityKeyword;
  return entry?.tenantSlug === tenantSlug && (entry.afterId??null)===afterId && typeof entry.keyword === "string"
    ? normalizeOpportunityKeyword(entry.keyword)
    : "";
}

export function OpportunityList({ items, tenantSlug, tenantTimezone, complete,pagination }: {
  items: readonly OpportunityCollectionItem[];
  tenantSlug: string;
  tenantTimezone: string;
  complete: boolean;
  pagination?:Readonly<{afterId:string|null;nextAfterId:string|null}>;
}) {
  const search = useSearchParams();
  const values = search?.getAll("type") ?? [];
  const filter = values.length === 1 ? OPPORTUNITY_TYPES.find(type => type === values[0]) ?? "all" : "all";
  const afterId=pagination?.afterId??null;
  const readKeyword = useCallback(() => getKeyword(tenantSlug,afterId), [tenantSlug,afterId]);
  const keyword = useSyncExternalStore(subscribeToKeyword, readKeyword, emptyKeyword);
  const searchReady = useSyncExternalStore(noSubscription, hydrated, notHydrated);
  const filterRef = useRef<HTMLSelectElement>(null);
  const keywordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (keywordRef.current) keywordRef.current.value = keyword;
  }, [keyword]);

  function updatePresentation(nextKeyword: string, type?: string) {
    // Remember only the current history entry, not the URL, a server query, or
    // persistent site storage. Back can restore it for this campus view.
    const state = { campusHubOpportunityKeyword: { tenantSlug, afterId,keyword: nextKeyword } };
    if (type === undefined) {
      window.history.replaceState(state, "");
    } else {
      const url = new URL(window.location.href);
      const selected = OPPORTUNITY_TYPES.find(item => item === type);
      if (selected) url.searchParams.set("type", selected);
      else url.searchParams.delete("type");
      window.history.replaceState(state, "", url.pathname + url.search + url.hash);
    }
    window.dispatchEvent(new Event(keywordChangeEvent));
  }

  function submitKeyword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!keywordRef.current) return;
    const next = normalizeOpportunityKeyword(keywordRef.current.value);
    keywordRef.current.value = next;
    updatePresentation(next);
  }

  function clearKeyword() {
    updatePresentation("");
    if (keywordRef.current) {
      keywordRef.current.value = "";
      keywordRef.current.focus();
    }
  }

  const shown = opportunitiesMatchingKeyword(opportunitiesOfType(items, filter), keyword);
  const nav=pagination&&(pagination.afterId||pagination.nextAfterId)?<nav aria-label="Opportunity pages" className="mt-6 flex min-w-0 flex-wrap gap-3">
    {pagination.afterId&&<Link href={opportunityListHref(tenantSlug,filter)} prefetch={false} className={linkStyle+" border border-slate-300 bg-white px-3"}>First page</Link>}
    {pagination.nextAfterId&&<Link href={opportunityListHref(tenantSlug,filter,pagination.nextAfterId)} prefetch={false} className={linkStyle+" border border-slate-300 bg-white px-3"}>More opportunities</Link>}
  </nav>:null;
  if (items.length === 0) {
    return <><p className="mt-8 rounded-xl border border-slate-200 bg-white p-5 text-slate-700">
      {complete ? (afterId?"No more active opportunities on this page.":"No active opportunities are available to you right now.") : "No eligible opportunities were found in the checked results."}
    </p>{nav}</>;
  }

  return <section aria-label="Available opportunities" className="mt-6">
    <div className="grid min-w-0 gap-4 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <form aria-label="Opportunity search" role="search" onSubmit={submitKeyword} className="min-w-0">
        <label htmlFor="opportunity-keyword" className="block text-sm font-semibold text-slate-800">Search loaded opportunities</label>
        <div className="mt-2 flex min-w-0 flex-wrap gap-2">
          <input ref={keywordRef} id="opportunity-keyword" type="search" maxLength={OPPORTUNITY_KEYWORD_LIMIT}
            aria-describedby="opportunity-keyword-help" disabled={!searchReady} className={fieldStyle + " grow basis-36"} />
          <button type="submit" disabled={!searchReady} className="min-h-11 rounded-lg bg-slate-900 px-3 py-2 font-semibold text-white hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950 disabled:opacity-60">Search</button>
        </div>
        <p id="opportunity-keyword-help" className="mt-2 text-sm text-slate-600">Search by title or provider.{pagination?" Search and type filters apply to this page.":""}</p>
      </form>
      <div className="min-w-0">
        <label htmlFor="opportunity-type-filter" className="block text-sm font-semibold text-slate-800">Filter loaded opportunities by type</label>
        <select ref={filterRef} id="opportunity-type-filter" className={fieldStyle + " mt-2"}
          value={filter} onChange={event => updatePresentation(keyword, event.target.value)}>
          <option value="all">All types</option>
          {OPPORTUNITY_TYPES.map(type => <option key={type} value={type}>{opportunityLabels[type]}</option>)}
        </select>
      </div>
    </div>
    <div className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-x-3">
      <p role="status" className="text-sm text-slate-700">{shown.length} shown{complete ? "" : " in checked results"}</p>
      {keyword && <button type="button" onClick={() => clearKeyword()} className={linkStyle}>Clear search</button>}
    </div>
    <noscript><p className="mt-2 text-sm text-slate-600">Search and changing the filter require JavaScript. <Link href={opportunityListHref(tenantSlug,undefined,afterId)} className="underline">Show all loaded types</Link>.</p></noscript>
    {shown.length === 0 ? <div className="mt-5 rounded-xl border border-slate-200 bg-white p-5">
      <p className="text-slate-700">No matching opportunities in the loaded list.</p>
      {filter !== "all" && <button type="button" onClick={() => {
        updatePresentation(keyword, "all");
        filterRef.current?.focus();
      }} className={linkStyle + " mt-2"}>Show all types</button>}
    </div> : <ul className="mt-5 space-y-4">
      {shown.map(item => <li key={item.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">{opportunityLabels[item.type]}</p>
        <h2 className="mt-1 text-xl font-semibold wrap-anywhere"><Link className={linkStyle}
          href={pagination?opportunityListHref(tenantSlug,filter,afterId).replace("/opportunities?","/opportunities/"+encodeURIComponent(item.id)+"?"):"/opportunities/" + encodeURIComponent(item.id) + "?tenant=" + encodeURIComponent(tenantSlug)}>{item.title}</Link></h2>
        <p className="text-sm text-slate-700 wrap-anywhere">{item.providerName}</p>
        <p className="mt-4 text-sm font-medium text-slate-700">Deadline: <time dateTime={item.deadline.toISOString()}>{deadlineLabel(item.deadline, tenantTimezone)}</time></p>
      </li>)}
    </ul>}
    {nav}
  </section>;
}
