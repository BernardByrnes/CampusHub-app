"use client";
import {useActionState,useEffect,useRef} from "react";
import Link from "next/link";
import type {EventDraftFields} from "@/server/events/publisher-event-drafts";

export type EventPublishState="idle"|"invalid"|"conflict"|"failed"|"published";
function universityTimeFormatter(timezone:string|undefined):Intl.DateTimeFormat|null{
  if(!timezone)return null;
  try{return new Intl.DateTimeFormat("en-GB",{timeZone:timezone,weekday:"short",day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",timeZoneName:"short"});}
  catch{return null;}
}
export function EventPublishForm({draft,version,campusLabel,organiserLabel,tenantTimezone,action}:{draft:EventDraftFields;version:number;campusLabel:string;organiserLabel?:string;tenantTimezone?:string;
  action:(previous:EventPublishState,form:FormData)=>Promise<EventPublishState>}){
  const [state,submit,pending]=useActionState(action,"idle" as EventPublishState);
  const messageRef=useRef<HTMLParagraphElement>(null),published=state==="published";
  const message=published?"Event published. Students can now see this saved event in their university’s local Events list.":
    state==="invalid"?"Confirm the saved event and make sure its start time is still in the future.":
    state==="conflict"?"This saved draft changed or is no longer available. Return to the event list and review it again.":
    state==="failed"?"The event was not published. Review the saved draft and try again.":null;
  useEffect(()=>{if(message)messageRef.current?.focus()},[message]);
  const date=(v:Date)=>v.toISOString().slice(0,16).replace("T"," ")+" UTC";
  const universityTime=universityTimeFormatter(tenantTimezone);
  const previewTime=(v:Date)=>universityTime?<>
    <time dateTime={v.toISOString()} className="block wrap-anywhere">{universityTime.format(v)}</time>
    <span className="mt-1 block text-xs font-normal text-slate-600">Saved UTC: <span>{date(v)}</span></span>
  </>:date(v);
  return <section aria-labelledby="event-publish-heading" className="mt-5 text-slate-950">
    <h1 id="event-publish-heading" className="text-3xl font-semibold tracking-tight sm:text-4xl">Publish event</h1>
    <p className="mt-2 text-sm leading-6 text-slate-600">Review the exact saved version, not unsaved edits.</p>
    <div className="mt-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Fictional local event exercise</p>
      <h2 className="mt-2 wrap-anywhere text-xl font-semibold">{draft.title}</h2>
      <p className="mt-2 text-sm text-slate-600">{published?"Published saved event":"Private draft"} · Version {published?version+1:version}</p>
      <p className="mt-4 whitespace-pre-wrap wrap-anywhere text-base leading-6 text-slate-700">{draft.description}</p>
      <dl className="mt-5 grid gap-4 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
        <div><dt className="text-slate-600">Campus</dt><dd className="mt-1 wrap-anywhere font-semibold">{campusLabel}</dd></div>
        <div><dt className="text-slate-600">Venue</dt><dd className="mt-1 wrap-anywhere font-semibold">{draft.venue}</dd></div>
        {organiserLabel&&<div><dt className="text-slate-600">Organiser</dt><dd className="mt-1 wrap-anywhere font-semibold">{organiserLabel}</dd></div>}
        <div><dt className="text-slate-600">Starts</dt><dd className="mt-1 font-semibold">{previewTime(draft.startsAt)}</dd></div>
        <div><dt className="text-slate-600">Ends</dt><dd className="mt-1 font-semibold">{draft.endsAt?previewTime(draft.endsAt):"Not specified"}</dd></div>
        <div><dt className="text-slate-600">Audience</dt><dd className="mt-1 font-semibold">University members</dd></div>
        <div><dt className="text-slate-600">RSVPs</dt><dd className="mt-1 font-semibold">{draft.rsvpEnabled?"On for this exercise":"Off for this exercise"}</dd></div>
      </dl>
      {tenantTimezone!==undefined&&<p className="mt-3 text-sm leading-6 text-slate-700">{universityTime?<span>Students see <strong>{tenantTimezone}</strong> time. The saved UTC schedule is shown for comparison.</span>:"University time is unavailable. The saved UTC schedule is shown."}</p>}
      {message&&<p ref={messageRef} tabIndex={-1} role={published?"status":"alert"} className={"mt-5 rounded-xl p-3 text-sm leading-6 "+(published?"bg-green-50 text-green-900":"bg-red-50 text-red-900")}>{message}</p>}
      {published?<Link href="/publisher/events" prefetch={false} className="mt-4 inline-flex min-h-12 items-center font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2">Back to event drafts</Link>:
        <form action={submit} aria-busy={pending} className="mt-5 space-y-4">
          <label className="flex min-h-12 items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm leading-6"><input name="confirm" type="checkbox" value="yes" required disabled={pending} className="mt-1 size-5 shrink-0 accent-slate-950"/>Confirm publication of this saved event.</label>
          <button type="submit" disabled={pending||state==="conflict"} className="inline-flex min-h-12 items-center rounded-xl bg-slate-950 px-5 font-semibold text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2">{pending?"Publishing…":"Publish this event"}</button>
        </form>}
    </div>
  </section>;
}
