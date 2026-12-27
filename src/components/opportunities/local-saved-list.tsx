"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { LocalSaveControl } from "@/domain/opportunities/local-save-intent";
import { deadlineLabel } from "./opportunity-list-filter";
import { LocalSaveToggle } from "./local-save-toggle";
import { savedOpportunityItems, savedOpportunityPlan, savedOpportunityControlIsReady, type SavedOpportunityView } from "./saved-opportunity-planner";

type Item=Readonly<{id:string;title:string;providerName:string;deadline:Date;state:"active"|"expired";action:LocalSaveControl|null}>;
const tabNames=[["all","All saved"],["open","Open"],["expired","Expired"]] as const;
export function LocalSavedList({ items, tenantSlug, tenantTimezone }: {items:readonly Item[];tenantSlug:string;tenantTimezone:string}) {
 const [removed,setRemoved] = useState<string[]>([]);
 const [view,setView] = useState<SavedOpportunityView>("all");
 const [requiredRevision,setRequiredRevision]=useState<number|null>(null);
 const router = useRouter();
 const listStatus = useRef<HTMLParagraphElement>(null);
 const visible=items.filter(item=>!removed.includes(item.id));
 const plan=savedOpportunityPlan(visible),shown=savedOpportunityItems(plan,view);
 const awaitingControls=visible.some(item=>item.action&&!savedOpportunityControlIsReady(item.action.revision,requiredRevision));
 const query="?tenant="+encodeURIComponent(tenantSlug);
 const counts={all:visible.length,open:plan.open.length,expired:plan.expired.length};
 const groups=[{kind:"open",title:"Open applications",description:"Earliest deadline first.",items:plan.open},{kind:"expired",title:"Expired applications",description:"Closed applications remain on your private saved list.",items:plan.expired}] as const;
 return <section className="mt-6 min-w-0">
   {visible.length>0&&<div className="mb-4 flex min-w-0 flex-wrap gap-2" role="group" aria-label="Filter your saved opportunities">
     {tabNames.map(([key,label])=><button key={key} type="button" aria-pressed={view===key} onClick={()=>setView(key)}
       className={"inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border px-3 py-2 text-sm font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2 "+(view===key?"border-slate-950 bg-slate-950 text-white":"border-slate-300 bg-white text-slate-900")}>{label} <span className="tabular-nums">({counts[key]})</span></button>)}
   </div>}
   <p ref={listStatus} tabIndex={-1} role="status" className="mb-4 text-sm text-slate-600 focus-visible:outline-2 focus-visible:outline-offset-4">{view==="all"||visible.length===0?(visible.length === 1 ? "1 saved opportunity" : visible.length+" saved opportunities"):shown.length+" of "+visible.length+" saved opportunities shown"}</p>
   {awaitingControls&&<div role="status" className="mb-4 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700">Updating the remaining saved applications. <button type="button" className="min-h-11 font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2" onClick={()=>router.refresh()}>Refresh saved list</button></div>}
   {plan.next&&view!=="expired"&&<aside aria-label="Next saved application deadline" className="mb-5 min-w-0 rounded-xl border border-teal-200 bg-teal-50 p-4 text-teal-950">
     <p className="text-sm font-semibold">Next deadline</p><p className="mt-1 font-semibold wrap-anywhere">{plan.next.title}</p>
     <p className="mt-1 text-sm"><time dateTime={plan.next.deadline.toISOString()}>{deadlineLabel(plan.next.deadline,tenantTimezone)}</time></p>
   </aside>}
   {visible.length===0?<div className="rounded-xl border border-slate-200 bg-white p-5">
     <h2 className="text-xl font-semibold">Nothing saved yet</h2><p className="mt-2 leading-7 text-slate-700">When you save an opportunity, it appears here. Your list is private to this campus account.</p>
     <Link prefetch={false} href={"/opportunities"+query} className="mt-3 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Explore opportunities</Link>
   </div>:shown.length===0?<div className="rounded-xl border border-slate-200 bg-white p-5">
     <h2 className="text-xl font-semibold">{view==="open"?"No open saved opportunities":"No expired saved opportunities"}</h2>
     <p className="mt-2 text-slate-700">Your other saved opportunities are still available under All saved.</p>
     <button type="button" onClick={()=>setView("all")} className="mt-3 min-h-11 font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2">Show all saved opportunities</button>
   </div>:<div className="grid gap-6">
     {groups.filter(group=>(view==="all"||view===group.kind)&&group.items.length>0).map(group=><section key={group.kind} aria-labelledby={"saved-"+group.kind+"-heading"}>
       <h2 id={"saved-"+group.kind+"-heading"} className="text-lg font-semibold">{group.title}</h2>
       <p className="mt-1 text-sm text-slate-600">{group.description}</p>
       <ul className="mt-3 grid gap-4">
         {group.items.map(item=><li key={item.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-5">
           <h3 className="text-xl font-semibold wrap-anywhere"><Link prefetch={false} href={"/opportunities/"+item.id+query} className="inline-flex min-h-11 items-center underline underline-offset-4">{item.title}</Link></h3>
           <p className="mt-2 text-slate-700 wrap-anywhere">{item.providerName}</p>
           <p className="mt-2 text-sm text-slate-700">Deadline: <time dateTime={item.deadline.toISOString()}>{deadlineLabel(item.deadline,tenantTimezone)}</time></p>
           {item.state==="expired"&&<p className="mt-3 rounded-lg bg-slate-100 px-3 py-2 font-semibold">Expired · application closed</p>}
           {item.action&&<LocalSaveToggle key={item.action.proof} initial={item.action} waitingForCurrentList={!savedOpportunityControlIsReady(item.action.revision,requiredRevision)} onRemoved={next=>{listStatus.current?.focus();setRequiredRevision(prior=>Math.max(prior??0,next.revision));setRemoved(prior=>[...prior,item.id]);router.refresh()}}/>}
         </li>)}
       </ul>
     </section>)}
   </div>}
 </section>;
}
