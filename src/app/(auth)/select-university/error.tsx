"use client";

import { authContent } from "@/components/auth/auth-content";

export default function SelectUniversityError() {
  const copy = authContent.universitySelection;

  return (
    <main className="cp-auth-fidelity mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-6 py-16">
      <h1 className="cp-h1 text-slate-950">
        {copy.heading}
      </h1>
      <p className="cp-auth-feedback mt-3" data-tone="warning" role="alert">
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
