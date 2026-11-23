"use client";

import { useActionState } from "react";

import { authContent } from "@/components/auth/auth-content";
import { selectUniversityAction } from "@/server/auth/actions";

export default function SelectUniversityPage() {
  const [error, action, pending] = useActionState(selectUniversityAction, null);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-6 py-16">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-600">
        CampusHub
      </p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">
        {authContent.universitySelection.heading}
      </h1>
      <p className="mt-3 text-base leading-7 text-slate-700">
        {authContent.universitySelection.instruction}
      </p>
      <form action={action} className="mt-8 grid gap-5">
        <label className="grid gap-2 text-sm font-medium text-slate-800">
          {authContent.universitySelection.universitySlugLabel}
          <input
            autoComplete="off"
            aria-describedby={error ? "university-selection-error" : undefined}
            className="min-h-12 rounded-lg border border-slate-500 bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
            name="tenantSlug"
            required
            type="text"
          />
        </label>
        {error ? (
          <p
            className="text-sm text-red-800"
            id="university-selection-error"
            role="alert"
          >
            {error}
          </p>
        ) : null}
        <button
          className="inline-flex min-h-12 items-center justify-center rounded-full bg-slate-950 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 disabled:cursor-wait disabled:opacity-60"
          disabled={pending}
          type="submit"
        >
          {pending ? authContent.universitySelection.pendingLabel : authContent.universitySelection.submitLabel}
        </button>
      </form>
    </main>
  );
}
