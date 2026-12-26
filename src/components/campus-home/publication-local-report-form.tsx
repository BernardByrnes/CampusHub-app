"use client";

import {useActionState, useEffect, useRef, useState} from "react";
export type ReportFormState = "idle" | "received" | "stale" | "invalid" | "failed";
export function PublicationLocalReportForm({ received, action }: {
  received: boolean;
  action: (previous: ReportFormState, form: FormData) => Promise<ReportFormState>;
}) {
  const [state, formAction, pending] = useActionState(action, "idle" as ReportFormState);
  const [reason,setReason] = useState("");
  const [note,setNote] = useState("");
  const notice = useRef<HTMLParagraphElement>(null);
  const complete = received || state === "received";
  const message = complete ? "Your local report was received. It is pending review."
    : state === "stale" ? "This publication has changed. Reopen it to report the current version."
    : state === "invalid" ? "Choose a reason and check the note length."
    : state === "failed" ? "Your report could not be confirmed. You can try again." : null;
  useEffect(()=>{if(state!=="idle"&&message)notice.current?.focus()},[state,message]);
  return <section aria-labelledby="publication-report-heading" className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-6">
    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Fictional local report exercise</p>
    <h2 id="publication-report-heading" className="mt-2 text-xl font-semibold">Report publication</h2>
    <p className="mt-2 text-sm leading-6 text-slate-700">Tell us what is wrong with this saved version. Please do not include personal details in your note.</p>
    {message && <p ref={notice} tabIndex={-1} role={complete?"status":"alert"} className="my-4 rounded-lg border border-slate-300 bg-white p-3 text-sm leading-6 text-slate-800">{message}</p>}
    {!complete && state !== "stale" && <form action={formAction} aria-busy={pending} className="mt-4 space-y-4">
      <label className="grid min-w-0 gap-2 text-sm font-semibold">Reason
        <select name="reason" required value={reason} onChange={event=>setReason(event.target.value)} disabled={pending} className="min-h-12 w-full min-w-0 rounded-lg border border-slate-400 bg-white p-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2">
          <option value="">Choose a reason</option>
          <option value="incorrect_information">Incorrect information</option>
          <option value="inappropriate_content">Inappropriate content</option>
          <option value="other">Other</option>
        </select>
      </label>
      <label className="grid min-w-0 gap-2 text-sm font-semibold">Note (optional)
        <textarea name="note" rows={3} maxLength={300} value={note} onChange={event=>setNote(event.target.value)} readOnly={pending} className="min-w-0 rounded-lg border border-slate-400 bg-white p-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2"/>
      </label>
      <p className="text-sm text-slate-600">Up to 300 characters.</p>
      <button type="submit" disabled={pending} className="inline-flex min-h-12 items-center rounded-xl bg-slate-950 px-5 font-semibold text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2">{pending?"Submitting…":"Submit report"}</button>
    </form>}
  </section>;
}
