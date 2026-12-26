"use client";
import {useActionState,useEffect,useRef,useState} from "react";
export type ResultLifecycleEditorState="idle"|"invalid"|"conflict"|"unchanged"|"failed";
const fieldClass="min-h-12 w-full min-w-0 rounded-xl border border-slate-500 bg-white px-3 py-3 text-lg tabular-nums text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2";
type Score=Readonly<{homeTeamName:string;awayTeamName:string;homeScore:number;awayScore:number;version:number;revisionNumber:number|null}>;
export function ResultLocalLifecycleForm({mode,score,action}:{
  mode:"publish"|"correct";score:Score;action:(previous:ResultLifecycleEditorState,form:FormData)=>Promise<ResultLifecycleEditorState>;
}){
  const [state,submit,pending]=useActionState(action,"idle" as ResultLifecycleEditorState);
  const [home,setHome]=useState(String(score.homeScore)),[away,setAway]=useState(String(score.awayScore)),[reason,setReason]=useState("");
  const notice=useRef<HTMLParagraphElement>(null),correct=mode==="correct";
  const message=state==="invalid"?"Check both scores, the reason and confirmation. Your entries are retained.":
    state==="conflict"?"This fixture or result changed. Return to the list and reopen the saved version.":
    state==="unchanged"?"The score has not changed. Enter a correction before saving another revision.":
    state==="failed"?"The result was not changed. Try again.":null;
  useEffect(()=>{if(message)notice.current?.focus()},[message]);
  return <section aria-labelledby="result-lifecycle-title" className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Fictional local sports exercise</p>
    <h2 id="result-lifecycle-title" className="mt-2 text-xl font-semibold">{correct?"Correct published score":"Review saved final score"}</h2>
    <p className="mt-2 text-sm leading-6 text-slate-600">{correct?"Published":"Private draft"} · Version {score.version}{score.revisionNumber!==null?" · Revision "+score.revisionNumber:""}</p>
    <form action={submit} aria-busy={pending} className="mt-5 space-y-4">
      {correct?<fieldset className="grid min-w-0 gap-4 sm:grid-cols-2"><legend className="sr-only">Corrected final score</legend>
        <div className="grid min-w-0 gap-2"><label htmlFor="correct-home" className="text-sm font-semibold">Home score <span className="text-slate-600">{score.homeTeamName}</span></label>
          <input id="correct-home" name="homeScore" type="text" inputMode="numeric" autoComplete="off" pattern="[0-9]+" maxLength={10} required value={home} onChange={e=>setHome(e.target.value)} readOnly={pending} className={fieldClass}/></div>
        <div className="grid min-w-0 gap-2"><label htmlFor="correct-away" className="text-sm font-semibold">Away score <span className="text-slate-600">{score.awayTeamName}</span></label>
          <input id="correct-away" name="awayScore" type="text" inputMode="numeric" autoComplete="off" pattern="[0-9]+" maxLength={10} required value={away} onChange={e=>setAway(e.target.value)} readOnly={pending} className={fieldClass}/></div>
      </fieldset>:<div className="grid gap-3 sm:grid-cols-2" aria-label="Saved final score">
        <div className="min-w-0 rounded-xl bg-slate-50 p-4"><p className="wrap-anywhere text-sm text-slate-700">{score.homeTeamName}</p><p className="mt-1 text-3xl font-semibold tabular-nums">{score.homeScore}</p></div>
        <div className="min-w-0 rounded-xl bg-slate-50 p-4"><p className="wrap-anywhere text-sm text-slate-700">{score.awayTeamName}</p><p className="mt-1 text-3xl font-semibold tabular-nums">{score.awayScore}</p></div>
      </div>}
      {correct&&<div className="grid gap-2"><label htmlFor="correction-reason" className="text-sm font-semibold">Correction reason</label><textarea id="correction-reason" name="reason" rows={3} maxLength={500} required readOnly={pending} value={reason} onChange={e=>setReason(e.target.value)} className="w-full min-w-0 rounded-xl border border-slate-500 p-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2"/><p className="text-sm text-slate-600">Short factual reason for the score correction. No personal details.</p></div>}
      <p className="text-sm leading-6 text-slate-600">{correct?"The previous score remains in the result history.":"This saved score becomes visible on your university's local student results list."}</p>
      <label className="flex min-h-12 items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm leading-6"><input type="checkbox" name="confirm" value="yes" required className="mt-1 size-5"/>{correct?"Confirm correction of this saved score.":"Confirm publication of this saved score."}</label>
      {message&&<p role="alert" ref={notice} tabIndex={-1} className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{message}</p>}
      <button type="submit" disabled={pending||state==="conflict"} className="inline-flex min-h-12 items-center rounded-xl bg-slate-950 px-5 font-semibold text-white disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2">{pending?"Saving…":correct?"Save correction":"Publish this score"}</button>
    </form>
  </section>
}
