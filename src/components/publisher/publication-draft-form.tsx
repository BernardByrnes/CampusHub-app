"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import type { Publication, PublicationType } from "@/domain/content/publication";
import { isOrdinaryEditableDraft, type ReusedDraftContent } from "./publication-draft-fields";

export type DraftEditorState = "idle" | "conflict" | "failed" | "invalid";

type PublicationDraftFormProps = Readonly<{
  /** Supplied by an authorized server parent; never accepted as a form field. */
  authorOfficeLabel: string;
  draft?: Publication;
  reusedContent?: ReusedDraftContent;
  action: (previous: DraftEditorState, form: FormData) => Promise<DraftEditorState>;
  initialState?: DraftEditorState;
}>;

const fieldClass = "min-w-0 w-full max-w-full rounded-xl border border-slate-300 bg-white px-2 py-3 sm:px-3 text-base text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950";

/** Presentation only. The calling server action must authorize every mutation. */
export function PublicationDraftForm({ authorOfficeLabel, draft, reusedContent, action, initialState = "idle" }: PublicationDraftFormProps) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const fieldId = useId();
  // Controlled fields survive the form reset after a returned action result.
  // Keep the original version even if the server re-renders newer props.
  const [type, setType] = useState<PublicationType>(draft?.type ?? reusedContent?.type ?? "notice");
  const [title, setTitle] = useState(draft?.title ?? reusedContent?.title ?? "");
  const [body, setBody] = useState(draft?.body ?? reusedContent?.body ?? "");
  const [expectedVersion] = useState(draft?.version);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const conflict = state === "conflict";
  const errorMessage = conflict
    ? "This draft has changed. Your unsaved text is still here. Copy it before reopening the current saved version; it has not been applied."
    : state === "invalid" ? "Check the publication type, title and body. Your text has been retained."
    : state === "failed" ? "Your changes were not saved. Your text has been retained; try again." : undefined;
  useEffect(() => {
    if (errorMessage) errorRef.current?.focus();
  }, [errorMessage]);
  if (draft && !isOrdinaryEditableDraft(draft)) {
    return <p role="status" className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
      This publication is not available in the ordinary draft editor.
    </p>;
  }

  return (
    <section aria-labelledby="publication-draft-heading" className="mx-auto w-full min-w-0 max-w-4xl wrap-anywhere py-8 text-slate-950 sm:px-6">
      <header className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-slate-600">CampusHub · Publisher</p>
        <h1 id="publication-draft-heading" className="mt-2 text-3xl font-semibold tracking-tight">
          {draft ? "Edit publication" : "New publication"}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
          Write a campus notice or news story. Saving a draft does not publish it to students.
        </p>
        {!draft && reusedContent && <p className="mt-3 rounded-lg bg-slate-100 p-3 text-sm leading-6 text-slate-700">
          Reused saved text. Saving here creates a separate unpublished draft; the original is unchanged.
        </p>}
      </header>
      <form action={formAction} aria-busy={pending} aria-describedby={errorMessage ? "publication-draft-error" : undefined}
        className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5 rounded-2xl border border-slate-200 bg-white p-3 sm:p-7">
          {expectedVersion !== undefined && <input type="hidden" name="expectedVersion" value={expectedVersion} />}
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 text-sm font-semibold">
            <label htmlFor={fieldId + "-type"}>Publication type</label>
            <select id={fieldId + "-type"} name="type" value={type} onChange={event => setType(event.target.value as PublicationType)} disabled={pending} required className={fieldClass}>
              <option value="notice">Notice</option>
              <option value="news">News</option>
            </select>
          </div>
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 text-sm font-semibold">
            <label htmlFor={fieldId + "-title"}>Title</label>
            <input id={fieldId + "-title"} name="title" value={title} onChange={event => setTitle(event.target.value)} readOnly={pending} required className={fieldClass} />
          </div>
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 text-sm font-semibold">
            <label htmlFor={fieldId + "-body"}>Body</label>
            <textarea id={fieldId + "-body"} name="body" rows={10} value={body} onChange={event => setBody(event.target.value)} readOnly={pending} required
              className={fieldClass + " min-h-48 resize-y leading-7"} />
          </div>
          {errorMessage && <p ref={errorRef} id="publication-draft-error" role="alert" tabIndex={-1} className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{errorMessage}</p>}
          <div className="flex justify-end border-t border-slate-200 pt-4">
            <button type="submit" disabled={pending || conflict} className="disabled:cursor-not-allowed disabled:opacity-50 min-h-12 min-w-0 w-full rounded-xl bg-slate-950 px-3 py-3 sm:px-5 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950 sm:w-auto">
              {pending ? "Saving draft…" : "Save draft"}
            </button>
          </div>
        </div>
        <aside aria-label="Draft settings" className="h-fit min-w-0 rounded-2xl border border-slate-200 bg-white p-3 sm:p-5">
          <h2 className="text-base font-semibold">Draft settings</h2>
          <dl className="mt-4 grid gap-4 text-sm">
            <div><dt className="text-slate-600">Status</dt><dd className="mt-1 font-medium">Draft</dd></div>
            <div><dt className="text-slate-600">Author office</dt><dd className="mt-1 break-words font-medium">{draft?.authorOfficeLabel ?? authorOfficeLabel}</dd></div>
            <div><dt className="text-slate-600">Visibility</dt><dd className="mt-1 font-medium">Members</dd></div>
            <div><dt className="text-slate-600">Audience</dt><dd className="mt-1 font-medium">Entire university</dd></div>
            <div><dt className="text-slate-600">Priority</dt><dd className="mt-1 font-medium">Standard</dd></div>
            {expectedVersion !== undefined && <div><dt className="text-slate-600">Editing version</dt><dd className="mt-1 font-medium">{expectedVersion}</dd></div>}
          </dl>
          <p className="mt-5 border-t border-slate-200 pt-4 text-xs leading-5 text-slate-600">
            Audience targeting and publishing are separate from this draft step.
          </p>
        </aside>
      </form>
    </section>
  );
}
