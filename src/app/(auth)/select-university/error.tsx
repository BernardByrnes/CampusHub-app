"use client";

import { authContent } from "@/components/auth/auth-content";

export default function SelectUniversityError() {
  const copy = authContent.universitySelection;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
        {copy.heading}
      </h1>
      <p className="mt-3 text-base leading-7 text-slate-700" role="alert">
        {copy.retryMessage}
      </p>
      <a
        className="mt-6 inline-flex min-h-11 min-w-11 w-fit items-center justify-center rounded-full bg-slate-950 px-5 py-3 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
        href="/select-university"
      >
        {copy.retryLabel}
      </a>
    </main>
  );
}
