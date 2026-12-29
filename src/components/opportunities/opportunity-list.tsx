"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { CampusButton, CampusCard, CampusLabel, CampusSelect } from "@/components/ui/campus-controls";
import type { OpportunityCollectionItem } from "@/application/opportunities/read-opportunity";
import { OPPORTUNITY_TYPES, type OpportunityType } from "@/domain/opportunities/opportunity-vocabulary";
import { isUuid } from "@/domain/identifiers/uuid";
import { opportunityBoardType, parseOpportunityBoardFilter } from "@/domain/opportunities/opportunity-search";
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
type HostedSearch = Readonly<{
  keyword: string; afterId: string | null; nextAfterId: string | null;
  complete: boolean; items: readonly OpportunityCollectionItem[]; unavailable: boolean;
  needsReload?: boolean;
}>;

function hostedItems(value: unknown): OpportunityCollectionItem[] | null {
  if (!Array.isArray(value) || value.length > 20) return null;
  const items: OpportunityCollectionItem[] = [];
  for (const row of value) {
    if (!row || !isUuid(row.id) || typeof row.title !== "string" || typeof row.providerName !== "string" ||
        typeof row.deadline !== "string" || row.state !== "active") return null;
    const type = opportunityBoardType(row.type);
    const deadline = new Date(row.deadline);
    if (!type || !Number.isFinite(deadline.getTime())) return null;
    items.push({ id: row.id, type, title: row.title, providerName: row.providerName, deadline, state: "active" });
  }
  return items;
}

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

