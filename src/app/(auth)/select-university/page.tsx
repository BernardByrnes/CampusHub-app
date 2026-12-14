"use client";

import { useActionState, useEffect, useRef, useState } from "react";

import { authContent } from "@/components/auth/auth-content";
import { StudentSignOutSubmit } from "@/components/auth/student-sign-out-submit";
import { selectUniversityAction, signOutAction } from "@/server/auth/actions";

export default function SelectUniversityPage() {
  const [error, action, pending] = useActionState(selectUniversityAction, null);
  const [tenantSlug, setTenantSlug] = useState("");
  const visibleError = pending ? null : error;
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

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-6 py-16">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-600">
        CampusHub
      </p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">
        {authContent.universitySelection.heading}
      </h1>
      <p
        className="mt-3 text-base leading-7 text-slate-700"
        id="university-selection-instruction"
      >
        {authContent.universitySelection.instruction}{" "}
        {authContent.universitySelection.slugFormatInstruction}
      </p>
      <form
        action={action}
        className="mt-8 grid gap-5"
        onSubmitCapture={(event) => {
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
              visibleError
                ? "university-selection-error university-selection-instruction"
                : "university-selection-instruction"
            }
            aria-invalid={
              visibleError === authContent.universitySelection.errorMessage ||
              undefined
            }
            className="min-h-12 rounded-lg border border-slate-500 bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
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
        {visibleError ? (
          <p
            className="text-sm text-red-800"
            id="university-selection-error"
            role="alert"
          >
            {visibleError}
          </p>
        ) : null}
        <button
          className="inline-flex min-h-12 items-center justify-center rounded-full bg-slate-950 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60"
          disabled={pending}
          type="submit"
        >
          {pending ? authContent.universitySelection.pendingLabel : authContent.universitySelection.submitLabel}
        </button>
        <p className="sr-only" role="status">
          {pending ? authContent.universitySelection.pendingLabel : null}
        </p>
      </form>
      <form action={signOutAction} className="mt-4">
        <StudentSignOutSubmit
          idleLabel={authContent.universitySelection.signOutLabel}
        />
      </form>
    </main>
  );
}
