"use client";
import {useActionState,useEffect,useId,useRef,useState} from "react";
import {useRouter} from "next/navigation";
import type {LocalModerationResult} from "@/server/publications/local-moderation";
export type State="idle"|LocalModerationResult;
const message:Record<LocalModerationResult,string>={received:"Your report was received. Its current status is available in My reports.",resolved:"The fictional decision was recorded.",existing:"This report already has a recorded decision.",invalid:"Check the selected reason and confirmation.",stale:"This notice or report has changed. Reload for its current status.",unavailable:"This action is unavailable. No result can be confirmed."};
type Props={mode:"notice"|"complaint"|"dismiss"|"hold";action:(previous:State,data:FormData)=>Promise<State>};
const choices={notice:[["incorrect_information","Incorrect information"],["inappropriate_content","Inappropriate content"],["other","Other"]],complaint:[["unfair_treatment","Unfair treatment"],["conflict_of_interest","Conflict of interest"],["other","Other"]],dismiss:[["no_action_needed","No action needed"],["not_substantiated","Not substantiated"]],hold:[["content_requires_review","Content requires review"]]} as const;
export function LocalModerationForm({mode,action}:Props){
 const [state,submit,pending]=useActionState(action,"idle" as State),[reason,setReason]=useState(""),[target,setTarget]=useState(""),[note,setNote]=useState(""),[confirm,setConfirm]=useState(false);
 const status=useRef<HTMLParagraphElement>(null),router=useRouter(),formId=useId();
 const id=(field:string)=>"moderation-"+formId+"-"+field;
 const complete=state==="received"||state==="resolved"||state==="existing";
 useEffect(()=>{if(state!=="idle"){status.current?.focus();if(complete)router.refresh()}},[state,complete,router]);
 const decide=mode==="dismiss"||mode==="hold";
 return <div className="min-w-0 space-y-3">
 {state!=="idle"&&<p tabIndex={-1} ref={status} role={complete?"status":"alert"} className="rounded-lg bg-slate-100 p-3 text-sm leading-6">{message[state]}</p>}
 {!complete&&<form action={submit} aria-busy={pending} className="grid min-w-0 gap-3">
 {mode==="complaint"&&<div className="grid min-w-0 gap-1 text-sm"><label htmlFor={id("target")} className="font-semibold">Administrator</label><select id={id("target")} name="target" required value={target} onChange={e=>setTarget(e.target.value)} disabled={pending} className="min-h-12 min-w-0 w-full rounded border border-slate-400 bg-white px-2"><option value="">Choose administrator</option><option value="primary">Primary administrator</option><option value="alternate">Alternate administrator</option></select></div>}
 <div className="grid min-w-0 gap-1 text-sm"><label htmlFor={id("reason")} className="font-semibold">Reason</label><select id={id("reason")} name="reason" required value={reason} onChange={e=>setReason(e.target.value)} disabled={pending} className="min-h-12 min-w-0 w-full rounded border border-slate-400 bg-white px-2">{/* Keep option labels out of the control's accessible name. */}<option value="">Choose reason</option>{choices[mode].map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></div>
 {mode==="notice"&&<div className="grid min-w-0 gap-1 text-sm"><label htmlFor={id("note")} className="font-semibold">Private note (optional)</label><textarea id={id("note")} name="note" aria-describedby={id("note-help")} maxLength={300} rows={3} readOnly={pending} value={note} onChange={e=>setNote(e.target.value)} className="min-w-0 w-full rounded border border-slate-400 bg-white p-2"/><p id={id("note-help")} className="text-xs">Do not enter personal details. The note is not displayed to the fictional reviewer.</p></div>}
 {decide&&<div className="flex items-start gap-2 text-sm"><input id={id("confirm")} name="confirm" type="checkbox" value="yes" checked={confirm} onChange={e=>setConfirm(e.target.checked)} required disabled={pending} className="mt-1 size-5 shrink-0"/><label htmlFor={id("confirm")}>{mode==="hold"?"Confirm a temporary local student-view hold on this exact notice.":"Confirm closing this exact report without content removal."}</label></div>}
 <button disabled={pending} type="submit" className="min-h-12 w-full rounded-lg bg-slate-950 px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50">{pending?"Working…":mode==="notice"?"Submit report":mode==="complaint"?"Submit complaint":mode==="dismiss"?"Close report":"Hold notice"}</button>
 </form>}
 </div>
}
