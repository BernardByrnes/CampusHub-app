"use client";
import {useActionState,useState} from "react";
import {submitLocalRosterDispute,type LocalDisputeReceipt} from "@/server/membership/local-roster-review-actions";
const messages:Record<LocalDisputeReceipt["status"],string>={idle:"",submitted:"Review requested. Verification is paused while the review is pending.",existing:"Your review request is already saved.",invalid:"Confirm that you want a further review.",unavailable:"Review is unavailable for this request.",stale:"The request changed. Refresh before trying again.",failed:"The review request could not be saved. Try again."};
export function LocalRosterDisputeForm({tenant,membershipId,version}:{tenant:string;membershipId:string;version:string}){
 const [confirmed,setConfirmed]=useState(false),[receipt,action,pending]=useActionState<LocalDisputeReceipt,FormData>(submitLocalRosterDispute,{status:"idle",generation:0});
 return <form key={receipt.generation} action={action} className="grid gap-3"><input type="hidden" name="tenant" value={tenant}/><input type="hidden" name="membershipId" value={membershipId}/><input type="hidden" name="version" value={version}/>
  <label className="flex min-h-11 items-start gap-3"><input className="mt-1 shrink-0" type="checkbox" name="confirmation" value="yes" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>I request a further review and understand that verification is paused pending that review.</span></label>
  <button type="submit" disabled={!confirmed||pending||["submitted","existing","stale","unavailable"].includes(receipt.status)} className="min-h-11 w-fit rounded-lg bg-teal-800 px-4 py-2 font-semibold text-white disabled:opacity-50">{pending?"Saving…":"Request reconsideration"}</button>
  {receipt.status!=="idle"&&<p role="status" className="rounded-lg bg-slate-100 p-3 font-semibold">{messages[receipt.status]}</p>}</form>
}
