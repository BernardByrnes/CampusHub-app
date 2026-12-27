"use client";
import {useActionState,useEffect,useRef,useState} from "react";
import type {LocalRetractionPreview} from "@/server/publications/local-publication-retraction";
export type RetractionState="idle"|"invalid"|"stale"|"failed";
export function PublicationRetractionForm({notice,action}:{notice:LocalRetractionPreview;action:(previous:RetractionState,form:FormData)=>Promise<RetractionState>}){
 const [state,submit,pending]=useActionState(action,"idle"),[reason,setReason]=useState("");
 const feedback=useRef<HTMLParagraphElement>(null);
 const message=state==="stale"?"This publication or your permission changed. Return to the current list.":
   state==="invalid"?"A reason and explicit confirmation are required.":state==="failed"?"The publication was not retracted. Your reason is retained.":null;
 useEffect(()=>{if(message)feedback.current?.focus()},[message]);
 return <section className="mx-auto mt-5 max-w-3xl rounded-2xl border border-slate-200 bg-white p-5 sm:p-8" aria-labelledby="retract-heading">
   <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Fictional local publication exercise</p>
   <h1 id="retract-heading" className="mt-2 text-3xl font-semibold wrap-anywhere">Retract publication</h1>
   <p className="mt-3 text-sm leading-6 text-slate-700">Retracting this saved version archives it and removes it from current student views. The original content and prior history are retained; content already seen by a student cannot be withdrawn.</p>
   <div className="mt-4 min-w-0 rounded-xl border border-slate-200 p-4">
     <p className="text-sm font-semibold text-slate-600">Published · Version {notice.version}</p>
     <h2 className="mt-2 text-xl font-semibold wrap-anywhere">{notice.title}</h2>
     <p className="mt-1 text-sm wrap-anywhere">{notice.authorOfficeLabel}</p>
     <p className="mt-1 text-sm">University members · <time dateTime={notice.publishAt.toISOString()}>{notice.publishAt.toISOString().slice(0,16).replace("T"," ")} UTC</time></p>
     <p className="mt-3 whitespace-pre-wrap wrap-anywhere">{notice.body}</p>
   </div>
   <form action={submit} aria-busy={pending} className="mt-5 space-y-4">
     <div className="grid min-w-0 gap-2"><label htmlFor="retract-reason" className="text-sm font-semibold">Retraction reason</label>
       <textarea id="retract-reason" name="reason" required maxLength={300} rows={3} value={reason} onChange={e=>setReason(e.target.value)} readOnly={pending} className="w-full min-w-0 rounded-xl border border-slate-400 p-3 focus-visible:outline-2 focus-visible:outline-offset-2"/>
       <p className="text-sm text-slate-600">Short internal reason. Do not include student personal details.</p></div>
     <label className="flex min-h-12 items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm leading-6"><input type="checkbox" name="confirm" value="yes" required className="mt-1 size-5 shrink-0"/>Confirm retraction of this saved version.</label>
     {message&&<p ref={feedback} tabIndex={-1} role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-900">{message}</p>}
     <button type="submit" disabled={pending||state==="stale"} className="inline-flex min-h-12 max-w-full items-center rounded-xl bg-red-800 px-5 font-semibold text-white wrap-anywhere disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2">{pending?"Retracting…":"Retract this publication"}</button>
   </form>
 </section>;
}
