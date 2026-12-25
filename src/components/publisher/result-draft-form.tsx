"use client";

import { useActionState, useEffect, useRef, useState } from "react";

export type ResultDraftEditorState = "idle" | "invalid" | "conflict" | "failed";
const fieldClass = "min-h-12 w-full min-w-0 rounded-xl border border-slate-500 bg-white px-3 py-3 text-lg tabular-nums text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950";

export function ResultDraftForm({ homeTeamName, awayTeamName, draft, action }: {
  homeTeamName: string; awayTeamName: string;
  draft?: { version: number; homeScore: number; awayScore: number };
  action: (previous: ResultDraftEditorState, form: FormData) => Promise<ResultDraftEditorState>;
}) {
  const [state, formAction, pending] = useActionState(action, "idle");
  const [version] = useState(draft?.version);
  const [home, setHome] = useState(draft ? String(draft.homeScore) : "");
  const [away, setAway] = useState(draft ? String(draft.awayScore) : "");
  const alert = useRef<HTMLParagraphElement>(null);
  const conflict = state === "conflict";
  const error = state === "invalid" ? "Enter a whole number from zero for each score. Your entries have been retained."
    : conflict ? "This fixture or draft has changed. Your unsaved scores are retained; return to the list and reopen the saved draft before trying again."
    : state === "failed" ? "Your draft was not saved. Your entries have been retained; try again." : undefined;
  useEffect(() => { if (error) alert.current?.focus(); }, [error]);
  const describedBy = error ? "score-draft-hint score-draft-error" : "score-draft-hint";
  return (
    <section aria-labelledby="result-editor-heading" className="mt-5">
      <h2 id="result-editor-heading" className="text-xl font-semibold">{draft ? "Edit private score draft" : "Record final score"}</h2>
      <p id="score-draft-hint" className="mt-2 text-sm leading-6 text-slate-600">Enter both final scores as whole numbers (zero is valid). Saving a draft does not publish it to students.</p>
      <form action={formAction} aria-busy={pending} aria-describedby={describedBy} className="mt-5 grid gap-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
        {version !== undefined && <><input type="hidden" name="expectedVersion" value={version}/><p className="text-sm text-slate-600">Editing version {version}</p></>}
        <fieldset className="grid min-w-0 gap-4 sm:grid-cols-2">
          <legend className="sr-only">Final score</legend>
          <label className="grid min-w-0 gap-2 text-sm font-semibold">Home score <span className="break-words text-sm font-normal text-slate-600">{homeTeamName}</span>
            <input name="homeScore" type="text" inputMode="numeric" autoComplete="off" maxLength={10} pattern="[0-9]+" required
              readOnly={pending} aria-describedby="score-draft-hint" className={fieldClass} value={home} onChange={event => setHome(event.target.value)}/>
          </label>
          <label className="grid min-w-0 gap-2 text-sm font-semibold">Away score <span className="break-words text-sm font-normal text-slate-600">{awayTeamName}</span>
            <input name="awayScore" type="text" inputMode="numeric" autoComplete="off" maxLength={10} pattern="[0-9]+" required
              readOnly={pending} aria-describedby="score-draft-hint" className={fieldClass} value={away} onChange={event => setAway(event.target.value)}/>
          </label>
        </fieldset>
        {error && <p ref={alert} tabIndex={-1} id="score-draft-error" role="alert" className="rounded-lg bg-red-50 p-3 text-sm leading-6 text-red-900">{error}</p>}
        <div className="flex justify-end border-t border-slate-200 pt-4">
          <button type="submit" disabled={pending || conflict} className="min-h-12 w-full rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 sm:w-auto">{pending ? "Saving draft..." : "Save draft"}</button>
        </div>
      </form>
    </section>
  );
}
