"use client";
import {useActionState} from "react";
import {EVENT_REASON_MAX_LENGTH} from "@/domain/events/events";
export type EventPostponeState="idle"|"invalid"|"conflict"|"failed";
type Preview={title:string;venue:string;startsAt:Date;endsAt:Date|null;campusLabel:string;version:number;postponed:boolean;priorStartsAt:Date|null;reason:string|null;
 delivery:"not_started"|"pending"|"complete"|"withheld"|"none"|"held"|"awaiting_recovery"};
const textTime=(value:Date|null)=>value?value.toISOString().slice(0,16).replace("T"," ")+" UTC":"Not set";
const inputClass="mt-2 block w-full min-w-0 rounded-xl border border-slate-400 bg-white p-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2";
export function EventPostponeForm({preview,action}:{preview:Preview;action:(state:EventPostponeState,form:FormData)=>Promise<EventPostponeState>}){
 const [state,submit,pending]=useActionState(action,"idle");
 return <section className="mt-4 min-w-0 text-slate-950">
  <h1 className="text-3xl font-semibold sm:text-4xl">Postpone event</h1>
  <p className="mt-2 text-sm leading-6 text-slate-600">Local fictional exercise · change the saved schedule and notify eligible students in-app only.</p>
  <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
   <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">{preview.postponed?"Postponed":"Published"} · Version {preview.version}</p>
   <h2 className="mt-2 text-xl font-semibold wrap-anywhere">{preview.title}</h2>
   <dl className="mt-4 grid gap-4 rounded-xl bg-slate-100 p-4 text-sm sm:grid-cols-2">
    <div className="min-w-0"><dt className="text-slate-600">Campus</dt><dd className="mt-1 font-semibold wrap-anywhere">{preview.campusLabel}</dd></div>
    <div className="min-w-0"><dt className="text-slate-600">Venue</dt><dd className="mt-1 font-semibold wrap-anywhere">{preview.venue}</dd></div>
    <div className="min-w-0"><dt className="text-slate-600">{preview.postponed?"Replacement start":"Saved start"}</dt><dd className="mt-1 font-semibold wrap-anywhere">{textTime(preview.startsAt)}</dd></div>
    <div className="min-w-0"><dt className="text-slate-600">{preview.postponed?"Replacement end":"Saved end"}</dt><dd className="mt-1 font-semibold wrap-anywhere">{textTime(preview.endsAt)}</dd></div>
    {preview.postponed&&<div className="min-w-0"><dt className="text-slate-600">Postponed from</dt><dd className="mt-1 font-semibold wrap-anywhere">{textTime(preview.priorStartsAt)}</dd></div>}
   </dl>
   {preview.postponed?<div role="status" className="mt-5 rounded-xl bg-slate-100 p-4 text-sm leading-6">
    <p className="font-semibold">Event postponed. Responses are closed until republished.</p>
    <p className="mt-1 wrap-anywhere">Reason: {preview.reason}</p>
    <p className="mt-1">{preview.delivery==="complete"?"Opted-in RSVP students received the local in-app change notice.":preview.delivery==="withheld"?"Local notices settled; some were withheld.":preview.delivery==="none"?"No eligible opted-in RSVP notices were required.":preview.delivery==="held"?"Some local delivery remains unconfirmed.":preview.delivery==="awaiting_recovery"?"Some local alerts are waiting for delivery.":"Local change notices recorded; delivery pending."}</p>
    {(preview.delivery==="pending"||preview.delivery==="held"||preview.delivery==="awaiting_recovery")&&<p className="mt-1">Reload to view the latest delivery status.</p>}
   </div>:
   <form action={submit} className="mt-5 space-y-4 min-w-0">
    <p className="rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-950">Students who are going or interested and have Event-change alerts enabled receive one in-app notice. No external email is sent.</p>
    <div className="min-w-0"><label htmlFor="postpone-start" className="block text-sm font-semibold">Replacement start (UTC)</label>
     <input id="postpone-start" name="startsAt" type="datetime-local" required className={inputClass}/></div>
    <div className="min-w-0"><label htmlFor="postpone-end" className="block text-sm font-semibold">Replacement end (UTC, optional)</label>
     <input id="postpone-end" name="endsAt" type="datetime-local" className={inputClass}/></div>
    <div><label htmlFor="postpone-reason" className="block text-sm font-semibold">Reason for postponement</label>
     <textarea id="postpone-reason" name="reason" required maxLength={EVENT_REASON_MAX_LENGTH} rows={3} className={inputClass} placeholder="Explain the date change."/></div>
    <label className="flex items-start gap-3 rounded-xl bg-slate-100 p-3 text-sm leading-6"><input name="confirm" value="yes" type="checkbox" required className="mt-1 size-5 shrink-0"/>Postpone and notify students with Event-change alerts enabled.</label>
    {state!=="idle"&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{state==="conflict"?"The event changed. Return to Events and reopen it.":state==="invalid"?"Enter a valid replacement schedule, reason, and confirmation.":"Postponement was not confirmed. Reopen to check the stored status."}</p>}
    <button disabled={pending||state==="conflict"} className="inline-flex min-h-12 max-w-full items-center justify-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60">{pending?"Postponing…":"Confirm postponement"}</button>
   </form>}
  </div>
 </section>;
}
