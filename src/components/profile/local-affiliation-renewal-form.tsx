"use client";
import {useActionState,useState} from "react";
import {submitAffiliationRenewalAction,type AffiliationRenewalReceipt} from "@/server/membership/local-affiliation-renewal-actions";
const messages:Record<AffiliationRenewalReceipt["status"],string>={idle:"",submitted:"Your renewal request is saved. Student-only access remains unavailable.",existing:"Your renewal request already exists.",invalid:"Confirm your renewal request.",stale:"Your membership status changed. Refresh before trying again.",unavailable:"Renewal is unavailable for this request.",failed:"The renewal request could not be confirmed. Refresh your status before trying again."};
export function LocalAffiliationRenewalForm({tenant,membershipId,version}:{tenant:string;membershipId:string;version:string}){
 const [confirmed,setConfirmed]=useState(false),[receipt,action,pending]=useActionState<AffiliationRenewalReceipt,FormData>(submitAffiliationRenewalAction,{status:"idle",generation:0});
 return <form key={receipt.generation} action={action} aria-label="Request membership renewal" className="mt-3 grid gap-3"><input type="hidden" name="tenant" value={tenant}/><input type="hidden" name="membershipId" value={membershipId}/><input type="hidden" name="version" value={version}/>
  <label className="flex min-h-11 items-start gap-3"><input type="checkbox" className="mt-1 shrink-0" name="confirmation" value="yes" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>I request review of my current university membership.</span></label>
  <button type="submit" disabled={pending||!confirmed||["submitted","existing","stale","unavailable"].includes(receipt.status)} className="min-h-11 w-fit rounded-lg bg-teal-800 px-4 py-2 font-semibold text-white disabled:opacity-50">{pending?"Saving…":"Request renewal"}</button>
  {receipt.status!=="idle"&&<p role="status" className="rounded-lg bg-slate-100 p-3 text-sm font-semibold">{messages[receipt.status]}</p>}
 </form>;
}
