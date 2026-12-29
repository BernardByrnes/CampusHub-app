"use client";

import { useActionState, useId, useState } from "react";
import { EVENT_CATEGORIES, formatProposalMinute, type EventCategory } from "@/domain/events/student-event-proposal";
import type { ProposalResult, ProposalView } from "@/server/events/local-student-event-proposals";

export type ProposalFormState = "idle" | ProposalResult;
type Running = (state: ProposalFormState, data: FormData) => Promise<ProposalFormState>;
type Campus = Readonly<{id:string;label:string}>;
const control="min-h-11 min-w-0 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-950";
const primary="min-h-11 rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
const problems:Partial<Record<ProposalResult,string>>={
  invalid:"Check the fields, campus and dates, then try again.",
  stale:"This proposal changed. Reload its latest details before continuing.",
  unavailable:"This action is not available for your current session.",
  pending_limit:"You already have five proposals waiting for review. Wait for a decision or withdraw one before submitting another.",
  failed:"No change was saved. Please try again.",
};

function Result({ state }: { state: ProposalFormState }) {
  return state === "idle" || !problems[state] ? null : <p role="alert" className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">{problems[state]}</p>;
}

export function LocalProposalEditor({ action, campuses, item, submitLabel,timeZone }: {
  action:Running;campuses:readonly Campus[];item?:ProposalView;submitLabel:string;timeZone:string;
}) {
  const [result,dispatch,pending]=useActionState(action,"idle");
  const fieldId=useId();
  const [category,selectCategory]=useState<EventCategory| "">(item?.category??"");
  const [values,change]=useState({
    title:item?.title??"",description:item?.description??"",venue:item?.venue??"",campus:item?.campusId??"",
    customCategory:item?.customCategory??"",startsAt:item?formatProposalMinute(new Date(item.startsAt),timeZone):"",
    endsAt:item?.endsAt?formatProposalMinute(new Date(item.endsAt),timeZone):"",
    reason:"",rsvp:item?.rsvpEnabled??false,
  });
  function set<K extends keyof typeof values>(key:K,value:(typeof values)[K]){change(old=>({...old,[key]:value}));}
  return <form action={dispatch} className="mt-4 grid min-w-0 gap-4" aria-busy={pending}>
    {item&&<input type="hidden" name="version" value={item.version}/>}
    <label className="grid min-w-0 gap-1 text-sm font-semibold">Event title
      <input className={control} name="title" maxLength={160} value={values.title} onChange={e=>set("title", e.target.value)} required readOnly={pending}/>
    </label>
    <div className="grid min-w-0 gap-1 text-sm font-semibold">
      <label htmlFor={fieldId+"-category"}>Category</label>
      <select id={fieldId+"-category"} className={control} name="category" value={category} onChange={e=>selectCategory(e.target.value as EventCategory|"")} required disabled={pending}>
        <option value="">Choose a category</option>{Object.entries(EVENT_CATEGORIES).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select>
    </div>
    {category==="other" ? <label className="grid min-w-0 gap-1 text-sm font-semibold">Custom category
      <input className={control} name="customCategory" value={values.customCategory} onChange={e=>set("customCategory",e.target.value)} maxLength={48} required readOnly={pending}/>
    </label> : <input type="hidden" name="customCategory" value=""/>}
    <label className="grid min-w-0 gap-1 text-sm font-semibold">Description
      <textarea className={control} name="description" maxLength={5000} rows={4} value={values.description} onChange={e=>set("description",e.target.value)} required readOnly={pending}/>
    </label>
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      <div className="grid min-w-0 gap-1 text-sm font-semibold">
        <label htmlFor={fieldId+"-campus"}>Campus</label>
        <select id={fieldId+"-campus"} className={control} name="campus" value={values.campus} onChange={e=>set("campus",e.target.value)} required disabled={pending}>
          <option value="">Choose a campus</option>{campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.label}</option>)}
        </select>
      </div>
      <label className="grid min-w-0 gap-1 text-sm font-semibold">Venue
        <input className={control} name="venue" maxLength={200} value={values.venue} onChange={e=>set("venue",e.target.value)} required readOnly={pending}/>
      </label>
      <label className="grid min-w-0 gap-1 text-sm font-semibold">Starts (campus time)
        <input className={control} name="startsAt" type="datetime-local" value={values.startsAt} onChange={e=>set("startsAt",e.target.value)} required readOnly={pending}/>
      </label>
      <label className="grid min-w-0 gap-1 text-sm font-semibold">Ends (campus time, optional)
        <input className={control} name="endsAt" type="datetime-local" value={values.endsAt} onChange={e=>set("endsAt",e.target.value)} readOnly={pending}/>
      </label>
    </div>
    <p className="text-sm text-slate-700">Campus time zone: {timeZone}.</p>
    <label className="flex min-h-11 items-start gap-3 text-sm font-semibold">
      <input key={pending?"saving":result} className="mt-1 size-5 shrink-0" type="checkbox" name="rsvpEnabled" value="yes"
        checked={values.rsvp} onChange={e=>set("rsvp",e.target.checked)} disabled={pending}/>Allow RSVPs after publication
    </label>
    {item&&<label className="grid min-w-0 gap-1 text-sm font-semibold">Reason for edits
      <textarea className={control} name="reason" maxLength={500} value={values.reason} onChange={e=>set("reason",e.target.value)} required readOnly={pending}/>
      <span className="font-normal text-slate-700">The student who submitted the proposal can see this note.</span>
    </label>}
    <Result state={result}/>
    <div><button type="submit" disabled={pending||!campuses.length||result==="stale"} className={primary}>
      {pending?"Saving…":submitLabel}
    </button></div>
  </form>;
}

