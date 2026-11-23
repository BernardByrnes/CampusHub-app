import type { Metadata } from "next";

import { authContent } from "@/components/auth/auth-content";
import { SignInForm } from "@/components/auth/sign-in-form";
import { getAuth } from "@/server/auth/auth";

export const metadata: Metadata = {
  title: `${authContent.signIn.heading} | CampusHub`,
};

export default function SignInPage() {
  if (getAuth() === null) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center gap-4 px-6 py-16">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-600">
          CampusHub
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-slate-950">
          {authContent.signIn.unavailableHeading}
        </h1>
        <p className="text-base leading-7 text-slate-700">
          {authContent.signIn.unavailableMessage}
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-6 py-16">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-600">
        CampusHub
      </p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">
        {authContent.signIn.heading}
      </h1>
      <p className="mt-3 text-base leading-7 text-slate-700">
        {authContent.signIn.instruction}
      </p>
      <div className="mt-8">
        <SignInForm />
      </div>
    </main>
  );
}
