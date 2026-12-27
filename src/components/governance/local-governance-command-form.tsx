"use client";
import {useActionState,useEffect,useId,useRef,useState} from "react";
import {localGovernanceAction} from "@/server/governance/local-governance-actions";
import {commandLabels,type GovernanceOutcome,type GovernanceView} from "@/domain/governance/local-governance";
const messages:Record<GovernanceOutcome,string>={prepared:"Prepared. Reauthenticate with your password and authenticator before applying.",applied:"The fictional permission or term change was saved.",cancelled:"Preparation cancelled.",existing:"An existing preparation must be resolved before another.",reauth_required:"Sign in again with your authenticator before applying this exact preparation.",invalid:"Choose an available action and confirm it.",unavailable:"This action is unavailable. No change can be confirmed.",stale:"The preparation is stale. Cancel it and refresh.",failed:"The change could not be saved. No result was confirmed."};
const field="min-h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white p-2";
const submitClass="min-h-11 rounded-lg bg-teal-800 px-4 py-2 font-semibold text-white disabled:opacity-50";
export function LocalGovernanceCommandForm({view}:Readonly<{view:GovernanceView}>){
 const [state,submit,pending]=useActionState(localGovernanceAction,"idle" as "idle"|GovernanceOutcome),[command,setCommand]=useState(""),[confirm,setConfirm]=useState(false);
 const id=useId(),status=useRef<HTMLParagraphElement>(null);
 useEffect(()=>{if(state!=="idle")status.current?.focus()},[state]);
 const preparation=view.pending;
 return <div className="min-w-0 space-y-4">
 {state!=="idle"&&<p role="status" tabIndex={-1} ref={status} className="rounded-lg bg-slate-100 p-3 text-sm leading-6">{messages[state]}</p>}
 {preparation?<section aria-label="Prepared change" className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
 <h3 className="font-semibold">Prepared change: {commandLabels[preparation.command]}</h3>
 <p className="text-sm leading-6">{preparation.stale?"The preparation expired or the campus configuration changed. Cancel it before starting again.":preparation.fresh?"A new current signed MFA session was established after preparation. Confirm this exact change.":"Before applying, sign out and sign in again with your authenticator, then return to University admin. This does not change any role yet."}</p>
 <form action={submit} className="space-y-3">
 <input type="hidden" name="operation" value="apply"/><input type="hidden" name="tenant" value={view.tenant}/><input type="hidden" name="intent" value={preparation.id}/>
 <div className="flex items-start gap-2"><input type="checkbox" id={id+"-confirm"} required className="mt-1 size-5 shrink-0" name="confirm" value="yes" checked={confirm} onChange={e=>setConfirm(e.target.checked)} disabled={pending||!preparation.fresh||preparation.stale}/><label htmlFor={id+"-confirm"}>Apply this exact prepared change to this university.</label></div>
 <button type="submit" disabled={pending||!confirm||!preparation.fresh||preparation.stale} className={submitClass}>Apply prepared change</button>
 </form>
 <form action={submit}><input type="hidden" name="operation" value="cancel"/><input type="hidden" name="tenant" value={view.tenant}/><input type="hidden" name="intent" value={preparation.id}/><button type="submit" disabled={pending} className="min-h-11 rounded-lg border border-slate-500 bg-white px-4 font-semibold">Cancel preparation</button></form>
 </section>:view.commands.length?<form action={submit} className="space-y-3">
 <input type="hidden" name="operation" value="prepare"/><input type="hidden" name="tenant" value={view.tenant}/><input type="hidden" name="version" value={view.version}/>
 <label className="block font-semibold" htmlFor={id+"-command"}>Change to make</label><select id={id+"-command"} name="command" required value={command} onChange={e=>setCommand(e.target.value)} className={field} disabled={pending}><option value="">Choose an available change</option>{view.commands.map(c=><option key={c} value={c}>{commandLabels[c]}</option>)}</select>
 <p className="text-sm">Preparing a change does not grant, revoke or activate anything. You must reauthenticate first.</p>
 <button type="submit" disabled={pending||!command} className={submitClass}>Prepare change</button>
 </form>:<p className="text-sm">No available change in this university&apos;s current local state.</p>}
 </div>
}
