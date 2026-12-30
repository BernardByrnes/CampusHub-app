"use client";
import { Mark } from "@/components/ui/campus-print-v2/static";
import { Brand } from "@/components/ui/brand";
import { CampusIdentity } from "@/components/ui/campus-print-v2/campus-identity";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";

import { authContent } from "@/components/auth/auth-content";
import { StudentSignOutSubmit } from "@/components/auth/student-sign-out-submit";
import { selectUniversityAction, signOutAction } from "@/server/auth/actions";

type UniversityChoice = Readonly<{ slug: string; displayName: string }>;

export function SelectUniversityForm({
  choices = [],
  incomplete = false,
  unavailable = false,
  extra = null,
}: Readonly<{ choices?: readonly UniversityChoice[]; incomplete?: boolean; unavailable?: boolean; extra?: ReactNode }> = {}) {
  const [result, action, pending] = useActionState(selectUniversityAction, null);
  const error=typeof result==="string"?result:null;
  const localSelectionConfirmed=typeof result==="object"&&result!==null&&result.localHostedSelectionConfirmed===true;
  useEffect(()=>{
    if(localSelectionConfirmed&&!pending){
      // This proof deliberately revalidates a normal HTTPS document rather than
      // the framework's internal streamed redirect, which lost host context.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/");
    }
  },[localSelectionConfirmed,pending]);
  const [tenantSlug, setTenantSlug] = useState("");
  const [submissionKind, setSubmissionKind] = useState<"choice" | "manual">("manual");
  const visibleError = pending ? null : error;
  const choiceError = submissionKind === "choice" && choices.length > 0 ? visibleError : null;
  const manualError = choiceError ? null : visibleError;
  const focusedSubmitterRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (pending) return;

    const submitter = focusedSubmitterRef.current;
    focusedSubmitterRef.current = null;
    if (
      error !== null &&
      submitter?.isConnected &&
      submitter.ownerDocument.activeElement === submitter.ownerDocument.body
    ) {
      submitter.focus();
    }
  }, [error, pending]);

  const completeChoices=choices.length>0&&!incomplete&&!unavailable;
  const manualInstruction=(
    <p
        className="mt-3 text-base leading-7 text-slate-700"
        id="university-selection-instruction"
      >
        {!completeChoices&&<>{choices.length ? authContent.universitySelection.manualAlternative : authContent.universitySelection.instruction}{" "}</>}
        {authContent.universitySelection.slugFormatInstruction}
      </p>
  );
  const manualForm=(
    <form
        action={action}
        className="mt-8 grid gap-5"
        onSubmitCapture={(event) => {
          setSubmissionKind("manual");
          const submitter = (event.nativeEvent as SubmitEvent).submitter;
          focusedSubmitterRef.current =
            submitter && submitter.ownerDocument.activeElement === submitter
              ? submitter
              : null;
        }}
      >
        <label className="grid gap-2 text-sm font-medium text-slate-800">
          {authContent.universitySelection.universitySlugLabel}
          <input
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            aria-describedby={
              manualError
                ? "university-selection-error university-selection-instruction"
                : "university-selection-instruction"
            }
            aria-invalid={
              manualError === authContent.universitySelection.errorMessage ||
              undefined
            }
            className="cp-input min-h-12 min-w-0 rounded-lg border border-slate-500 bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
            name="tenantSlug"
            pattern={String.raw`\s*(?=[^\s]{1,80}\s*$)[a-z0-9]+(?:-[a-z0-9]+)*\s*`}
            readOnly={pending}
            onChange={(event) => setTenantSlug(event.currentTarget.value)}
            required
            spellCheck={false}
            title={authContent.universitySelection.slugFormatInstruction}
            type="text"
            value={tenantSlug}
          />
        </label>
        {manualError ? (
          <p
            className="cp-auth-feedback cp-caption"
            id="university-selection-error"
            role="alert"
          >
            {manualError}
          </p>
        ) : null}
        <button
          className="inline-flex min-h-12 items-center justify-center rounded-full bg-slate-950 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950 disabled:cursor-wait disabled:opacity-60"
          disabled={pending}
          type="submit"
        >
          {pending ? authContent.universitySelection.pendingLabel : authContent.universitySelection.submitLabel}
        </button>
        <p className="sr-only" role="status">
          {pending ? authContent.universitySelection.pendingLabel : null}
        </p>
      </form>
  );

  return (
    <main className="cp-auth-fidelity mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-6 py-16">
      <p className="brand-line"><Brand /></p>
      <h1 className="cp-h1 mt-3 text-slate-950">
        {authContent.universitySelection.heading}
      </h1>
      {localSelectionConfirmed&&<div className="cp-auth-feedback mt-4" data-tone="success"><Mark name="success"/><div><p role="status">University selected.</p><form action="/" method="get"><button type="submit" className="min-h-11 font-semibold underline">Continue to Campus Home</button></form></div></div>}
      {choices.length ? (
        <section className="mt-6" aria-labelledby="own-universities-heading">
          <h2 className="cp-h2 text-slate-950" id="own-universities-heading">
            {authContent.universitySelection.choicesHeading}
          </h2>
          {completeChoices&&<p className="mt-2 text-sm leading-6 text-slate-700">{authContent.universitySelection.knownChoiceInstruction}</p>}
          <ul className="mt-3 grid gap-3">
            {choices.map(({ slug, displayName }) => (
              <li key={slug}>
                <form
                  action={action}
                  onSubmitCapture={(event) => {
                    setSubmissionKind("choice");
                    const submitter = (event.nativeEvent as SubmitEvent).submitter;
                    focusedSubmitterRef.current =
                      submitter && submitter.ownerDocument.activeElement === submitter
                        ? submitter
                        : null;
                  }}
                >
                  <input name="tenantSlug" type="hidden" value={slug} />
                  <button
                    aria-describedby={choiceError ? "university-selection-error" : undefined}
                    className={`min-h-12 w-full whitespace-normal break-words rounded-lg border px-4 py-3 text-left font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950 disabled:cursor-wait disabled:opacity-60 ${completeChoices&&choices.length===1?"border-indigo-700 bg-indigo-700 text-white hover:bg-indigo-800":"border-slate-500 bg-white text-slate-950 hover:bg-slate-100"}`}
                    disabled={pending}
                    type="submit"
                  >
                    <CampusIdentity label={displayName}/>
                    {choices.some((choice) => choice.slug !== slug && choice.displayName === displayName) ? (
                      <span className="mt-1 block break-all text-sm font-normal text-slate-700">{slug}</span>
                    ) : null}
                  </button>
                </form>
              </li>
            ))}
          </ul>
          {pending&&submissionKind==="choice"&&<p role="status" className="mt-3 text-sm text-slate-700">{authContent.universitySelection.pendingLabel}</p>}
          {choiceError ? (
            <p className="cp-auth-feedback cp-caption mt-3" id="university-selection-error" role="alert">
              {choiceError === authContent.universitySelection.errorMessage
                ? authContent.universitySelection.choiceErrorMessage
                : choiceError}
            </p>
          ) : null}
        </section>
      ) : null}
      {incomplete || unavailable ? (
        <p className="cp-auth-feedback cp-caption mt-4" data-tone="warning" role="status">
          {authContent.universitySelection.choicesFallback}
        </p>
      ) : null}
      {completeChoices ? (
        <details className="mt-5 rounded-lg border border-slate-200 bg-white p-3" open={manualError ? true : undefined}>
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-slate-700 underline focus-visible:outline-2 focus-visible:outline-offset-4">
            {authContent.universitySelection.manualAlternative}
          </summary>
          {manualInstruction}
          {manualForm}
        </details>
      ) : manualInstruction}
      {!completeChoices && manualForm}
      {extra ? <div className="mt-4">{extra}</div> : null}
      <form action={signOutAction} className="mt-4">
        <StudentSignOutSubmit
          idleLabel={authContent.universitySelection.signOutLabel}
        />
      </form>
    </main>
  );
}
