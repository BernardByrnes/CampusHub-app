"use client";
import {useActionState,useState} from "react";
import {submitLocalRosterDecision,type LocalRosterReceipt} from "@/server/membership/local-roster-review-actions";
const messages:Record<LocalRosterReceipt["status"],string>={idle:"",accepted:"Fictional roster match accepted.",declined:"Request declined; existing facts remain unchanged.",claim_held:"This request needs further review. No membership access was granted.",existing:"This request already has a decision. View the saved result.",invalid:"Confirm an available decision before submitting.",unavailable:"This review is no longer available.",stale:"The membership changed. Refresh the case before deciding.",evidence_required:"Current matching fictional evidence is required.",failed:"The decision could not be saved. No change was made; try again."};
export function LocalRosterDecisionForm({tenant,membershipId,version,canAccept}:{tenant:string;membershipId:string;version:string;canAccept:boolean}){
 const [receipt,action,pending]=useActionState<LocalRosterReceipt,FormData>(submitLocalRosterDecision,{status:"idle",generation:0});
 const [choice,setChoice]=useState<"accept"|"decline">("decline"),[confirmed,setConfirmed]=useState(false);
 const terminal=["accepted","declined","claim_held","existing","stale","unavailable"].includes(receipt.status);
 return <form action={action} key={receipt.generation} className="grid gap-4"><input type="hidden" name="tenant" value={tenant}/><input type="hidden" name="membershipId" value={membershipId}/><input type="hidden" name="version" value={version}/>
  <fieldset disabled={pending||terminal} className="grid gap-3"><legend className="font-semibold">Decision</legend>
   {canAccept&&<label className="flex min-h-11 items-start gap-3 rounded-lg border border-slate-300 p-3"><input className="mt-1 shrink-0" type="radio" name="decision" value="accept" checked={choice==="accept"} onChange={()=>{setChoice("accept");setConfirmed(false)}}/><span>Accept fictional roster match</span></label>}
   <label className="flex min-h-11 items-start gap-3 rounded-lg border border-slate-300 p-3"><input className="mt-1 shrink-0" type="radio" name="decision" value="decline" checked={choice==="decline"} onChange={()=>{setChoice("decline");setConfirmed(false)}}/><span>Decline request</span></label>
   <label className="flex min-h-11 items-start gap-3"><input className="mt-1 shrink-0" type="checkbox" name="confirmation" value="yes" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>I reviewed this fictional case and confirm my decision.</span></label></fieldset>
  <button type="submit" disabled={!confirmed||pending||terminal||choice==="accept"&&!canAccept} className="min-h-11 w-fit rounded-lg bg-teal-800 px-4 py-2 font-semibold text-white disabled:opacity-50">{pending?"Saving…":"Save decision"}</button>
  {receipt.status!=="idle"&&<p role="status" className="rounded-lg bg-slate-100 p-3 font-semibold">{messages[receipt.status]}</p>}
 </form>
}
