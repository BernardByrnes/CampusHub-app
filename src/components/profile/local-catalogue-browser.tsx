"use client";
import {useId,useRef,useState,type ReactNode} from "react";
import {filterCatalogueBrowse,type CatalogueBrowseEntry,type CatalogueBrowseFilter} from "@/domain/membership/local-catalogue-settings";

type Programme=CatalogueBrowseEntry&Readonly<{key:string;scheduleLabel:string;actions?:ReactNode}>;
export type CatalogueBrowseCard=CatalogueBrowseEntry&Readonly<{key:string;actions?:ReactNode;programmes:readonly Programme[]}>;
const filterChoices=[["all","All"],["active","Active"],["inactive","Retired"]] as const;
type Filter={signature:string;query:string;status:CatalogueBrowseFilter};

export function LocalCatalogueBrowser({groups}:{groups:readonly CatalogueBrowseCard[]}){
  const id=useId(),search=useRef<HTMLInputElement>(null);
  // After an actual saved create/rename/retire, show the refreshed saved
  // catalogue rather than silently hiding the changed item behind its old filter.
  // Merely typing/filtering does not discard mounted form state.
  const signature=JSON.stringify(groups.map(g=>[g.key,g.label,g.status,g.programmes.map(p=>[p.key,p.label,p.status,p.scheduleLabel])]));
  const blank:Filter={signature,query:"",status:"all"};
  const [stored,update]=useState<Filter>(blank);
  const filter=stored.signature===signature?stored:blank;
  const result=filterCatalogueBrowse(groups,filter.query,filter.status);
  const clear=()=>{update(blank);search.current?.focus()};
  const field="min-h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-2 py-2 focus-visible:outline-2 focus-visible:outline-offset-2 sm:px-3";
  return <section aria-labelledby={id+"-title"} className="mt-6 min-w-0 wrap-anywhere">
    <h2 id={id+"-title"} className="text-xl font-semibold sm:text-2xl">Faculties and programmes</h2>
    <p className="mt-1 text-sm text-slate-700">Retired choices stay in existing records, but are no longer offered to new applicants.</p>
    <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <div className="grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,11rem)]">
        <div className="grid min-w-0 gap-1">
          <label className="font-semibold text-sm" htmlFor={id+"-search"}>Search faculties or programmes</label>
          <input ref={search} id={id+"-search"} type="search" maxLength={100} value={filter.query} onChange={e=>update({...filter,query:e.target.value})} aria-describedby={id+"-help"} className={field}/>
        </div>
        <div className="grid min-w-0 gap-1">
          <label className="font-semibold text-sm" htmlFor={id+"-status"}>Catalogue status</label>
          <select id={id+"-status"} value={filter.status} onChange={e=>update({...filter,status:e.target.value as CatalogueBrowseFilter})} aria-describedby={id+"-help"} className={field}>{filterChoices.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
        </div>
      </div>
      <p id={id+"-help"} className="mt-3 text-sm leading-6 text-slate-700">Find saved names in this catalogue. A faculty may appear as context for a matching programme. Saving a catalogue change returns this list to All.</p>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-2">
        <p role="status" className="min-w-0 text-sm font-medium" aria-live="polite">{result.visibleGroups} faculty {result.visibleGroups===1?"group":"groups"} · {result.matchingProgrammes} {result.matchingProgrammes===1?"programme":"programmes"} shown</p>
        <button type="button" onClick={clear} disabled={!filter.query&&filter.status==="all"} className="min-h-11 min-w-0 max-w-full rounded-lg border border-slate-400 px-3 py-2 text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:no-underline disabled:opacity-50">Clear filters</button>
      </div>
    </div>
    {result.visibleGroups===0&&<p className="mt-4 rounded-xl border border-slate-200 bg-white p-3 text-sm leading-6">{groups.length===0?"No faculties yet. Use Add faculty above to start your catalogue.":"No faculty or programme matches these filters. Try another name or clear filters."}</p>}
    {groups.map((g,i)=>{const match=result.groups[i]!;const count=match.programmeMatches.filter(Boolean).length;return <section key={g.key} aria-label={g.label} hidden={!match.visible} className="mt-4 min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-4">
      <h3 className="text-lg font-semibold wrap-anywhere">{g.label}</h3>
      <p className="text-sm font-medium">{g.status==="active"?"Active faculty":"Retired faculty"}</p>
      {g.actions&&<div hidden={!match.facultyMatch} className="mt-3 min-w-0 rounded-lg border border-slate-200 p-2 sm:p-3">{g.actions}</div>}
      <h4 className="mt-4 font-semibold">Programmes</h4>
      {count===0&&<p className="text-sm text-slate-600">{g.programmes.length===0?"No programmes yet.":"No programmes match these filters."}</p>}
      <div className="mt-2 grid min-w-0 gap-3">{g.programmes.map((p,j)=><article key={p.key} aria-label={p.label} hidden={!match.programmeMatches[j]} className="min-w-0 rounded-lg border border-slate-200 p-2 sm:p-3">
        <h5 className="font-semibold wrap-anywhere">{p.label}</h5><p className="text-sm">{p.status==="active"?"Active programme":"Retired programme"} · {p.scheduleLabel}</p>
        {p.actions}
      </article>)}</div>
    </section>})}
  </section>
}
