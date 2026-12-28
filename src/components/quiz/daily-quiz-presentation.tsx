"use client";
import { Celebration } from "@/components/ui/celebration";

import { useEffect, useId, useRef } from "react";

// Presentation-only, intentionally not mounted to a route. All choices and
// aggregate outcomes come from an external trusted controller; no grading,
// key material, network, storage, authentication or XP side effects here.
type QuestionNumber = 1 | 2 | 3 | 4 | 5;
type QuizQuestionView = Readonly<{
  id: string;
  text: string;
  options: readonly Readonly<{ id: string; text: string }>[];
}>;
type QuizResultView = Readonly<{
  correct: number;
  questions: 5;
  potentialXp: number;
  creditedXp: number;
  previouslyCreditedXp: number;
  xpDisposition: "AWARD" | "CAPPED" | "PREVIOUSLY_CONSUMED";
}>;

export type DailyQuizPresentationState =
  | Readonly<{ kind: "ready" }>
  | Readonly<{ kind: "question"; number: QuestionNumber; question: QuizQuestionView; selectedOptionId: string | null; pending: boolean; reviewEdit?: boolean }>
  | Readonly<{ kind: "review"; answers: readonly Readonly<{ number: QuestionNumber; question: string; selectedAnswer: string }>[] }>
  | Readonly<{ kind: "result"; result: QuizResultView; recorded?: boolean }>
  | Readonly<{ kind: "unavailable" }>;

const primary = "inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-emerald-800 px-5 py-3 text-base font-semibold text-white hover:bg-emerald-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-900 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600 sm:w-auto";
const secondary = "inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-5 py-3 text-base font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950 disabled:cursor-not-allowed disabled:text-slate-500 sm:w-auto";
const heading = "rounded-sm text-2xl font-bold leading-tight tracking-tight text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950 sm:text-3xl";

