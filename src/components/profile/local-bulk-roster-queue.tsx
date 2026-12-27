"use client";
import {useActionState,useState,useEffect,useRef} from "react";
import {filterBulkRows,type BulkQueueRow,type BulkQueueStatus,type BulkRowOutcome} from "@/domain/membership/local-bulk-roster";
import {submitLocalBulkRosterApproval,type BulkRosterReceipt} from "@/server/membership/local-bulk-roster-actions";
const queueLabels:Record<BulkQueueStatus,string>={eligible:"Eligible for fictional review",evidence_required:"Matching evidence unavailable",held:"Held for reconsideration",frozen:"Rights frozen",accepted:"Approved",declined:"Declined"};
const outcomeLabels:Record<BulkRowOutcome,string>={accepted:"Approved",claim_held:"Held for reconsideration (not approved)",existing:"Already decided (no new approval)",stale:"Changed since selection (not approved)",evidence_required:"Matching evidence unavailable (not approved)"};
const field="min-h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-3 py-2";
const secondary="min-h-11 rounded-lg border border-slate-400 px-3 py-2 font-semibold disabled:opacity-50";
const primary="min-h-11 rounded-lg bg-teal-800 px-4 py-2 font-semibold text-white disabled:opacity-50";
const distinct=(values:string[])=>Array.from(new Set(values)).sort((a,b)=>a.localeCompare(b));
export function LocalBulkRosterQueue({tenant,rows}:{tenant:string;rows:BulkQueueRow[]}){
 const [faculty,setFaculty]=useState(""),[programme,setProgramme]=useState(""),[year,setYear]=useState(""),[eligibleOnly,setEligibleOnly]=useState(false);
 const [selected,setSelected]=useState<string[]>([]),[preview,setPreview]=useState(false),[confirmed,setConfirmed]=useState(false);
 const [receipt,action,pending]=useActionState<BulkRosterReceipt,FormData>(submitLocalBulkRosterApproval,{status:"idle",generation:0});
 const feedback=useRef<HTMLDivElement>(null),previewHeading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(receipt.status!=="idle")feedback.current?.focus()},[receipt]);
 useEffect(()=>{if(preview)previewHeading.current?.focus()},[preview]);
 const all=filterBulkRows(rows,faculty,programme,year,eligibleOnly),eligible=all.filter(r=>r.status==="eligible"),chosen=all.filter(r=>r.status==="eligible"&&selected.includes(r.membershipId));
 const finished=receipt.status!=="idle";
 function resetSelection(){setSelected([]);setPreview(false);setConfirmed(false);}
 function updateSelection(id:string,checked:boolean){setSelected(v=>checked?Array.from(new Set([...v,id])):v.filter(x=>x!==id));setConfirmed(false);}
 return <div className="mt-5 space-y-4">
  <section aria-label="Filter membership requests" className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
   <div className="min-w-0"><label htmlFor="bulk-faculty" className="mb-1 block font-semibold">Faculty</label><select id="bulk-faculty" className={field} value={faculty} disabled={preview||pending||finished} onChange={e=>{setFaculty(e.target.value);setProgramme("");resetSelection()}}><option value="">All faculties</option>{distinct(rows.map(r=>r.division??"Not given")).map(n=><option key={n}>{n}</option>)}</select></div>
   <div className="min-w-0"><label htmlFor="bulk-programme" className="mb-1 block font-semibold">Programme</label><select id="bulk-programme" className={field} value={programme} disabled={preview||pending||finished} onChange={e=>{setProgramme(e.target.value);resetSelection()}}><option value="">All programmes</option>{distinct(filterBulkRows(rows,faculty,"","",false).map(r=>r.notListed?"Not listed":r.programme??"Not given")).map(n=><option key={n}>{n}</option>)}</select></div>
   <div className="min-w-0"><label htmlFor="bulk-year" className="mb-1 block font-semibold">Admission year</label><select id="bulk-year" className={field} value={year} disabled={preview||pending||finished} onChange={e=>{setYear(e.target.value);resetSelection()}}><option value="">All years</option>{distinct(rows.map(r=>String(r.admissionYear??"Not given"))).map(n=><option key={n}>{n}</option>)}</select></div>
   <label className="flex min-h-11 items-center gap-2 sm:col-span-2"><input type="checkbox" checked={eligibleOnly} disabled={preview||pending||finished} onChange={e=>{setEligibleOnly(e.target.checked);resetSelection()}}/> Show eligible requests only</label>
  </section>
  {!finished&&<><div className="flex flex-wrap items-center justify-between gap-3"><p aria-live="polite" className="text-sm font-semibold">{all.length} listed · {chosen.length} selected</p><button disabled={preview||pending||eligible.length===0} type="button" className={secondary} onClick={()=>setSelected(eligible.map(r=>r.membershipId))}>Select eligible listed requests</button></div>
   {all.length===0&&<p className="rounded-xl border border-slate-200 bg-white p-4">No requests match these filters.</p>}
   <div className="space-y-3">{all.map(r=><article key={r.membershipId} aria-label={"Fictional request "+r.caseNumber} className="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
    <div className="flex flex-wrap items-start justify-between gap-3"><h2 className="text-lg font-semibold">Fictional request {r.caseNumber}</h2><span className="rounded-md bg-slate-100 p-2 text-sm font-semibold">{queueLabels[r.status]}</span></div>
    <dl className="mt-3 grid min-w-0 gap-2 text-sm sm:grid-cols-2"><div><dt className="font-semibold">Campus</dt><dd className="wrap-anywhere">{r.campus}</dd></div><div><dt className="font-semibold">Faculty</dt><dd className="wrap-anywhere">{r.division??"Not given"}</dd></div><div><dt className="font-semibold">Programme</dt><dd className="wrap-anywhere">{r.notListed?"Not listed":r.programme??"Not given"}</dd></div><div><dt className="font-semibold">Admission year</dt><dd>{r.admissionYear??"Not given"}</dd></div><div><dt className="font-semibold">Study schedule</dt><dd>{r.schedule??"Not given"}</dd></div></dl>
    <label className="mt-3 flex min-h-11 items-center gap-2"><input type="checkbox" disabled={r.status!=="eligible"||preview||pending} checked={chosen.some(c=>c.membershipId===r.membershipId)} onChange={e=>updateSelection(r.membershipId,e.target.checked)}/> Select fictional request {r.caseNumber}</label>
   </article>)}</div>
   {!preview&&<button type="button" className={primary} disabled={!chosen.length||pending} onClick={()=>{setConfirmed(false);setPreview(true)}}>Review selected approvals</button>}
   {preview&&<form action={action} aria-label="Confirm selected approvals" className="rounded-xl border border-teal-300 bg-white p-4">
    <h2 ref={previewHeading} tabIndex={-1} className="text-lg font-semibold">Review {chosen.length} selected {chosen.length===1?"request":"requests"}</h2>
    <ul className="mt-3 list-disc space-y-1 pl-6 text-sm">{chosen.map(r=><li key={r.membershipId} className="wrap-anywhere">Fictional request {r.caseNumber} · {r.programme??"Programme not given"} · {r.admissionYear??"Year not given"}</li>)}</ul>
    <p className="mt-3 text-sm">The server checks every selected request again. Cases that changed, lack evidence, or are held will not be approved. If the database transaction rolls back, none of its approvals are saved.</p>
    <input type="hidden" name="tenant" value={tenant}/><input type="hidden" name="selection" value={JSON.stringify(chosen.map(({membershipId,version})=>({membershipId,version})))}/>
    <label className="mt-3 flex min-h-11 items-start gap-2"><input className="mt-1 shrink-0" type="checkbox" checked={confirmed} name="confirmation" value="yes" disabled={pending} onChange={e=>setConfirmed(e.target.checked)}/><span>I confirm the selected fictional approvals.</span></label>
    <div className="mt-3 flex flex-wrap gap-2"><button type="submit" className={primary} disabled={!confirmed||pending||!chosen.length}>{pending?"Approving…":"Approve selected requests"}</button><button type="button" className={secondary} disabled={pending} onClick={()=>{setPreview(false);setConfirmed(false)}}>Back to selection</button></div>
   </form>}
  </>}
  {finished&&<div ref={feedback} tabIndex={-1} role="status" className="rounded-xl border border-slate-200 bg-white p-4">
   {receipt.status==="completed"?<><h2 className="text-lg font-semibold">Batch complete: {receipt.outcomes.filter(r=>r.status==="accepted").length} approved</h2><ul className="mt-3 list-disc space-y-2 pl-6 text-sm">{receipt.outcomes.map(r=><li key={r.caseNumber}>Fictional request {r.caseNumber}: {outcomeLabels[r.status]}</li>)}</ul></>:<><h2 className="text-lg font-semibold">{receipt.status==="failed"?"Batch could not be saved":receipt.status==="invalid"?"Invalid selection":"This review is unavailable"}</h2><p className="mt-2 text-sm">No verified approval receipt is available. Refresh the queue to check current state before trying again.</p></>}
   <button type="button" className={secondary+" mt-4"} onClick={()=>window.location.reload()}>Refresh queue</button>
  </div>}
 </div>;
}
