"use client";
import {useActionState} from "react";
import {EVENT_REASON_MAX_LENGTH} from "@/domain/events/events";
export type EventCancelState="idle"|"invalid"|"conflict"|"failed";
type Preview={title:string;venue:string;startsAt:Date;endsAt:Date|null;campusLabel:string;version:number;cancelled:boolean;delivery:"not_started"|"pending"|"complete"|"held"};
export function EventCancelForm({preview,action}:{preview:Preview;action:(state:EventCancelState,form:FormData)=>Promise<EventCancelState>}){
 const [state,submit,pending]=useActionState(action,"idle");
 return <section className="mt-4 min-w-0 text-slate-950">
  <h1 className="text-3xl font-semibold sm:text-4xl">Cancel event</h1>
  <p className="mt-2 text-sm leading-6 text-slate-600">Local fictional exercise · review the saved event and its required notifications.</p>
  <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
   <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">{preview.cancelled?"Cancelled":"Published"} · Version {preview.version}</p>
   <h2 className="mt-2 text-xl font-semibold wrap-anywhere">{preview.title}</h2>
   <dl className="mt-4 grid gap-4 rounded-xl bg-slate-100 p-4 text-sm sm:grid-cols-2">
    <div><dt className="text-slate-600">Campus</dt><dd className="mt-1 font-semibold wrap-anywhere">{preview.campusLabel}</dd></div>
    <div><dt className="text-slate-600">Venue</dt><dd className="mt-1 font-semibold wrap-anywhere">{preview.venue}</dd></div>
    <div><dt className="text-slate-600">Starts</dt><dd className="mt-1 font-semibold wrap-anywhere">{preview.startsAt.toISOString().slice(0,16).replace("T"," ")} UTC</dd></div>
    <div><dt className="text-slate-600">Ends</dt><dd className="mt-1 font-semibold wrap-anywhere">{preview.endsAt?preview.endsAt.toISOString().slice(0,16).replace("T"," ")+" UTC":"Not set"}</dd></div>
   </dl>
   {preview.cancelled?<div role="status" className="mt-5 rounded-xl bg-slate-100 p-4 text-sm leading-6">
    <p className="font-semibold">Event cancelled. Responses are closed.</p>
    <p className="mt-1">{preview.delivery==="complete"?"Required notifications received in the local centre and test mailboxes.":preview.delivery==="held"?"Some required local delivery remains unconfirmed.":"Required local notifications recorded; delivery pending."}</p>
    {preview.delivery!=="complete"&&<p className="mt-1">Reload to view the latest delivery status.</p>}
   </div>:
   <form action={submit} className="mt-5 space-y-4">
    <p className="rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-950">Going and interested students must receive a cancellation notice in the app and by email. This exercise uses only fictional local mailboxes.</p>
    <div><label htmlFor="cancel-reason" className="block text-sm font-semibold">Reason for cancellation</label>
     <textarea id="cancel-reason" name="reason" required maxLength={EVENT_REASON_MAX_LENGTH} rows={3} className="mt-2 block w-full rounded-xl border border-slate-400 p-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2" placeholder="Explain why the event cannot go ahead."/></div>
    <label className="flex items-start gap-3 rounded-xl bg-slate-100 p-3 text-sm leading-6"><input name="confirm" value="yes" type="checkbox" required className="mt-1 size-5 shrink-0"/>Confirm cancellation of this saved event and both required notices.</label>
    {state!=="idle"&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{state==="conflict"?"The event changed. Return to Events and reopen it before trying again.":state==="invalid"?"Enter a reason and confirm the exact saved event.": "Cancellation was not confirmed. No delivery is claimed; reopen the event to check its stored status."}</p>}
    <button disabled={pending||state==="conflict"} className="inline-flex min-h-12 items-center justify-center rounded-xl bg-red-800 px-5 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60">{pending?"Cancelling…":"Confirm cancellation"}</button>
   </form>}
  </div>
 </section>;
}