export function LocalProposalDecision({ version, action, label, reason, confirmation, dateTimeZone }: {
  version:number;action:Running;label:string;reason?:string;confirmation?:string;dateTimeZone?:string;
}) {
  const [result,dispatch,pending]=useActionState(action,"idle");
  const [note,setNote]=useState(""),[confirm,setConfirm]=useState(false),[start,setStart]=useState(""),[end,setEnd]=useState("");
  return <form action={dispatch} aria-busy={pending} className="mt-3 grid min-w-0 gap-3">
    <input type="hidden" name="version" value={version}/>
    {dateTimeZone&&<div className="grid min-w-0 gap-3 sm:grid-cols-2">
      <label className="grid min-w-0 gap-1 text-sm font-semibold">New start (campus time)<input className={control} name="startsAt"
        type="datetime-local" value={start} onChange={e=>setStart(e.target.value)} required readOnly={pending}/></label>
      <label className="grid min-w-0 gap-1 text-sm font-semibold">New end (campus time, optional)<input className={control} name="endsAt"
        type="datetime-local" value={end} onChange={e=>setEnd(e.target.value)} readOnly={pending}/></label>
      <p className="text-sm text-slate-700 sm:col-span-2">Campus time zone: {dateTimeZone}.</p>
    </div>}
    {reason&&<label className="grid min-w-0 gap-1 text-sm font-semibold">{reason}
      <textarea className={control} name="reason" value={note} onChange={e=>setNote(e.target.value)} maxLength={500} rows={3} required readOnly={pending}/>
    </label>}
    {confirmation&&<label className="flex min-h-11 items-start gap-2 text-sm font-semibold">
      <input key={pending?"saving":result} name="confirmed" type="checkbox" value="yes" checked={confirm} onChange={e=>setConfirm(e.target.checked)}
        className="mt-1 size-5 shrink-0" required disabled={pending}/>{confirmation}
    </label>}
    <Result state={result}/>
    <div><button type="submit" className={primary} disabled={pending||result==="stale"||!!confirmation&&!confirm}>{pending?"Saving…":label}</button></div>
  </form>;
}