export function OpportunityList({ items, tenantSlug, tenantTimezone, complete,pagination,hostedType }: {
  items: readonly OpportunityCollectionItem[];
  tenantSlug: string;
  tenantTimezone: string;
  complete: boolean;
  pagination?:Readonly<{afterId:string|null;nextAfterId:string|null}>;
  hostedType?: OpportunityType | null;
}) {
  const search = useSearchParams();
  const values = search?.getAll("type") ?? [];
  const hosted = hostedType !== undefined;
  const filter = hosted ? hostedType ?? "all" : values.length === 1 ? opportunityBoardType(values[0]) ?? "all" : "all";
  const [hostedSearch, setHostedSearch] = useState<HostedSearch | null>(null);
  const [pending, beginSearch] = useTransition();
  const afterId=pagination?.afterId??null;
  const readKeyword = useCallback(() => hosted ? "" : getKeyword(tenantSlug,afterId), [hosted,tenantSlug,afterId]);
  const loadedKeyword = useSyncExternalStore(subscribeToKeyword, readKeyword, emptyKeyword);
  const keyword = hosted ? hostedSearch?.keyword ?? "" : loadedKeyword;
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

  function searchBoard(text: string, anchor: string | null) {
    if (pending || hostedType === undefined) return;
    beginSearch(async () => {
      const invalid: HostedSearch = { keyword: text, afterId: anchor, nextAfterId: null, complete: false, items: [], unavailable: true };
      try {
        const scope = parseOpportunityBoardFilter(hostedType, text);
        if (!scope?.terms.length) { setHostedSearch(invalid); return; }
        const response = await fetch("/api/local/opportunity-read", {
          method: "POST", cache: "no-store", credentials: "same-origin", redirect: "error",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tenant: tenantSlug, type: hostedType, keyword: text, afterId: anchor }),
        });
        if (!response.ok) {
          setHostedSearch({ ...invalid, needsReload:[403,404].includes(response.status) });
          return;
        }
        const result = await response.json();
        const matching = hostedItems(result?.opportunities);
        if (!matching || typeof result.complete !== "boolean" ||
            (result.nextAfterId !== null && !isUuid(result.nextAfterId))) { setHostedSearch(invalid); return; }
        setHostedSearch({ ...invalid, complete: result.complete, nextAfterId: result.nextAfterId, items: matching, unavailable: false });
      } catch { setHostedSearch(invalid); }
    });
  }

  function submitKeyword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!keywordRef.current) return;
    const next = normalizeOpportunityKeyword(keywordRef.current.value);
    keywordRef.current.value = next;
    if (hosted) {
      if (next === "") setHostedSearch(null);
      else searchBoard(next, null);
    } else updatePresentation(next);
  }

  function clearKeyword() {
    if (hosted) setHostedSearch(null);
    else updatePresentation("");
    if (keywordRef.current) {
      keywordRef.current.value = "";
      keywordRef.current.focus();
    }
  }

  const shown = hosted ? hostedSearch?.items ?? items : opportunitiesMatchingKeyword(opportunitiesOfType(items, filter), keyword);
  const checkedComplete = hostedSearch?.complete ?? complete;
  const nav = hostedSearch ? (hostedSearch.afterId || hostedSearch.nextAfterId) && !hostedSearch.unavailable &&
      <nav aria-label="Opportunity search pages" className="mt-6 flex min-w-0 flex-wrap gap-3">
        {hostedSearch.afterId && <button type="button" disabled={pending} onClick={()=>searchBoard(keyword,null)} className={linkStyle+" border border-slate-300 bg-white px-3"}>First search page</button>}
        {hostedSearch.nextAfterId && <button type="button" disabled={pending} onClick={()=>searchBoard(keyword,hostedSearch.nextAfterId)} className={linkStyle+" border border-slate-300 bg-white px-3"}>More matching opportunities</button>}
      </nav>
    : pagination&&(pagination.afterId||pagination.nextAfterId)?<nav aria-label="Opportunity pages" className="mt-6 flex min-w-0 flex-wrap gap-3">
    {pagination.afterId&&<Link href={opportunityListHref(tenantSlug,filter)} prefetch={false} className={linkStyle+" border border-slate-300 bg-white px-3"}>First page</Link>}
    {pagination.nextAfterId&&<Link href={opportunityListHref(tenantSlug,filter,pagination.nextAfterId)} prefetch={false} className={linkStyle+" border border-slate-300 bg-white px-3"}>More opportunities</Link>}
  </nav>:null;
  if (!hosted && items.length === 0) {
    return <><p className="mt-8 rounded-xl border border-slate-200 bg-white p-5 text-slate-700">
      {complete ? (afterId?"No more active opportunities on this page.":"No active opportunities are available to you right now.") : "No eligible opportunities were found in the checked results."}
    </p>{nav}</>;
  }

  return <section aria-label="Available opportunities" aria-busy={pending} className="mt-6">
    <CampusCard variant="list" className="learner-opportunity-controls" aria-label="Opportunity filters">
      {hosted && <form action="/opportunities" method="get" className="learner-opportunity-type-form">
        <input type="hidden" name="tenant" value={tenantSlug} />
        <CampusLabel className="cp-label" htmlFor="opportunity-board-type">Filter the board by type</CampusLabel>
        <div className="learner-opportunity-field-row">
          <CampusSelect id="opportunity-board-type" name="type" defaultValue={hostedType ?? ""} className="learner-opportunity-select">
            <option value="">All types</option>
            {OPPORTUNITY_TYPES.map(type => <option key={type} value={type}>{opportunityLabels[type]}</option>)}
          </CampusSelect>
          <CampusButton variant="outline" className="learner-type-submit" type="submit">Apply type filter</CampusButton>
        </div>
      </form>}
      <form aria-label="Opportunity search" role="search" onSubmit={submitKeyword} className="learner-opportunity-keyword-form">
        <label htmlFor="opportunity-keyword" className="cp-label block text-sm font-semibold text-slate-800">{hosted ? "Search the opportunity board" : "Search loaded opportunities"}</label>
        <div className="learner-opportunity-field-row">
          <input ref={keywordRef} id="opportunity-keyword" type="search" maxLength={OPPORTUNITY_KEYWORD_LIMIT}
            aria-describedby="opportunity-keyword-help" disabled={!searchReady || pending} className={fieldStyle + " grow basis-36"} />
          <CampusButton variant="collectionSubmit" type="submit" disabled={!searchReady || pending}>Search</CampusButton>
        </div>
        <p id="opportunity-keyword-help" className="cp-caption mt-2 text-sm text-slate-600">Search by title or provider.{hosted ? " Searches available listings across all pages." : pagination ? " Search and type filters apply to this page." : ""}</p>
      </form>
      {!hosted && <div className="min-w-0">
        <label htmlFor="opportunity-type-filter" className="block text-sm font-semibold text-slate-800">Filter loaded opportunities by type</label>
        <select ref={filterRef} id="opportunity-type-filter" className={fieldStyle + " mt-2"}
          value={filter} onChange={event => updatePresentation(keyword, event.target.value)}>
          <option value="all">All types</option>
          {OPPORTUNITY_TYPES.map(type => <option key={type} value={type}>{opportunityLabels[type]}</option>)}
        </select>
      </div>}
    </CampusCard>
    <div className="learner-opportunity-results mt-3 flex min-w-0 flex-wrap items-center justify-between gap-x-3">
      <p role="status" className="text-sm text-slate-700">{pending ? "Searching…" : hostedSearch?.unavailable ? "Search unavailable." : shown.length+" shown"+(checkedComplete ? "" : " in checked results")}</p>
      {keyword && !hostedSearch?.needsReload && <button type="button" disabled={pending} onClick={() => clearKeyword()} className={linkStyle}>Clear search</button>}
    </div>
    <noscript><p className="mt-2 text-sm text-slate-600">{hosted ? "Search requires JavaScript. The type filter is still available." : <>Search and changing the filter require JavaScript. <Link href={opportunityListHref(tenantSlug,undefined,afterId)} className="underline">Show all loaded types</Link>.</>}</p></noscript>
    {hostedSearch && !hostedSearch.complete && !hostedSearch.unavailable && <p role="status" className="mt-4 text-sm text-slate-700">Search may be incomplete. Not all matches could be checked.</p>}
    {shown.length === 0 ? <div className="mt-5 rounded-xl border border-slate-200 bg-white p-5">
      <p className="text-slate-700">{hostedSearch?.needsReload ? "Open the board again to confirm your session." : hostedSearch?.unavailable ? "Try your search again with up to eight words."
          : hosted ? "No matching opportunities in the checked results." : "No matching opportunities in the loaded list."}</p>
      {hostedSearch?.needsReload && <Link href={opportunityListHref(tenantSlug,filter)} prefetch={false} className={linkStyle+" mt-2"}>Open opportunity board</Link>}
        {!hosted && filter !== "all" && <button type="button" onClick={() => {
        updatePresentation(keyword, "all");
        filterRef.current?.focus();
      }} className={linkStyle + " mt-2"}>Show all types</button>}
    </div> : <ul className="learner-opportunity-card-list">
      {shown.map(item => <CampusCard as="li" variant="list" key={item.id} className="learner-opportunity-card">
        <p className="learner-opportunity-type cp-caption"><Icon name="opportunities"/><span>{opportunityLabels[item.type]}</span></p>
        <h2 className="cp-h3 mt-2 font-semibold wrap-anywhere"><Link className={linkStyle+" learner-opportunity-card-link"} prefetch={hosted ? false : undefined}
          href={pagination?opportunityListHref(tenantSlug,filter,hostedSearch ? null : afterId).replace("/opportunities?","/opportunities/"+encodeURIComponent(item.id)+"?"):"/opportunities/" + encodeURIComponent(item.id) + "?tenant=" + encodeURIComponent(tenantSlug)}><span>{item.title}</span><Icon name="arrow"/></Link></h2>
        <p className="learner-opportunity-provider cp-body text-slate-700 wrap-anywhere">{item.providerName}</p>
        <p className="learner-opportunity-deadline cp-caption"><Icon name="events"/><span>Deadline: <time dateTime={item.deadline.toISOString()}>{deadlineLabel(item.deadline, tenantTimezone)}</time></span></p>
      </CampusCard>)}
    </ul>}
    {nav}
  </section>;
}
