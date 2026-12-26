"use client";
import {useActionState,useEffect,useRef,useState} from "react";

export type RevisionState="idle"|"failed"|"stale"|"invalid"|"unchanged";
type Notice=Readonly<{title:string;body:string;version:number;authorOfficeLabel:string;publishAt:Date}>;
export function PublicationCorrectionForm({notice,action}:{
  notice:Notice; action:(previous:RevisionState,form:FormData)=>Promise<RevisionState>;
}){
  const [state,submit,pending]=useActionState(action,"idle" as RevisionState);
  const [title,setTitle]=useState(notice.title),[body,setBody]=useState(notice.body),[reason,setReason]=useState("");
  const errorRef=useRef<HTMLParagraphElement>(null);
  const message=state==="stale"?"This publication changed. Reopen the saved current version before making another change.":
    state==="invalid"?"Check the required fields, reason and confirmation. Your text is retained.":
    state==="unchanged"?"Nothing changed. Make a correction before saving a new version.":
    state==="failed"?"The publication was not changed. Try again.":null;
  useEffect(()=>{if(message)errorRef.current?.focus()},[message]);
  return <section aria-labelledby="publication-revision-heading" className="mx-auto mt-5 max-w-3xl rounded-2xl border border-slate-200 bg-white p-5 sm:p-8">
    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Fictional local publication exercise</p>
    <h1 id="publication-revision-heading" className="mt-2 text-3xl font-semibold">Correct publication</h1>
    <p className="mt-2 text-sm leading-6 text-slate-600">Published · Version {notice.version} · {notice.authorOfficeLabel}</p>
    <p className="mt-4 text-sm leading-6 text-slate-700">Update the text of this ordinary publication. The original date, author office and audience stay the same.</p>
    <form action={submit} aria-busy={pending} className="mt-5 space-y-4">
        <div className="grid gap-2"><label htmlFor="revision-title" className="text-sm font-semibold">Title</label><input id="revision-title" name="title" required maxLength={180} value={title} onChange={e=>setTitle(e.target.value)} readOnly={pending} className="min-h-12 w-full min-w-0 rounded-xl border border-slate-400 p-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2"/></div>
        <div className="grid gap-2"><label htmlFor="revision-body" className="text-sm font-semibold">Body</label><textarea id="revision-body" name="body" required maxLength={6000} rows={8} value={body} onChange={e=>setBody(e.target.value)} readOnly={pending} className="w-full min-w-0 rounded-xl border border-slate-400 p-3 text-base leading-7 focus-visible:outline-2 focus-visible:outline-offset-2"/></div>
      <div className="grid gap-2"><label htmlFor="revision-reason" className="text-sm font-semibold">Correction reason</label><textarea id="revision-reason" name="reason" required maxLength={300} rows={3} value={reason} onChange={e=>setReason(e.target.value)} readOnly={pending} className="w-full min-w-0 rounded-xl border border-slate-400 p-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2"/><p className="text-sm text-slate-600">Short internal reason. Do not include student personal details.</p></div>
      <label className="flex min-h-12 items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm leading-6"><input type="checkbox" name="confirm" value="yes" required className="mt-1 size-5"/>Confirm correction of this saved version.</label>
      {message&&<p ref={errorRef} tabIndex={-1} role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-900">{message}</p>}
      <button type="submit" disabled={pending||state==="stale"} className="inline-flex min-h-12 items-center rounded-xl bg-slate-950 px-5 font-semibold text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2">{pending?"Saving…":"Save correction"}</button>
    </form>
  </section>
}
