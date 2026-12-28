"use client";
import {useActionState,useEffect,useId,useRef} from "react";
import {useRouter} from "next/navigation";
import type {SeriousOperation,SeriousOutcome} from "@/domain/content/local-serious-report";
export type SeriousFormState="idle"|SeriousOutcome;
const choices={report:[["payment_requested","A payment was requested"],["suspected_scam","Suspected scam"]],appeal:[["new_information","New information"],["decision_disputed","I dispute the previous decision"]],review:[["check_fictional_evidence","Check current fictional evidence"]],appeal_review:[["check_fictional_evidence","Recheck current fictional evidence"]]} as const;
const btn={report:"Submit confidential report",appeal:"Request independent review",review:"Review report",appeal_review:"Review appeal"};
const message={received:"Received. Check your private reports for its status.",resolved:"The fictional review was recorded.",existing:"A request or decision is already recorded.",invalid:"Check the selected reason and confirmation.",stale:"The record has changed. Reload to review its current state.",unavailable:"This action is unavailable. No result can be confirmed."};
export function SeriousReportForm({mode,action}:{mode:SeriousOperation;action:(previous:SeriousFormState,data:FormData)=>Promise<SeriousFormState>}){
 const [state,submit,pending]=useActionState(action,"idle" as SeriousFormState),id=useId(),status=useRef<HTMLParagraphElement>(null),router=useRouter();
 const done=state==="received"||state==="resolved"||state==="existing";
 useEffect(()=>{if(state!=="idle"){status.current?.focus();if(done)router.refresh()}},[state,done,router]);
 return <div className="min-w-0 space-y-3">{state!=="idle"&&<p ref={status} tabIndex={-1} role={done?"status":"alert"} className="rounded bg-slate-100 p-3 text-sm">{message[state]}</p>}
 {!done&&<form action={submit} aria-busy={pending} className="grid min-w-0 gap-3"><label htmlFor={id+"-reason"} className="text-sm font-semibold">Reason</label><select id={id+"-reason"} name="reason" required disabled={pending} defaultValue="" className="min-h-12 min-w-0 w-full rounded border border-slate-500 bg-white px-2"><option value="">Choose reason</option>{choices[mode].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
 {mode==="report"&&<><label htmlFor={id+"-note"} className="text-sm font-semibold">Private note (optional)</label><textarea id={id+"-note"} name="note" rows={3} maxLength={300} readOnly={pending} className="min-w-0 w-full rounded border p-2" aria-describedby={id+"-note-help"}/><p id={id+"-note-help"} className="text-xs">Do not enter names, contact details or payment information.</p></>}
 <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="confirm" value="yes" required disabled={pending} className="mt-1 size-5 shrink-0"/>Confirm this exact fictional {mode==="report"?"report":mode==="appeal"?"appeal request":"review operation"}.</label>
 <button className="min-h-12 rounded-lg bg-slate-950 px-3 py-2 font-semibold text-white disabled:opacity-50" type="submit" disabled={pending}>{pending?"Working…":btn[mode]}</button></form>}</div>
}
