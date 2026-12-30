"use client";

import {useActionState,useEffect,useRef} from "react";
import Link from "next/link";
import {CampusButton,CampusCard,CampusInput,CampusLabel,CampusPager,CampusSelect} from "@/components/ui/campus-controls";
import type {OpportunityCollectionItem} from "@/application/opportunities/read-opportunity";
import type {OrdinaryBoardFilters} from "@/domain/opportunities/ordinary-board";
import {OPPORTUNITY_TYPES} from "@/domain/opportunities/opportunity-vocabulary";
import {OpportunityCard} from "./opportunity-card";
import {opportunityLabels,opportunityListHref,OPPORTUNITY_KEYWORD_LIMIT} from "./opportunity-list-filter";

export type OrdinaryBoardPage=Readonly<{filters:OrdinaryBoardFilters;items:readonly OpportunityCollectionItem[];complete:boolean;next:string|null;previous:string|null}>;
export type OrdinaryBoardResult=OrdinaryBoardPage|Readonly<{message:"invalid"|"page_changed"}>|null;
export type OrdinaryBoardAction=(previous:OrdinaryBoardResult,form:FormData)=>Promise<OrdinaryBoardResult>;
const linkStyle="inline-flex min-h-11 items-center rounded-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4";

function FilterFields({filters}:{filters:OrdinaryBoardFilters}) {
  return <><input type="hidden" name="type" value={filters.type??""}/><input type="hidden" name="keyword" value={filters.keyword}/></>;
}

/** Actual ordinary learner Board. Search/filters and every page request use the
 * authenticated private server action; only authorized summary rows are rendered. */
export function OrdinaryOpportunityList({tenantSlug,tenantTimezone,initial,action}:{tenantSlug:string;tenantTimezone:string;initial:OrdinaryBoardPage;action:OrdinaryBoardAction}) {
  const [page,dispatch,pending]=useActionState(action,initial);
  const status=useRef<HTMLParagraphElement>(null);
  useEffect(()=>{if(page!==initial)status.current?.focus()},[initial,page]);
  if(!page||"message" in page)return <section aria-label="Available opportunities" className="mt-6">
    <p role="status" ref={status} tabIndex={-1} className="cp-blank rounded-xl bg-white p-5">{page?.message==="invalid"?"Check your search: use up to eight words and a listed opportunity type.":page?.message==="page_changed"?"This page changed. Search again from the first page.":"This opportunity board is not available right now."}</p>
    <Link prefetch={false} href={opportunityListHref(tenantSlug)} className={linkStyle}>Restart opportunity list</Link>
  </section>;
  const {filters,items,complete,previous,next}=page;
  const filtered=filters.type!==null||filters.keyword!=="";
  const anchored=filters.afterId!==null||filters.beforeId!==null;
  const key=JSON.stringify([filters.type,filters.keyword,filters.afterId,filters.beforeId]);
  return <section aria-label="Available opportunities" aria-busy={pending} className="mt-6">
    <CampusCard variant="list" className="learner-opportunity-controls" aria-label="Opportunity filters">
      <form key={"type:"+key} action={dispatch} className="learner-opportunity-type-form">
        <input type="hidden" name="keyword" value={filters.keyword}/>
        <CampusLabel className="sr-only" htmlFor="ordinary-opportunity-type">Filter the board by type</CampusLabel>
        <div className="learner-opportunity-field-row">
          <CampusSelect id="ordinary-opportunity-type" name="type" defaultValue={filters.type??""} disabled={pending} className="learner-opportunity-select">
            <option value="">All types</option>
            {OPPORTUNITY_TYPES.map(type=><option key={type} value={type}>{opportunityLabels[type]}</option>)}
          </CampusSelect>
          <CampusButton variant="outline" className="learner-type-submit" type="submit" disabled={pending} aria-label="Apply type filter">Apply</CampusButton>
        </div>
      </form>
      <form key={"search:"+key} action={dispatch} aria-label="Opportunity search" role="search" className="learner-opportunity-keyword-form">
        <input type="hidden" name="type" value={filters.type??""}/>
        <CampusLabel className="sr-only" htmlFor="ordinary-opportunity-keyword">Search the opportunity board</CampusLabel>
        <div className="learner-opportunity-field-row">
          <CampusInput id="ordinary-opportunity-keyword" name="keyword" type="search" placeholder="Title or provider" maxLength={OPPORTUNITY_KEYWORD_LIMIT}
            defaultValue={filters.keyword} disabled={pending} variant="collection" aria-describedby="ordinary-opportunity-search-help" className="grow basis-36"/>
          <CampusButton variant="collectionSubmit" type="submit" disabled={pending}>Search</CampusButton>
        </div>
        <p id="ordinary-opportunity-search-help" className="cp-caption opportunity-scope">Search by title or provider across all available listings.</p>
      </form>
    </CampusCard>
    <div className="learner-opportunity-results mt-3 flex min-w-0 flex-wrap items-center justify-between gap-x-3">
      <p role="status" ref={status} tabIndex={-1} className="text-sm text-slate-700">{pending?"Checking opportunities…":items.length+" shown"+(complete?"":" in checked results")}</p>
      {filtered&&<form action={dispatch}><FilterFields filters={{type:null,keyword:"",afterId:null,beforeId:null}}/><CampusButton variant="underline" type="submit" disabled={pending}>Reset search and filters</CampusButton></form>}
    </div>
    {!complete&&!pending&&<p role="status" className="mt-4 text-sm text-slate-700">This list may be incomplete. Not all opportunities could be checked.</p>}
    {!pending&&(items.length===0?<div className="cp-blank mt-5 rounded-xl border border-slate-200 bg-white p-5">
      <p className="text-slate-700">{complete?"No available opportunities match your search.":"No eligible opportunities were found in the checked results."}</p>
    </div>:<ul className="learner-opportunity-card-list">
      {items.map(item=><OpportunityCard key={item.id} item={item} tenantTimezone={tenantTimezone} hosted={false}
        href={opportunityListHref(tenantSlug,filters.type,filters.keyword?null:filters.afterId,filters.keyword?null:filters.beforeId).replace("/opportunities?","/opportunities/"+encodeURIComponent(item.id)+"?")}/>)}
    </ul>)}
    {(previous||next||anchored)&&<CampusPager aria-label="Opportunity pages" variant="collection">
      {anchored&&<form action={dispatch}><FilterFields filters={filters}/><CampusButton variant="outline" type="submit" disabled={pending}>First page</CampusButton></form>}
      {(["previous","next"] as const).map(direction=>{const anchor=direction==="previous"?previous:next;return anchor&&<form key={direction} action={dispatch}><FilterFields filters={filters}/><input type="hidden" name="direction" value={direction}/><input type="hidden" name="anchor" value={anchor}/><CampusButton variant="outline" type="submit" disabled={pending}>{direction==="previous"?"Previous page":"Next page"}</CampusButton></form>})}
    </CampusPager>}
  </section>;
}
