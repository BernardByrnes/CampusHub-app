"use client";

import { type FormEvent, useEffect, useRef, useState, useTransition } from "react";

import { useRouter } from "next/navigation";

import { authContent } from "@/components/auth/auth-content";

const signInErrorId = "sign-in-error";
const signInRequestTimeoutMs = 30_000;

export function SignInForm() {
  const router = useRouter();
  const [requestPending, setRequestPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [navigationPending, startNavigation] = useTransition();
  const pending = requestPending || navigationPending;
  const focusedSubmitterRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (pending || error === null) return;

    const submitter = focusedSubmitterRef.current;
    focusedSubmitterRef.current = null;
    if (
      submitter?.isConnected &&
      submitter.ownerDocument.activeElement === submitter.ownerDocument.body
    ) {
      submitter.focus();
    }
  }, [error, pending]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    focusedSubmitterRef.current =
      submitter && submitter.ownerDocument.activeElement === submitter
        ? submitter
        : null;
    setRequestPending(true);
    setError(null);

    const form = new FormData(event.currentTarget);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), signInRequestTimeoutMs);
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
        signal: controller.signal,
      });

      if (!response.ok) {
        if (response.status === 429) {
          const retryAfter = response.headers.get("X-Retry-After") ?? "";
          const seconds = /^[0-9]+$/.test(retryAfter) ? Number(retryAfter) : 0;
          setError(
            Number.isSafeInteger(seconds) && seconds > 0
              ? authContent.signIn.rateLimitWaitMessage(seconds)
              : authContent.signIn.rateLimitMessage,
          );
          return;
        }

        setError(
          response.status === 408 || response.status >= 500
            ? authContent.signIn.retryMessage
            : authContent.signIn.errorMessage,
        );
        return;
      }

      const mediaType = response.headers
        .get("content-type")
        ?.split(";", 1)[0]
        ?.trim()
        .toLowerCase();
      if (mediaType !== "application/json") {
        setError(authContent.signIn.retryMessage);
        return;
      }

      startNavigation(() => {
        router.replace("/select-university");
        router.refresh();
      });
    } catch {
      setError(authContent.signIn.retryMessage);
    } finally {
      clearTimeout(timeout);
      setRequestPending(false);
    }
  }

  const detailsErrorId =
    error === authContent.signIn.errorMessage ? signInErrorId : undefined;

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
          aria-describedby={detailsErrorId}
          name="email"
          readOnly={pending}
          required
          type="email"
        />
      </label>
      <label className="grid gap-2 text-sm font-medium text-slate-800">
        {authContent.signIn.passwordLabel}
        <input
          autoComplete="current-password"
          className="min-h-12 rounded-lg border border-slate-500 bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
          aria-describedby={detailsErrorId}
          name="password"
          readOnly={pending}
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
      <p className="sr-only" role="status">
        {pending ? authContent.signIn.pendingLabel : null}
      </p>
    </form>
  );
}
