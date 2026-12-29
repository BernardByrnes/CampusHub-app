"use client";
import { Brand } from "@/components/ui/brand";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";

type Step =
  | Readonly<{ kind: "entry" }>
  | Readonly<{ kind: "confirm"; name: string; proof: string }>
  | Readonly<{ kind: "done"; name: string }>;

const primary = "flex min-h-12 w-full items-center justify-center rounded-lg bg-slate-950 px-5 py-3 text-center font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60";
const secondary = "flex min-h-12 w-full items-center justify-center rounded-lg border border-slate-600 bg-white px-5 py-3 text-center font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60";

export function LocalUniversityJoinForm() {
  const [step, setStep] = useState<Step>({ kind: "entry" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { heading.current?.focus(); }, [step.kind]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || step.kind === "done") return;
    inFlight.current = true;
    const form = event.currentTarget;
    const body = step.kind === "entry"
      ? { action: "preview", code: new FormData(form).get("code") }
      : { action: "confirm", proof: step.proof };
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/local/university-join", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) {
        setError(response.status === 401
          ? "Your session has ended. Sign in again, then enter your code."
          : response.status === 429
            ? "Too many attempts. Wait a minute and try again."
            : response.status === 400
              ? "That code or confirmation is unavailable. Check your code or start again."
              : "We couldn’t complete the request. You can try again.");
        return;
      }
      const result = await response.json();
      if (step.kind === "entry" && typeof result.name === "string" && /^[a-f0-9]{48}$/.test(result.proof)) {
        form.reset();
        setStep({ kind: "confirm", name: result.name, proof: result.proof });
      } else if (step.kind === "confirm" && result.joined === true) {
        setStep({ kind: "done", name: step.name });
      } else {
        setError("We couldn’t complete the request. You can try again.");
      }
    } catch {
      setError("We couldn’t confirm the result. Try again.");
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  return (
    <main className="cp-account mx-auto flex min-h-screen w-full min-w-0 max-w-lg flex-col gap-5 px-4 py-10 sm:px-8">
      <p className="brand-line"><Brand /></p>
      <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Local test · Fictional accounts and universities only</p>
      <h1 className="break-words text-3xl font-semibold tracking-tight text-slate-950" ref={heading} tabIndex={-1}>
        {step.kind === "entry" ? "Join a university" : step.kind === "confirm" ? "Confirm your university" : "University joined"}
      </h1>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p>}
      {step.kind !== "done" ? (
        <form onSubmit={(event) => void submit(event)} method="post" className="grid gap-4">
          {step.kind === "entry" ? (
            <>
              <p>Enter the campus code you received from your university.</p>
              <label className="grid gap-2 font-medium">
                Campus code
                <input name="code" autoComplete="off" autoCapitalize="characters" spellCheck={false}
                  aria-describedby="affiliation-help" maxLength={40} required
                  className="min-h-12 w-full min-w-0 rounded-lg border border-slate-500 px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2" />
              </label>
              <p id="affiliation-help" className="rounded-lg bg-slate-100 p-3 text-sm">A code gives basic affiliation only. It doesn’t verify that you’re a student.</p>
              <button type="submit" disabled={busy} className={primary}>Check code</button>
            </>
          ) : (
            <>
              <div className="grid gap-2 rounded-lg border border-slate-300 p-4">
                <h2 className="break-words text-xl font-semibold">{step.name}</h2>
                <p>Basic affiliation · Student identity not verified</p>
                <p>This adds a university to your account. It doesn’t change your current university or share activity between memberships.</p>
              </div>
              <button type="submit" disabled={busy} className={primary}>Join university</button>
              <button type="button" disabled={busy} className={secondary} onClick={() => {
                setError("");
                setStep({ kind: "entry" });
              }}>Use a different code</button>
            </>
          )}
        </form>
      ) : (
        <>
          <p><strong>{step.name}</strong> is now in your university list. You haven’t switched universities.</p>
          <Link prefetch={false} href="/select-university" className={primary}>Choose university</Link>
        </>
      )}
      {step.kind !== "done" && <Link prefetch={false} href="/select-university" className={secondary}>Back to my universities</Link>}
      {busy && <p role="status">Please wait…</p>}
    </main>
  );
}
