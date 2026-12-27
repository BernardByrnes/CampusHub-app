"use client";
import {useActionState,useId,useEffect,useRef,useState} from "react";
import {localOpportunityReviewAction,type LocalOpportunityReceipt} from "@/server/opportunities/local-opportunity-review-actions";
import {opportunityOperationLabels,type LocalOpportunityOperation,type LocalOpportunityOutcome} from "@/domain/opportunities/local-opportunity-workflow";
const outcomeText:Record<LocalOpportunityOutcome,string>={recorded:"Fictional assessment recorded. It is not permission to publish.",approved:"Exact current soft flags reviewed and approved for this version only.",published:"This checked fictional opportunity was published.",held:"The fictional opportunity is withheld pending further review.",unchanged:"Current fictional checks passed. The publication is unchanged.",existing:"An existing current record was found; no duplicate write.",blocked:"Hard safety rule blocked this opportunity. It cannot be overridden.",incomplete:"Current evidence or policy is incomplete. No publication is permitted.",review_required:"The exact soft flags require independent current administrator review.",stale:"The opportunity has changed. Reload its current version.",invalid:"The requested action or confirmation is invalid.",unavailable:"This action is unavailable.",failed:"The action could not be saved. No result was confirmed."};
export function LocalOpportunityActionForm({tenant,id,version,operation}:{tenant:string;id:string;version:number;operation:LocalOpportunityOperation}){
 const [receipt,submit,pending]=useActionState(localOpportunityReviewAction,{status:"idle",generation:0} as LocalOpportunityReceipt),[confirmation,setConfirmation]=useState<{generation:number;checked:boolean}>({generation:0,checked:false}),[reason,setReason]=useState("");
 const state=receipt.status,confirm=confirmation.generation===receipt.generation&&confirmation.checked;
 const key=useId(),msg=useRef<HTMLParagraphElement>(null);
 useEffect(()=>{if(state!=="idle")msg.current?.focus()},[receipt,state]);
 const resolved=["recorded","approved","published","held","unchanged","existing"].includes(state);
 return <div className="space-y-3 min-w-0">
 {state!=="idle"&&<p tabIndex={-1} ref={msg} role="status" className="rounded-lg bg-slate-100 p-3 text-sm leading-6">{outcomeText[state]}</p>}
 {!resolved&&<form key={receipt.generation} action={submit} className="space-y-3">
 <input type="hidden" name="operation" value={operation}/><input type="hidden" name="tenant" value={tenant}/><input type="hidden" name="id" value={id}/><input type="hidden" name="version" value={version}/>
 {operation==="soft_override"&&<div><label htmlFor={key+"-reason"} className="block font-semibold">Reason for this exact local soft review</label><select required id={key+"-reason"} name="reason" value={reason} onChange={e=>setReason(e.target.value)} className="min-h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white p-2" disabled={pending}><option value="">Select reason</option><option value="independent_confirmation">Independent fictional source confirmation</option><option value="known_redirect_verified">Known fictional destination checked</option></select></div>}
 <div className="flex items-start gap-2"><input id={key+"-confirm"} name="confirm" type="checkbox" value="yes" required disabled={pending} checked={confirm} onChange={e=>setConfirmation({generation:receipt.generation,checked:e.target.checked})} className="mt-1 size-5 shrink-0"/><label htmlFor={key+"-confirm"}>Confirm this exact saved version and action.</label></div>
 <button type="submit" className="min-h-11 rounded-lg bg-teal-800 px-4 py-2 font-semibold text-white disabled:opacity-50" disabled={pending||!confirm||operation==="soft_override"&&!reason}>{pending?"Working…":opportunityOperationLabels[operation]}</button>
 </form>}
 </div>
}
