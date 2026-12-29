"use client";

import { useActionState, useId, useState } from "react";
import { CampusButton, CampusInput, CampusLabel, CampusSelect, CampusStatus, CampusTextarea } from "@/components/ui/campus-controls";
import { EVENT_CATEGORIES, formatProposalMinute, type EventCategory } from "@/domain/events/student-event-proposal";
import type { ProposalResult, ProposalView } from "@/server/events/local-student-event-proposals";

export type ProposalFormState = "idle" | ProposalResult;
type Running = (state: ProposalFormState, data: FormData) => Promise<ProposalFormState>;
type Campus = Readonly<{id:string;label:string}>;
const problems:Partial<Record<ProposalResult,string>>={
  invalid:"Check the fields, campus and dates, then try again.",
  stale:"This proposal changed. Reload its latest details before continuing.",
  unavailable:"This action is not available for your current session.",
  pending_limit:"You already have five proposals waiting for review. Wait for a decision or withdraw one before submitting another.",
  failed:"No change was saved. Please try again.",
};

function Result({ state }: { state: ProposalFormState }) {
  return state === "idle" || !problems[state] ? null : <CampusStatus role="alert" variant="caution">{problems[state]}</CampusStatus>;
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
    <CampusLabel stacked>Event title
      <CampusInput name="title" maxLength={160} value={values.title} onChange={e=>set("title", e.target.value)} required readOnly={pending}/>
    </CampusLabel>
    <div className="grid min-w-0 gap-1 text-sm font-semibold">
      <CampusLabel htmlFor={fieldId+"-category"}>Category</CampusLabel>
      <CampusSelect id={fieldId+"-category"} name="category" value={category} onChange={e=>selectCategory(e.target.value as EventCategory|"")} required disabled={pending}>
        <option value="">Choose a category</option>{Object.entries(EVENT_CATEGORIES).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </CampusSelect>
    </div>
    {category==="other" ? <CampusLabel stacked>Custom category
      <CampusInput name="customCategory" value={values.customCategory} onChange={e=>set("customCategory",e.target.value)} maxLength={48} required readOnly={pending}/>
    </CampusLabel> : <input type="hidden" name="customCategory" value=""/>}
    <CampusLabel stacked>Description
      <CampusTextarea name="description" maxLength={5000} rows={4} value={values.description} onChange={e=>set("description",e.target.value)} required readOnly={pending}/>
    </CampusLabel>
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      <div className="grid min-w-0 gap-1 text-sm font-semibold">
        <CampusLabel htmlFor={fieldId+"-campus"}>Campus</CampusLabel>
        <CampusSelect id={fieldId+"-campus"} name="campus" value={values.campus} onChange={e=>set("campus",e.target.value)} required disabled={pending}>
          <option value="">Choose a campus</option>{campuses.map(campus=><option key={campus.id} value={campus.id}>{campus.label}</option>)}
        </CampusSelect>
      </div>
      <CampusLabel stacked>Venue
        <CampusInput name="venue" maxLength={200} value={values.venue} onChange={e=>set("venue",e.target.value)} required readOnly={pending}/>
      </CampusLabel>
      <CampusLabel stacked>Starts (campus time)
        <CampusInput name="startsAt" type="datetime-local" value={values.startsAt} onChange={e=>set("startsAt",e.target.value)} required readOnly={pending}/>
      </CampusLabel>
      <CampusLabel stacked>Ends (campus time, optional)
        <CampusInput name="endsAt" type="datetime-local" value={values.endsAt} onChange={e=>set("endsAt",e.target.value)} readOnly={pending}/>
      </CampusLabel>
    </div>
    <p className="text-sm text-slate-700">Campus time zone: {timeZone}.</p>
    <CampusLabel className="flex min-h-11 items-start gap-3 text-sm font-semibold">
      <input key={pending?"saving":result} className="mt-1 size-5 shrink-0" type="checkbox" name="rsvpEnabled" value="yes"
        checked={values.rsvp} onChange={e=>set("rsvp",e.target.checked)} disabled={pending}/>Allow RSVPs after publication
    </CampusLabel>
    {item&&<CampusLabel stacked>Reason for edits
      <CampusTextarea name="reason" maxLength={500} value={values.reason} onChange={e=>set("reason",e.target.value)} required readOnly={pending}/>
      <span className="font-normal text-slate-700">The student who submitted the proposal can see this note.</span>
    </CampusLabel>}
    <Result state={result}/>
    <div><CampusButton type="submit" disabled={pending||!campuses.length||result==="stale"}>
      {pending?"Saving…":submitLabel}
    </CampusButton></div>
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
      <CampusLabel stacked>New start (campus time)<CampusInput name="startsAt"
        type="datetime-local" value={start} onChange={e=>setStart(e.target.value)} required readOnly={pending}/></CampusLabel>
      <CampusLabel stacked>New end (campus time, optional)<CampusInput name="endsAt"
        type="datetime-local" value={end} onChange={e=>setEnd(e.target.value)} readOnly={pending}/></CampusLabel>
      <p className="text-sm text-slate-700 sm:col-span-2">Campus time zone: {dateTimeZone}.</p>
    </div>}
    {reason&&<CampusLabel stacked>{reason}
      <CampusTextarea name="reason" value={note} onChange={e=>setNote(e.target.value)} maxLength={500} rows={3} required readOnly={pending}/>
    </CampusLabel>}
    {confirmation&&<CampusLabel className="flex min-h-11 items-start gap-2 text-sm font-semibold">
      <input key={pending?"saving":result} name="confirmed" type="checkbox" value="yes" checked={confirm} onChange={e=>setConfirm(e.target.checked)}
        className="mt-1 size-5 shrink-0" required disabled={pending}/>{confirmation}
    </CampusLabel>}
    <Result state={result}/>
    <div><CampusButton type="submit" disabled={pending||result==="stale"||!!confirmation&&!confirm}>{pending?"Saving…":label}</CampusButton></div>
  </form>;
}
