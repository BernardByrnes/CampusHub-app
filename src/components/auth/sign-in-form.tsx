"use client";

import { FormEvent, useState } from "react";

import { useRouter } from "next/navigation";

import { authContent } from "@/components/auth/auth-content";

const signInErrorId = "sign-in-error";

export function SignInForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);

    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          email: form.get("email"),
          password: form.get("password"),
          rememberMe: false,
        }),
        cache: "no-store",
      });

      if (!response.ok) {
        setError(authContent.signIn.errorMessage);
        return;
      }

      router.replace("/select-university");
      router.refresh();
    } catch {
      setError(authContent.signIn.errorMessage);
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      aria-describedby={error ? signInErrorId : undefined}
      className="grid gap-5"
      method="post"
      onSubmit={submit}
    >
      <label className="grid gap-2 text-sm font-medium text-slate-800">
        {authContent.signIn.emailLabel}
        <input
          autoComplete="username"
          className="min-h-12 rounded-lg border border-slate-500 bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
          name="email"
          required
          type="email"
        />
      </label>
      <label className="grid gap-2 text-sm font-medium text-slate-800">
        {authContent.signIn.passwordLabel}
        <input
          autoComplete="current-password"
          className="min-h-12 rounded-lg border border-slate-500 bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
          name="password"
          required
          type="password"
        />
      </label>
      {error ? (
        <p className="text-sm text-red-800" id={signInErrorId} role="alert">
          {error}
        </p>
      ) : null}
      <button
        className="inline-flex min-h-12 items-center justify-center rounded-full bg-slate-950 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950 disabled:cursor-wait disabled:opacity-60"
        disabled={pending}
        type="submit"
      >
        {pending ? authContent.signIn.pendingLabel : authContent.signIn.submitLabel}
      </button>
    </form>
  );
}
