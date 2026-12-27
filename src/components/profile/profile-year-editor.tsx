"use client";
import {useActionState,useEffect,useRef,useState} from "react";
import {useRouter} from "next/navigation";
import {correctProfileYearAction,type ProfileYearState} from "@/server/membership/profile-year-actions";
const messages:Record<Exclude<ProfileYearState,"idle">,string>={saved:"Academic year saved. Your membership and verification are unchanged.",unchanged:"No changes to save.",stale:"Your profile changed in another view. Refresh to see current details before editing.",invalid:"This year cannot be changed here. Choose an available option.",unavailable:"Your current profile could not be verified. Return to Campus Home or sign in again.",failed:"The change could not be saved. No change was applied."};
export function ProfileYearEditor({tenant,initial,version,years}:{tenant:string;initial:number|null;version:string;years:readonly number[]}){
 const [state,submit,pending]=useActionState(correctProfileYearAction,"idle" as ProfileYearState);
 const [choice,setChoice]=useState({version,value:initial===null?"":String(initial)});const value=choice.version===version?choice.value:initial===null?"":String(initial);const router=useRouter();const message=useRef<HTMLParagraphElement>(null);
 useEffect(()=>{if(state!=="idle")message.current?.focus();},[state]);
 return <div className="mt-4 rounded-xl border border-slate-200 p-4">
  <h3 className="font-semibold">Update academic year</h3><p className="mt-2 text-sm leading-6 text-slate-700">This local example lets you provide or correct your own academic year. It does not verify membership or change access. You may leave it blank.</p>
  <form action={submit} className="mt-3 space-y-3">
   <input type="hidden" name="tenant" value={tenant}/><input type="hidden" name="version" value={version}/>
   <label htmlFor="own-profile-year" className="block text-sm font-semibold">Your academic year (optional)</label>
   <select id="own-profile-year" name="year" className="min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 py-2" value={value} onChange={e=>setChoice({version,value:e.target.value})} disabled={pending||state==="stale"||state==="unavailable"}>
    <option value="">Not provided</option>{initial!==null&&!years.includes(initial)&&<option value={String(initial)} disabled>Current year {initial} (not an available choice)</option>}{years.map(year=><option key={year} value={year}>Year {year}</option>)}
   </select>
   <div className="flex flex-wrap gap-2"><button disabled={pending||state==="stale"||state==="unavailable"} className="min-h-11 rounded-lg bg-teal-800 px-4 py-2 font-semibold text-white disabled:opacity-50" type="submit">{pending?"Saving…":"Save academic year"}</button>
   {state==="stale"&&<button className="min-h-11 rounded-lg border border-slate-400 px-4 py-2 font-semibold" type="button" onClick={()=>window.location.reload()}>Refresh profile</button>}
   <button disabled={pending} className="min-h-11 rounded-lg border border-slate-400 px-4 py-2 font-semibold" type="button" onClick={()=>router.refresh()}>Check current details</button></div>
  </form>
  {state!=="idle"&&<p ref={message} role="status" tabIndex={-1} className="mt-3 rounded-lg bg-slate-50 p-3 text-sm font-semibold">{messages[state]}</p>}
 </div>;
}
