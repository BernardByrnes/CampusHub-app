"use client";

import { useFormStatus } from "react-dom";

import { authContent } from "./auth-content";

export function StudentSignOutSubmit({
  idleLabel,
}: Readonly<{ idleLabel: string }>) {
  const { pending } = useFormStatus();

  return (
    <>
      <button
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-slate-500 bg-white px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
        title={idleLabel}
        disabled={pending}
        type="submit"
      >
        {pending ? authContent.signOutPendingLabel : idleLabel}
      </button>
      <p className="sr-only" role="status">
        {pending ? authContent.signOutPendingLabel : ""}
      </p>
    </>
  );
}