export function DailyQuizPresentation({
  state, onStart, onSelect, onBack, onContinue, onDone, onReview, onEditReview,
}: Readonly<{
  state: DailyQuizPresentationState;
  onStart: () => void;
  onSelect: (optionId: string) => void;
  onBack: () => void;
  onContinue: () => void;
  onDone: () => void;
  onReview?: () => void;
  onEditReview?: (number: QuestionNumber) => void;
}>) {
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const group = useId();
  const questionNumber = state.kind === "question" ? state.number : null;
  useEffect(() => {
    if (state.kind === "question" || state.kind === "review" || state.kind === "result" || state.kind === "unavailable") {
      stepHeading.current?.focus({ preventScroll: false });
    }
  }, [state.kind, questionNumber]);

  return (
    <section data-quiz={state.kind} aria-labelledby={group+"-title"} className="mx-auto w-full min-w-0 max-w-2xl rounded-2xl border border-slate-200 bg-white p-4 text-slate-950 shadow-sm wrap-anywhere sm:p-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">CampusHub · Play</p>
          <h1 id={group+"-title"} className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">Daily Quiz</h1>
        </div>
        {state.kind==="ready" ? <div className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-900">5 questions</div> : null}
      </header>

      {state.kind === "ready" ? (
        <>
          <div className="rounded-xl bg-emerald-50 p-5 text-emerald-950 sm:p-6">
            <svg aria-hidden="true" className="mb-4 h-10 w-10 text-emerald-800" viewBox="0 0 40 40" fill="none">
              <path d="M20 3 24.5 15.5 37 20 24.5 24.5 20 37 15.5 24.5 3 20 15.5 15.5 20 3Z" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round"/>
              <path d="M30.5 5v8M26.5 9h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
            </svg>
            <h2 className={heading}>A little challenge for today</h2>
            <p className="mt-3 leading-7">Take your time. Five questions, no speed scoring.</p>
            <p className="mt-3 font-semibold">Earn up to 10 XP</p>
            <p className="mt-1 text-sm leading-6">5 XP for completing the quiz, plus 1 XP for each correct answer. The 50 XP daily cap applies.</p>
          </div>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-between">
            <button type="button" className={primary} onClick={onStart}>Start quiz</button>
            <button type="button" className={secondary} onClick={onDone}>Back to campus</button>
          </div>
        </>
      ) : state.kind === "question" ? (
        <>
          <div id={group+"-progress"} className="mb-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
              <p className="font-semibold text-emerald-900">Question {state.number} of 5</p>
              <p className="text-slate-600">Take your time</p>
            </div>
            <div aria-hidden="true" className="grid grid-cols-5 gap-1.5">
              {[1,2,3,4,5].map(step=><span key={step} className={`h-2.5 rounded-full ${step <= state.number ? "bg-emerald-700" : "bg-slate-200"}`}/>)}
            </div>
          </div>
          <h2 id={group+"-question"} ref={stepHeading} tabIndex={-1} aria-describedby={group+"-progress"} className={heading}>{state.question.text}</h2>
          <fieldset aria-labelledby={group+"-question"} disabled={state.pending} className="mt-5 min-w-0">
            <legend className="mb-3 text-sm font-medium text-slate-700">Choose one answer</legend>
            <div className="space-y-3">
              {state.question.options.map((option,index)=>{
                const selected=state.selectedOptionId===option.id;
                return (
                  <label key={option.id} htmlFor={group+"-option-"+index} className={`flex min-h-14 min-w-0 cursor-pointer items-start gap-3 rounded-xl border p-4 leading-6 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-slate-950 ${selected ? "border-slate-700 bg-slate-100 text-slate-950" : "border-slate-300 bg-white text-slate-900 hover:border-slate-500"}`}>
                    <input type="radio" id={group+"-option-"+index} name={group+"-answers"} value={option.id} checked={selected} onChange={()=>onSelect(option.id)} className="mt-0.5 size-5 shrink-0 accent-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"/>
                    <span className="min-w-0 break-words">{option.text}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-between">
            {state.reviewEdit || state.number > 1 ? <button type="button" className={secondary} disabled={state.pending} onClick={onBack}>{state.reviewEdit ? "Back to review" : "Previous question"}</button> : <span aria-hidden="true"/>}
              {state.number===5 && !state.reviewEdit && onReview && <button type="button" className={secondary} disabled={state.pending || !state.question.options.some(o=>o.id===state.selectedOptionId)} onClick={onReview}>Review answers</button>}
            <button type="button" className={primary} disabled={state.pending || !state.question.options.some(o=>o.id===state.selectedOptionId)} onClick={onContinue}>
              {state.pending ? "Submitting…" : state.reviewEdit ? "Return to review" : state.number===5 ? "Finish quiz" : "Next question"}
            </button>
          </div>
          {state.pending ? <p role="status" className="mt-3 text-sm text-slate-700">Saving your result. Please wait.</p> : null}
        </>
      ) : state.kind === "review" ? (
        <>
          <h2 ref={stepHeading} tabIndex={-1} className={heading}>Review your answers</h2>
          <p className="mt-2 leading-7 text-slate-700">These are your selected answers, not your score. You can make changes before submitting.</p>
          <ol className="mt-5 space-y-3">
            {state.answers.map(answer=><li key={answer.number} className="min-w-0 rounded-xl border border-slate-200 p-4">
              <p className="text-sm font-semibold text-emerald-900">Question {answer.number}</p>
              <p className="mt-1 wrap-anywhere font-semibold">{answer.question}</p>
              <p className="mt-2 wrap-anywhere text-slate-700">Your answer: {answer.selectedAnswer}</p>
              {onEditReview&&<button type="button" className={secondary+" mt-3 max-w-full wrap-anywhere"} onClick={()=>onEditReview(answer.number)}>Edit question {answer.number}</button>}
            </li>)}
          </ol>
          <div className="mt-6 flex justify-end"><button type="button" className={primary} onClick={onContinue}>Finish quiz</button></div>
        </>
      ) : state.kind === "result" ? (
        <>
          <div className="rounded-xl bg-emerald-50 p-5 text-emerald-950 sm:p-6">
            <svg aria-hidden="true" className="mb-4 h-12 w-12 text-emerald-800" viewBox="0 0 48 48" fill="none">
              <circle cx="24" cy="24" r="20" stroke="currentColor" strokeWidth="2.5"/>
              <path d="m14 24 7 7 13-14" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
            {!state.recorded && state.result.xpDisposition !== "PREVIOUSLY_CONSUMED" && <Celebration />}
            <h2 ref={stepHeading} tabIndex={-1} className={heading}>Quiz complete!</h2>
            <p className="mt-2 leading-7">Nice work showing up today.</p>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-emerald-200 bg-white p-4">
                <p className="text-sm font-semibold text-slate-700">Your score</p>
                <p className="mt-1 text-3xl font-bold text-slate-950">{state.result.correct}/{state.result.questions}</p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-white p-4">
                <p className="text-sm font-semibold text-slate-700">XP from this quiz</p>
                <p className="mt-1 text-3xl font-bold text-emerald-900">{state.result.xpDisposition==="PREVIOUSLY_CONSUMED" ? "0 new XP" : state.result.creditedXp>0 ? `+${state.result.creditedXp} XP` : "0 XP"}</p>
                {state.recorded&&state.result.xpDisposition==="AWARD"&&state.result.creditedXp>0&&<p className="mt-2 text-sm leading-6 text-slate-700">This is the original award, not new XP.</p>}
              </div>
            </div>
            {state.result.xpDisposition==="CAPPED" ? <p className="mt-4 text-sm leading-6">Your quiz was worth {state.result.potentialXp} XP. This award would exceed the daily XP cap, so no XP was added. Your score is still recorded.</p> :
              state.result.xpDisposition==="PREVIOUSLY_CONSUMED" ? <p className="mt-4 text-sm leading-6">{state.result.previouslyCreditedXp>0 ? `${state.result.previouslyCreditedXp} XP already recorded for this quiz.` : "The earlier XP result for this quiz is already recorded."} No additional XP was added.</p> : null}
          </div>
          <div className="mt-6 flex justify-end"><button type="button" className={primary} onClick={onDone}>Back to campus</button></div>
        </>
      ) : (
        <>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
            <h2 ref={stepHeading} tabIndex={-1} className={heading}>Quiz unavailable</h2>
            <p className="mt-3 leading-7 text-slate-700">There is no quiz available for you right now. Check back another day.</p>
          </div>
          <div className="mt-6 flex justify-end"><button type="button" className={primary} onClick={onDone}>Back to campus</button></div>
        </>
      )}
    </section>
  );
}
