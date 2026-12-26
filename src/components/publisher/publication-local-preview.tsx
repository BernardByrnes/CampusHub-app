"use client";
import { useActionState, useEffect, useRef } from "react";
import Link from "next/link";
import type { Publication } from "@/domain/content/publication";

export type PreviewState = "idle" | "invalid" | "conflict" | "failed";

export function PublicationLocalPreview({ draft, recipientCount, action }: {
  draft: Publication;
  recipientCount: number;
  action: (previous: PreviewState, form: FormData) => Promise<PreviewState>;
}) {
  const [state, formAction, pending] = useActionState(action, "idle" as PreviewState);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const message = state === "conflict" ? "The saved draft or audience estimate has changed. Reopen the preview before publishing."
    : state === "invalid" ? "Confirm that you reviewed the saved content and audience."
    : state === "failed" ? "Publication could not be completed. Return to the current saved draft before trying again." : null;
  useEffect(() => { if (message) errorRef.current?.focus(); }, [message]);
  const blocked = state === "conflict" || state === "failed";
  return <section aria-labelledby="preview-heading" className="mt-6 min-w-0 rounded-2xl border border-slate-200 bg-white p-5 sm:p-8">
    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Fictional local publication exercise</p>
    <h1 id="preview-heading" className="mt-2 text-3xl font-semibold tracking-tight">Preview saved publication</h1>
    <p className="mt-3 text-sm text-slate-700">Draft · Version {draft.version} · {draft.type === "notice" ? "Notice" : "News"}</p>
    <h2 className="mt-6 wrap-anywhere text-2xl font-semibold">{draft.title}</h2>
    <p className="mt-2 text-sm text-slate-600 wrap-anywhere">{draft.authorOfficeLabel}</p>
    <p className="mt-4 whitespace-pre-wrap wrap-anywhere leading-7 text-slate-800">{draft.body}</p>
    <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <h2 className="font-semibold">Audience</h2>
      <p className="mt-2 text-sm text-slate-700">Entire selected university · Members · Standard publication</p>
      <p className="mt-2 text-sm text-slate-700">Estimated eligible recipients: {recipientCount}</p>
    </div>
    <form action={formAction} aria-busy={pending} className="mt-5 space-y-4">
      <label className="flex min-w-0 gap-3 leading-6">
        <input type="checkbox" value="yes" name="confirm" required disabled={blocked || pending}
          className="mt-1 size-5 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2" />
        <span>I have reviewed this saved version and its audience.</span>
      </label>
      {message && <p role="alert" ref={errorRef} tabIndex={-1} className="rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-950">{message}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={pending || blocked} className="min-h-12 rounded-xl bg-slate-950 px-5 font-semibold text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2">{pending ? "Publishing…" : "Publish this version"}</button>
        <Link prefetch={false} href={`/publisher/publications?draft=${encodeURIComponent(draft.id)}`} className="inline-flex min-h-12 items-center rounded-xl border border-slate-300 px-4 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2">Edit draft</Link>
      </div>
    </form>
  </section>;
}
