"use client";
import { Mark } from "@/components/ui/campus-print-v2/static";

import { Fragment, type ClipboardEvent, type FormEvent, useEffect, useRef, useState, useTransition } from "react";

import { useRouter } from "next/navigation";

import { authContent } from "@/components/auth/auth-content";

const signInErrorId = "sign-in-error";
const signInRequestTimeoutMs = 30_000;
const exactMfaCode = /^[0-9]{6}$/;

export function SignInForm() {
  const router = useRouter();
  const [requestPending, setRequestPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [navigationPending, startNavigation] = useTransition();
  const pending = requestPending || navigationPending;
  const focusedSubmitterRef = useRef<HTMLElement | null>(null);
  const codeInputRef = useRef<HTMLInputElement | null>(null);
  const focusCodeRef = useRef(false);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const focusEmailRef = useRef(false);

  useEffect(() => {
    if (pending) return;
    if (focusCodeRef.current && mfaRequired) {
      focusCodeRef.current = false;
      codeInputRef.current?.focus();
      return;
    }
    if (focusEmailRef.current && !mfaRequired) {
      focusEmailRef.current = false;
      emailInputRef.current?.focus();
      return;
    }
    if (error === null) return;

    const submitter = focusedSubmitterRef.current;
    focusedSubmitterRef.current = null;
    if (
      submitter?.isConnected &&
      submitter.ownerDocument.activeElement === submitter.ownerDocument.body
    ) {
      submitter.focus();
    }
  }, [error, pending, mfaRequired]);

  function pasteMfaCode(event: ClipboardEvent<HTMLInputElement>) {
    // Native maxlength can truncate a formatted paste to five digits + space,
    // or silently keep the first six of an overlong value. Accept only an
    // exact code, with the common 3+3 presentation separators.
    event.preventDefault();
    if (pending) return;
    const value = event.clipboardData.getData("text");
    const groups = value.length <= 32
      ? /^([0-9]{3})(?:[ \u00a0\u202f]+|-)?([0-9]{3})$/.exec(value.trim())
      : null;
    const pasteError = authContent.signIn.mfaPasteErrorMessage;
    if (!groups) {
      event.currentTarget.value = "";
      // Never overwrite meaningful server failures (especially rate limits).
      if (error === null || error === pasteError) setError(pasteError);
      return;
    }
    event.currentTarget.value = groups[1] + groups[2];
    if (error === pasteError) setError(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    focusedSubmitterRef.current =
      submitter && submitter.ownerDocument.activeElement === submitter
        ? submitter
        : null;
    const form = new FormData(event.currentTarget);
    const code = mfaRequired ? form.get("code") : null;
    if (mfaRequired && (typeof code !== "string" || !exactMfaCode.test(code))) {
      if (error === null || error === authContent.signIn.mfaPasteErrorMessage) {
        setError(authContent.signIn.mfaPasteErrorMessage);
      }
      return;
    }
    setRequestPending(true);
    setError(null);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), signInRequestTimeoutMs);
    try {
      const response = await fetch(mfaRequired ? "/api/auth/two-factor/verify-totp" : "/api/auth/sign-in/email", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(mfaRequired ? { code } : {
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
            : mfaRequired ? authContent.signIn.mfaErrorMessage : authContent.signIn.errorMessage,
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

      const result: unknown = await response.json();
      if (typeof result !== "object" || result === null) {
        setError(authContent.signIn.retryMessage);
        return;
      }
      if ("twoFactorRedirect" in result && result.twoFactorRedirect === true) {
        if (mfaRequired || !("twoFactorMethods" in result) ||
            !Array.isArray(result.twoFactorMethods) || !result.twoFactorMethods.includes("totp")) {
          setError(authContent.signIn.retryMessage);
          return;
        }
        focusCodeRef.current = true;
        setMfaRequired(true);
        return;
      }
      if (!("user" in result) || typeof result.user !== "object" || result.user === null ||
          !("id" in result.user) || typeof result.user.id !== "string") {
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

  const submitLabel = mfaRequired ? authContent.signIn.mfaSubmitLabel : authContent.signIn.submitLabel;
  const pendingLabel = mfaRequired ? authContent.signIn.mfaPendingLabel : authContent.signIn.pendingLabel;
  // Use the exact existing copy, not a guess about which credentials failed.
  const waitSeconds = error?.match(/\b([1-9]\d*)\b/)?.[1];
  const recoverable = error === authContent.signIn.retryMessage || error === authContent.signIn.rateLimitMessage ||
    Boolean(waitSeconds && Number.isSafeInteger(Number(waitSeconds)) && error === authContent.signIn.rateLimitWaitMessage(Number(waitSeconds)));
  const detailsErrorId =
    error === authContent.signIn.errorMessage ? signInErrorId : undefined;

  return (
    <form
      aria-describedby={error ? signInErrorId : undefined}
      className="grid gap-5"
      method="post"
      onSubmit={submit}
    >
      {mfaRequired ? (
        <Fragment key="verification-code">
          <p className="text-sm text-slate-700">{authContent.signIn.mfaInstruction}</p>
          <label className="grid gap-2 text-sm font-medium text-slate-800">
            {authContent.signIn.mfaCodeLabel}
            <input
              ref={codeInputRef}
              autoComplete="one-time-code"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              className="cp-input min-h-12 min-w-0 rounded-lg border border-slate-500 bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
              aria-describedby={error ? signInErrorId : undefined}
              name="code"
              onPaste={pasteMfaCode}
              onChange={(event) => {
                if (error === authContent.signIn.mfaPasteErrorMessage && exactMfaCode.test(event.currentTarget.value)) {
                  setError(null);
                }
              }}
              readOnly={pending}
              required
              type="text"
            />
          </label>
        </Fragment>
      ) : (
        <Fragment key="password-credentials">
          <label className="grid gap-2 text-sm font-medium text-slate-800">
            {authContent.signIn.emailLabel}
            <input
              ref={emailInputRef}
              autoComplete="username"
              className="cp-input min-h-12 min-w-0 rounded-lg border border-slate-500 bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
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
              className="cp-input min-h-12 min-w-0 rounded-lg border border-slate-500 bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
              aria-describedby={detailsErrorId}
              name="password"
              readOnly={pending}
              required
              type="password"
            />
          </label>
        </Fragment>
      )}
      {error ? (
        <p className="cp-auth-feedback cp-caption" id={signInErrorId} role="alert" data-tone={recoverable?"warning":"error"}>
          <Mark name={recoverable?"warning":"error"}/><span>{error}</span>
        </p>
      ) : null}
      <button
        className="cp-button inline-flex min-h-12 items-center justify-center rounded-full bg-slate-950 px-5 py-3 text-sm font-semibold text-white hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950 disabled:cursor-wait disabled:opacity-60"
        disabled={pending}
        type="submit"
      >
        {pending ? pendingLabel : submitLabel}
      </button>
      {mfaRequired && !pending ? (
        <button type="button" onClick={() => { focusEmailRef.current = true; setError(null); setMfaRequired(false); }} className="flex min-h-12 items-center justify-center text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2">
          {authContent.signIn.mfaRestartLabel}
        </button>
      ) : null}
      <p className="sr-only" role="status">
        {pending ? pendingLabel : null}
      </p>
    </form>
  );
}
