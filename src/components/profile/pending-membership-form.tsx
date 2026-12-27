"use client";
import {useActionState,useEffect,useRef,useState} from "react";
import {submitPendingMembershipAction,type PendingMembershipState,type PendingMembershipReceipt} from "@/server/membership/local-pending-membership-actions";
import type {LocalPendingCatalogue} from "@/domain/membership/local-pending-membership-input";
const messages:Record<Exclude<PendingMembershipState,"idle">,string>={submitted:"Your request was saved. Membership is still pending review; no private access has been granted.",existing:"You already have a membership or request at this university. Refresh to see its current status.",invalid:"Choose current academic options for this university.",unavailable:"This signed local request is unavailable. Sign in again if needed.",stale:"The request may have changed in another view. Refresh before trying again.",failed:"The request could not be saved. Please try again."};
const field="w-full min-w-0 min-h-11 rounded-lg border border-slate-400 bg-white px-3 py-2 text-slate-950";
export function PendingMembershipForm({tenant,catalogue}:{tenant:string;catalogue:LocalPendingCatalogue}){
 const [receipt,submit,pending]=useActionState(submitPendingMembershipAction,{status:"idle",generation:0} as PendingMembershipReceipt),state=receipt.status;
 const [campus,setCampus]=useState(""),[division,setDivision]=useState(""),[programme,setProgramme]=useState(""),[year,setYear]=useState(""),[schedule,setSchedule]=useState("");
 const courses=catalogue.programmes.filter(p=>p.divisionId===division),schedules=courses.find(p=>p.id===programme)?.schedules??[];
 const message=useRef<HTMLParagraphElement>(null),blocked=pending||state==="submitted"||state==="existing"||state==="stale"||state==="unavailable";
 useEffect(()=>{if(state!=="idle")message.current?.focus()},[receipt,state]);
 return <form key={receipt.generation} action={submit} className="mt-5 space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
  <input type="hidden" name="tenant" value={tenant}/>
  <div><label htmlFor="campus-request" className="mb-1 block font-semibold">Campus (required)</label><select id="campus-request" name="campus" required className={field} value={campus} onChange={e=>setCampus(e.target.value)} disabled={blocked}><option value="">Choose your campus</option>{catalogue.campuses.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
  <p className="text-sm text-slate-700">You can leave these academic details blank. They are supplied by you, not verification evidence.</p>
  <div className="grid min-w-0 gap-4 sm:grid-cols-2">
   <div><label htmlFor="division-request" className="mb-1 block font-semibold">Academic unit (optional)</label><select id="division-request" name="division" className={field} value={division} disabled={blocked} onChange={e=>{setDivision(e.target.value);setProgramme("");setSchedule("")}}><option value="">Not given</option>{catalogue.divisions.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></div>
   <div><label htmlFor="programme-request" className="mb-1 block font-semibold">Programme (optional)</label><select id="programme-request" name="programme" className={field} value={programme} disabled={blocked} onChange={e=>{setProgramme(e.target.value);setSchedule("")}}><option value="">Not given</option>{courses.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}<option value="not-listed">Not listed</option></select></div>
   <div><label htmlFor="admission-request" className="mb-1 block font-semibold">Admission year (optional)</label><select id="admission-request" name="admissionYear" className={field} value={year} onChange={e=>setYear(e.target.value)} disabled={blocked}><option value="">Not given</option>{catalogue.admissionYears.map(y=><option key={y} value={y}>{y}</option>)}</select></div>
   <div><label htmlFor="schedule-request" className="mb-1 block font-semibold">Study schedule (optional)</label><select id="schedule-request" name="schedule" className={field} value={schedule} onChange={e=>setSchedule(e.target.value)} disabled={blocked}><option value="">Not given</option>{schedules.map(s=><option key={s} value={s}>{s==="day"?"Day":"Evening"}</option>)}</select></div>
  </div>
  <div className="rounded-lg bg-slate-50 p-3 text-sm leading-6"><h2 className="font-semibold">Your request</h2><p>{catalogue.campuses.find(c=>c.id===campus)?.label??"Choose campus"} · {programme==="not-listed"?"Not listed":courses.find(c=>c.id===programme)?.label??"Programme not given"} · {year||"Admission year not given"} · {schedule||"Schedule not given"}</p><p className="mt-1">Review is pending until the university&apos;s appropriate process. This action does not prove membership.</p></div>
  <div className="flex flex-wrap gap-2"><button type="submit" disabled={blocked||!campus} className="min-h-11 rounded-lg bg-teal-800 px-4 py-2 font-semibold text-white disabled:opacity-50">{pending?"Submitting…":"Submit membership request"}</button>{blocked&&!pending&&<button type="button" onClick={()=>window.location.reload()} className="min-h-11 rounded-lg border border-slate-400 px-4 py-2 font-semibold">Refresh request</button>}</div>
  {state!=="idle"&&<p ref={message} role="status" tabIndex={-1} className="rounded-lg bg-slate-50 p-3 text-sm font-semibold">{messages[state]}</p>}
 </form>;
}
