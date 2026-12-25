"use client";
import {useRef} from "react";
import {useSearchParams} from "next/navigation";
import Link from "next/link";
import type { OpportunityCollectionItem } from "@/application/opportunities/read-opportunity";
import { OPPORTUNITY_TYPES } from "@/domain/opportunities/opportunity-vocabulary";
import { deadlineLabel, opportunitiesOfType, opportunityLabels } from "./opportunity-list-filter";

const linkStyle="inline-flex min-h-11 items-center rounded-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950";
export function OpportunityList({items,tenantSlug,tenantTimezone,complete}:{
 items:readonly OpportunityCollectionItem[]; tenantSlug:string; tenantTimezone:string; complete:boolean;
}){
 const search=useSearchParams();
 const values=search?.getAll("type")??[];
 const filter=values.length===1 ? OPPORTUNITY_TYPES.find(type=>type===values[0])??"all" : "all";
 const filterRef=useRef<HTMLSelectElement>(null);
 function setFilter(value:string){
   // Update only the browser's same-origin history entry; server reads still
   // use the actual selected campus and never this presentation filter.
   const url=new URL(window.location.href);
   const type=OPPORTUNITY_TYPES.find(item=>item===value);
   if(type)url.searchParams.set("type",type);else url.searchParams.delete("type");
   window.history.replaceState(null,"",url.pathname+url.search+url.hash);
 }
 const shown=opportunitiesOfType(items,filter);
 if(items.length===0)return <p className="mt-8 rounded-xl border border-slate-200 bg-white p-5 text-slate-700">{complete?"No active opportunities are available to you right now.":"No eligible opportunities were found in the checked results."}</p>;
 return <section aria-label="Available opportunities" className="mt-6">
  <div className="flex flex-wrap items-end justify-between gap-3">
   <div className="min-w-0 w-full sm:w-auto">
    <label htmlFor="opportunity-type-filter" className="block text-sm font-semibold text-slate-800">Filter loaded opportunities by type</label>
    <select ref={filterRef} id="opportunity-type-filter" className="mt-2 min-h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-3 py-2 text-base text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950 sm:min-w-64" value={filter} onChange={e=>setFilter(e.target.value)}>
     <option value="all">All types</option>
     {OPPORTUNITY_TYPES.map(type=><option key={type} value={type}>{opportunityLabels[type]}</option>)}
    </select>
   </div>
   <p role="status" className="text-sm text-slate-700">{shown.length} shown {complete?"":"in checked results"}</p>
  </div>
  <noscript><p className="mt-2 text-sm text-slate-600">Changing the filter requires JavaScript. <Link href={"/opportunities?tenant="+encodeURIComponent(tenantSlug)} className="underline">Show all loaded types</Link>.</p></noscript>
  {shown.length===0?<div className="mt-5 rounded-xl border border-slate-200 bg-white p-5"><p className="text-slate-700">No matching opportunities in the loaded list.</p><button type="button" onClick={()=>{setFilter("all");filterRef.current?.focus()}} className={linkStyle+" mt-2"}>Show all types</button></div>:
   <ul className="mt-5 space-y-4">
    {shown.map(item=><li key={item.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">{opportunityLabels[item.type]}</p>
      <h2 className="mt-1 text-xl font-semibold wrap-anywhere"><Link className={linkStyle} href={"/opportunities/"+encodeURIComponent(item.id)+"?tenant="+encodeURIComponent(tenantSlug)}>{item.title}</Link></h2>
      <p className="text-sm text-slate-700 wrap-anywhere">{item.providerName}</p>
      <p className="mt-4 text-sm font-medium text-slate-700">Deadline: <time dateTime={item.deadline.toISOString()}>{deadlineLabel(item.deadline,tenantTimezone)}</time></p>
    </li>)}
   </ul>}
 </section>;
}
