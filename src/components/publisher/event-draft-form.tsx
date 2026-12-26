"use client";
import {useActionState,useEffect,useRef,useState} from "react";
import type {EventDraftFields,EventCampusChoice} from "@/server/events/publisher-event-drafts";

export type EventEditorState="idle"|"invalid"|"conflict"|"failed";
const control="w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-3 text-base text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950";
export function EventDraftForm({draft,version,campuses,action,publicationExercise=false}:{draft?:EventDraftFields;version?:number;campuses:EventCampusChoice[];publicationExercise?:boolean;
  action:(previous:EventEditorState,form:FormData)=>Promise<EventEditorState>}){
  const [state,formAction,pending]=useActionState(action,"idle");
  const [expectedVersion]=useState(version);
  const [fields,setFields]=useState({title:draft?.title??"",description:draft?.description??"",venue:draft?.venue??"",
    campusId:draft?.campusId??"",startsAt:draft?.startsAt.toISOString().slice(0,-1)??"",endsAt:draft?.endsAt?.toISOString().slice(0,-1)??"",
    rsvpEnabled:draft?.rsvpEnabled??false});
  const errorRef=useRef<HTMLParagraphElement>(null),conflict=state==="conflict";
  const error=state==="invalid"?"Check the required fields, campus and UTC dates. Your entries have been retained.":
    conflict?"This draft changed or is no longer editable. Your unsaved entries are here; copy them before reopening the saved draft.":
    state==="failed"?"Your draft was not saved. Your entries have been retained; try again.":undefined;
  useEffect(()=>{if(error)errorRef.current?.focus()},[error]);
  function update<K extends keyof typeof fields>(key:K,value:(typeof fields)[K]){setFields(previous=>({...previous,[key]:value}))}
  return <section className="mt-4 text-slate-950" aria-labelledby="event-editor-heading">
    <h1 id="event-editor-heading" className="text-3xl font-semibold tracking-tight sm:text-4xl">{draft?"Edit event":"New event"}</h1>
    <p className="mt-2 text-sm leading-6 text-slate-600">Save the details now. Drafts are not visible to students.</p>
    <form action={formAction} aria-busy={pending} aria-describedby={error?"event-editor-error":undefined} className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_15rem]">
      <div className="grid min-w-0 gap-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        {expectedVersion!==undefined&&<input type="hidden" name="expectedVersion" value={expectedVersion}/>}
        <label className="grid gap-2 text-sm font-semibold">Event title
          <input name="title" required maxLength={160} readOnly={pending} className={control} value={fields.title} onChange={e=>update("title",e.target.value)}/>
        </label>
        <label className="grid gap-2 text-sm font-semibold">Description
          <textarea name="description" required maxLength={5000} rows={5} readOnly={pending} className={control+" resize-y leading-6"} value={fields.description} onChange={e=>update("description",e.target.value)}/>
        </label>
        <label className="grid gap-2 text-sm font-semibold">Venue
          <input name="venue" required maxLength={200} readOnly={pending} className={control} value={fields.venue} onChange={e=>update("venue",e.target.value)}/>
        </label>
        <label className="grid gap-2 text-sm font-semibold">Campus
          <select name="campusId" required disabled={pending} className={control} value={fields.campusId} onChange={e=>update("campusId",e.target.value)}>
            <option value="" disabled>Choose a campus</option>{campuses.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="grid min-w-0 gap-2 text-sm font-semibold">Starts (UTC)
            <input name="startsAt" type="datetime-local" step="0.001" required readOnly={pending} aria-describedby="event-utc-hint" className={control} value={fields.startsAt} onChange={e=>update("startsAt",e.target.value)}/>
          </label>
          <label className="grid min-w-0 gap-2 text-sm font-semibold">Ends (UTC, optional)
            <input name="endsAt" type="datetime-local" step="0.001" readOnly={pending} aria-describedby="event-utc-hint" className={control} value={fields.endsAt} onChange={e=>update("endsAt",e.target.value)}/>
          </label>
        </div>
        <p id="event-utc-hint" className="-mt-2 text-xs text-slate-600">Enter Coordinated Universal Time (UTC), not the browser’s local time. End time must be after start.</p>
        <label className="flex min-h-12 items-center gap-3 rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold">
          {/* React form actions reset native checkbox defaults on completion; remount from retained controlled state. */}
          <input key={pending?"pending":"settled:"+state} type="checkbox" name="rsvpEnabled" value="yes" checked={fields.rsvpEnabled} disabled={pending} onChange={e=>update("rsvpEnabled",e.target.checked)} className="size-5 shrink-0 accent-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2"/>
          Allow RSVPs when this event is published
        </label>
        {error&&<p id="event-editor-error" ref={errorRef} role="alert" tabIndex={-1} className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{error}</p>}
        <div className="flex justify-end border-t border-slate-200 pt-4">
          <button type="submit" disabled={pending||conflict||campuses.length===0} className="min-h-12 w-full rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 sm:w-auto">{pending?"Saving draft…":"Save draft"}</button>
        </div>
      </div>
      <aside aria-label="Draft settings" className="h-fit rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Draft settings</h2>
        <dl className="mt-4 grid gap-3 text-sm">
          <div><dt className="text-slate-600">Status</dt><dd className="font-medium">Draft</dd></div>
          <div><dt className="text-slate-600">Visibility</dt><dd className="font-medium">Members</dd></div>
          <div><dt className="text-slate-600">Audience</dt><dd className="font-medium">Entire university</dd></div>
          {expectedVersion!==undefined&&<div><dt className="text-slate-600">Editing version</dt><dd className="font-medium">{expectedVersion}</dd></div>}
        </dl>
        <p className="mt-4 border-t border-slate-200 pt-4 text-sm text-slate-600">{publicationExercise?"Eligible saved drafts can be reviewed for publication from the event list. Cancellation is unavailable.":"Publishing and cancellation are unavailable in this local workspace."}</p>
      </aside>
    </form>
  </section>;
}
