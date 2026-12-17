"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { OPPORTUNITY_TYPES, type OpportunityType } from "@/domain/opportunities/opportunity-vocabulary";
import type { OpportunityDraftInput } from "@/domain/opportunities/opportunities";

export type OpportunityEditorState = "idle" | "invalid" | "conflict" | "failed";
type Draft = Pick<OpportunityDraftInput, "type" | "title" | "description" | "providerName" | "eligibility" | "deadline" | "applicationMethod" | "applicationUrl">;
const fieldClass = "w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-3 text-base text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950";
const labels: Record<OpportunityType, string> = {
  internship: "Internship", scholarship: "Scholarship", fellowship: "Fellowship",
  graduate_role: "Graduate role", competition: "Competition", hackathon: "Hackathon",
  volunteering: "Volunteering", campus_role: "Campus role",
};

export function OpportunityDraftForm({ draft, version, action }: {
  draft?: Draft; version?: number;
  action: (previous: OpportunityEditorState, form: FormData) => Promise<OpportunityEditorState>;
}) {
  const [state, formAction, pending] = useActionState(action, "idle");
  const [expectedVersion] = useState(version);
  const [fields, setFields] = useState({
    type: draft?.type ?? "internship", title: draft?.title ?? "",
    providerName: draft?.providerName ?? "", description: draft?.description ?? "",
    eligibility: draft?.eligibility ?? "", applicationMethod: draft?.applicationMethod ?? "",
    applicationUrl: draft?.applicationUrl ?? "", deadline: draft?.deadline.toISOString().slice(0, -1) ?? "",
  });
  const errorRef = useRef<HTMLParagraphElement>(null);
  const conflict = state === "conflict";
  const error = state === "invalid" ? "Check all fields, including the UTC deadline and HTTPS application URL. Your entries have been retained."
    : conflict ? "This draft could not be updated. Your unsaved entries are still here; copy them before reopening the saved draft."
    : state === "failed" ? "Your draft was not saved. Your entries have been retained; try again." : undefined;
  useEffect(() => { if (error) errorRef.current?.focus(); }, [error]);
  function setField(name: keyof typeof fields, value: string) {
    setFields(previous => ({ ...previous, [name]: value }));
  }
  return <section aria-labelledby="opportunity-editor-heading" className="mt-4 text-slate-950">
    <h1 id="opportunity-editor-heading" className="text-3xl font-semibold tracking-tight">{draft ? "Edit opportunity" : "New opportunity"}</h1>
    <p className="mt-2 text-sm leading-6 text-slate-600">Saving a draft does not publish it to students.</p>
    <form action={formAction} aria-busy={pending} aria-describedby={error ? "opportunity-editor-error" : undefined} className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_15rem]">
      <div className="grid min-w-0 gap-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        {expectedVersion !== undefined && <input type="hidden" name="expectedVersion" value={expectedVersion} />}
        <label className="grid gap-2 text-sm font-semibold">Opportunity type
          <select name="type" className={fieldClass} required disabled={pending} value={fields.type} onChange={event => setField("type", event.target.value)}>
            {OPPORTUNITY_TYPES.map(type => <option key={type} value={type}>{labels[type]}</option>)}
          </select>
        </label>
        {([["title", "Title"], ["providerName", "Provider name"]] as const).map(([name, label]) =>
          <label key={name} className="grid gap-2 text-sm font-semibold">{label}
            <input name={name} required readOnly={pending} className={fieldClass} value={fields[name]} onChange={event => setField(name, event.target.value)} />
          </label>)}
        {([["description", "Description", 5], ["eligibility", "Eligibility", 3], ["applicationMethod", "Application method", 3]] as const).map(([name, label, rows]) =>
          <label key={name} className="grid gap-2 text-sm font-semibold">{label}
            <textarea name={name} required readOnly={pending} rows={rows} className={fieldClass + " resize-y leading-6"} value={fields[name]} onChange={event => setField(name, event.target.value)} />
          </label>)}
        <label className="grid gap-2 text-sm font-semibold">Application URL (HTTPS)
          <input name="applicationUrl" type="url" required readOnly={pending} className={fieldClass} value={fields.applicationUrl} onChange={event => setField("applicationUrl", event.target.value)} />
        </label>
        <label className="grid gap-2 text-sm font-semibold">Application deadline (UTC)
          <input name="deadline" type="datetime-local" step="0.001" required readOnly={pending} aria-describedby="opportunity-deadline-hint" className={fieldClass} value={fields.deadline} onChange={event => setField("deadline", event.target.value)} />
          <span id="opportunity-deadline-hint" className="text-xs font-normal text-slate-600">Enter Coordinated Universal Time (UTC), not local time.</span>
        </label>
        {error && <p ref={errorRef} id="opportunity-editor-error" role="alert" tabIndex={-1} className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{error}</p>}
        <div className="flex justify-end border-t border-slate-200 pt-4">
          <button type="submit" disabled={pending || conflict} className="min-h-12 w-full rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 sm:w-auto">{pending ? "Saving draft…" : "Save draft"}</button>
        </div>
      </div>
      <aside aria-label="Draft settings" className="h-fit rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold">Draft settings</h2>
        <dl className="mt-4 grid gap-3 text-sm">
          <div><dt className="text-slate-600">Status</dt><dd className="font-medium">Draft</dd></div>
          <div><dt className="text-slate-600">Visibility</dt><dd className="font-medium">Members</dd></div>
          <div><dt className="text-slate-600">Audience</dt><dd className="font-medium">Entire university</dd></div>
          {expectedVersion !== undefined && <div><dt className="text-slate-600">Editing version</dt><dd className="font-medium">{expectedVersion}</dd></div>}
        </dl>
        <p className="mt-4 border-t border-slate-200 pt-4 text-sm text-slate-600">Vetting and publishing are not available in this engineering view.</p>
      </aside>
    </form>
  </section>;
}
