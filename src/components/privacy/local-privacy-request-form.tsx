"use client";
import {useActionState,useEffect,useId,useRef} from "react";
import {useRouter} from "next/navigation";
import {privacyRequestKinds,privacyRequestLabels,type PrivacyRequestOutcome} from "@/domain/privacy/local-privacy-request";
export type PrivacyFormState="idle"|PrivacyRequestOutcome;
const messages={received:"Your fictional request has been received. The private receipt is listed below.",existing:"A request of this type is already recorded. Your existing receipt is listed below.",invalid:"Choose a request type and confirm the fictional exercise.",unavailable:"This action is unavailable. No result can be confirmed."};
export function LocalPrivacyRequestForm({action}:{action:(prev:PrivacyFormState,form:FormData)=>Promise<PrivacyFormState>}){
 const [state,submit,pending]=useActionState(action,"idle" as PrivacyFormState),status=useRef<HTMLParagraphElement>(null),id=useId(),router=useRouter();
 useEffect(()=>{if(!pending&&state!=="idle"){status.current?.focus();if(state==="received"||state==="existing")router.refresh()}},[state,pending,router]);
 return <div className="space-y-3 min-w-0">{state!=="idle"&&<p ref={status} tabIndex={-1} role={state==="received"||state==="existing"?"status":"alert"} className="rounded bg-slate-100 p-3 text-sm">{messages[state]}</p>}
 <form action={submit} aria-busy={pending} className="grid min-w-0 gap-3">
 <label htmlFor={id+"-kind"} className="font-semibold text-sm">Request type</label>
 <select id={id+"-kind"} name="kind" defaultValue="" required disabled={pending} className="min-h-12 min-w-0 w-full rounded border border-slate-500 bg-white px-2"><option value="">Choose a request</option>{privacyRequestKinds.map(kind=><option value={kind} key={kind}>{privacyRequestLabels[kind]}</option>)}</select>
 <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="confirm" value="yes" required disabled={pending} className="mt-1 size-5 shrink-0"/>I understand this is a fictional request and does not change or disclose any data.</label>
 <button type="submit" disabled={pending} className="min-h-12 w-full rounded-lg bg-slate-950 px-3 py-2 font-semibold text-white disabled:opacity-50">{pending?"Working…":"Submit private request"}</button>
 </form></div>
}
