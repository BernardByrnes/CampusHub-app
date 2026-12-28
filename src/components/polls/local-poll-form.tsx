"use client";
import { Celebration } from "@/components/ui/celebration";
import {useActionState,useId} from "react";
import {applyLocalPollAction,type LocalPollReceipt} from "@/server/polls/local-poll-actions";
const initial:LocalPollReceipt={status:"idle",generation:0};
const messages:Record<LocalPollReceipt["status"],string>={idle:"",created:"Draft created.",edited:"Draft updated.",opened:"Poll opened.",closed:"Poll closed.",voted:"Your response was recorded.",existing:"Your response has already been recorded.",unchanged:"No changes were needed.",stale:"This poll changed. Refresh before trying again.",invalid:"Check your selections and confirmation.",unavailable:"This action is unavailable.",failed:"The action did not complete. No result is confirmed."};
export function LocalPollForm({tenant,operation,poll}:{tenant:string;operation:"create"|"edit"|"open"|"close"|"vote";poll?:{id:string;version:number;question:string;options:string[]}}){
 const [receipt,action,pending]=useActionState(applyLocalPollAction,initial),id=useId();
 const label={create:"Create draft",edit:"Save changes",open:"Open poll",close:"Close poll",vote:"Submit anonymous response"}[operation];
 return <form action={action} className="mt-3 grid min-w-0 gap-3 rounded-lg border border-slate-300 bg-white p-3">
 <input type="hidden" name="tenant" value={tenant}/><input type="hidden" name="operation" value={operation}/>
 {poll&&<><input type="hidden" name="id" value={poll.id}/><input type="hidden" name="version" value={poll.version}/></>}
 {(operation==="create"||operation==="edit")&&<><label htmlFor={id+"q"} className="font-medium">Question</label><input key={poll?.version??receipt.generation} id={id+"q"} name="question" required maxLength={180} defaultValue={poll?.question??""} className="min-h-11 w-full rounded border border-slate-400 px-2"/>{[0,1,2,3].map(i=><div key={i}><label htmlFor={id+"o"+i} className="block font-medium">Option {i+1}{i>=2?" (optional)":""}</label><input id={id+"o"+i} name={"option"+i} required={i<2} maxLength={100} defaultValue={poll?.options[i]??""} className="min-h-11 w-full rounded border border-slate-400 px-2"/></div>)}</>}
 {operation==="vote"&&poll&&<fieldset className="min-w-0"><legend className="font-semibold">Choose one option</legend>{poll.options.map((o,i)=><label key={i} className="flex min-h-11 items-center gap-2 wrap-anywhere"><input type="radio" name="choice" value={i} required/>{o}</label>)}</fieldset>}
 <label className="flex min-h-11 items-start gap-2 text-sm"><input type="checkbox" name="confirmation" value="yes" required className="mt-1"/><span>{operation==="vote"?"I understand I can respond once and cannot change my response.":operation==="close"?"I understand this poll cannot be reopened.":"I confirm this action."}</span></label>
 <button type="submit" disabled={pending} className="min-h-11 rounded bg-slate-950 px-3 py-2 font-semibold text-white disabled:opacity-60">{pending?"Working…":label}</button>
 {receipt.status==="voted" && !pending && <Celebration />}
 <p role="status" className="text-sm font-medium wrap-anywhere">{messages[receipt.status]}</p>
 </form>
}
