"use client";
import { Brand } from "@/components/ui/brand";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { signOutAction } from "@/server/auth/actions";

type OwnStatus = { kind: "student" | "staff"; enabled: boolean; mfaLogin: boolean };
type Bundle = { key: string; qr: string };
const actionStyle = "min-h-12 w-full rounded-full bg-slate-950 px-5 py-3 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950 disabled:opacity-60";
const linkStyle = "min-h-12 w-full rounded-full border border-slate-600 px-5 py-3 font-semibold text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950";
const inputStyle = "min-h-12 min-w-0 w-full rounded-lg border border-slate-500 bg-white px-3 text-base text-slate-950";
async function post(path: string, body: object) {
  const response = await fetch(path, { method: "POST", body: JSON.stringify(body),
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(response.status === 429 ? "Please wait before trying again." : "That request couldn't be completed. Check your details and try again.");
  return response.json();
}

async function loadStatus(signal?: AbortSignal): Promise<OwnStatus | null> {
  const response = await fetch("/api/local/account-security", { credentials: "same-origin", cache: "no-store", signal });
  if (response.status === 401) return null;
  if (!response.ok) throw Error("Account security unavailable");
  return response.json() as Promise<OwnStatus>;
}

export function LocalAccountSecurityForm() {
  const [loaded, setLoaded] = useState(false);
  const [own, setOwn] = useState<OwnStatus | null>(null);
  const [mode, setMode] = useState<"password" | "totp" | "recovery">("password");
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [checked, setChecked] = useState(false);
  const inFlight = useRef(false);
  const [recovered, setRecovered] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const screen = recovered ? "recovered" : codes ? "codes" : own ? (bundle ? "setup" : "account") : mode;
  const refresh = async () => { setOwn(await loadStatus()); };
  useEffect(() => {
    const controller = new AbortController();
    loadStatus(controller.signal)
      .then(value => { if (!controller.signal.aborted) setOwn(value); })
      .catch(() => { if (!controller.signal.aborted) setError("Account security is unavailable."); })
      .finally(() => { if (!controller.signal.aborted) setLoaded(true); });
    const restore = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    window.addEventListener("pageshow", restore);
    return () => {
      controller.abort();
      window.removeEventListener("pageshow", restore);
    };
  }, []);
  useEffect(() => { if (loaded) heading.current?.focus(); }, [screen, loaded]);
  async function submit(event: FormEvent<HTMLFormElement>, action: string) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    const submitted = event.currentTarget;
    const form = new FormData(submitted);
    setPending(true); setError(""); setChecked(false);
    try {
      if (action === "password") {
        const result = await post("/api/auth/sign-in/email", { email: form.get("email"), password: form.get("password"), rememberMe: false });
        submitted.reset();
        if (result.twoFactorRedirect === true) setMode("totp"); else await refresh();
      } else if (action === "totp" || action === "verify") {
        const result = await post(action === "verify" ? "/api/local/account-security" : "/api/auth/two-factor/verify-totp", action === "verify" ? { action: "confirm", code: form.get("code") } : { code: form.get("code") });
        submitted.reset();
        if (action === "verify") {
          if (result.confirmed !== true || !Array.isArray(result.codes) || result.codes.length !== 10) throw Error("Authenticator confirmation could not be read.");
          setBundle(null);
          setOwn(null);
          setCodes(result.codes);
          setMode("password");
        } else await refresh();
      } else if (action === "reauth") {
        const result = await post("/api/local/account-security", { action: "reauth", code: form.get("code") });
        if (result.checked !== true) throw Error("The current authenticator check could not be confirmed.");
        submitted.reset();
        setChecked(true);
      } else if (action === "recover") {
        const result = await post("/api/local/account-security", { action: "recover", code: form.get("code") });
        if (result.recovered !== true) throw Error("The recovery result could not be confirmed.");
        submitted.reset();
        setRecovered(true); setBundle(null); setCodes(null); await refresh();
      } else if (action === "enroll") {
        const result = await post("/api/local/account-security", { action: "enroll", password: form.get("password") });
        submitted.reset();
        if (typeof result.key !== "string" || typeof result.qr !== "string" || "codes" in result) throw Error("Authenticator setup is unavailable.");
        setBundle(result as Bundle);
      }
    } catch (e) { setError(e instanceof Error ? e.message : "This request couldn't be completed."); }
    finally { setPending(false); inFlight.current = false; }
  }
  return <main className="cp-account mx-auto flex min-h-screen w-full min-w-0 max-w-xl flex-col gap-5 px-4 py-8 sm:px-8">
    <p className="brand-line"><Brand /></p>
    <p className="rounded-xl bg-amber-50 p-3 text-sm font-medium text-amber-950">Local test · Fictional accounts only · No production changes.</p>
    {!loaded ? <p role="status">Loading account security…</p> : <>
      <h1 ref={heading} tabIndex={-1} className="break-words text-3xl font-bold text-slate-950">
        {screen==="password" ? "Sign in" : screen==="totp" ? "Verify it's you" : screen==="recovery" ? "Use a recovery code" : screen==="setup" ? "Connect your authenticator" : screen==="codes" ? "Save your recovery codes" : screen==="recovered" ? "Recovery code accepted" : "Account security"}
      </h1>
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-900">{error}</p>}
      {screen==="password" && <form method="post" onSubmit={e=>void submit(e,"password")} className="grid gap-4">
        <p>Sign in as usual using your local trial email and password.</p>
        <label className="grid gap-2 font-medium">Email<input name="email" type="email" required autoComplete="username" className={inputStyle} /></label>
        <label className="grid gap-2 font-medium">Password<input name="password" type="password" required autoComplete="current-password" className={inputStyle} /></label>
        <button type="submit" disabled={pending} className={actionStyle}>Sign in</button>
      </form>}
      {screen==="totp" && <form method="post" onSubmit={e=>void submit(e,"totp")} className="grid gap-4">
        <p>Open Google Authenticator or another authenticator app and enter its six-digit code.</p>
        <label className="grid gap-2 font-medium">Authenticator code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required className={inputStyle} /></label>
        <button disabled={pending} type="submit" className={actionStyle}>Verify and sign in</button>
        <button type="button" disabled={pending} className={linkStyle} onClick={()=>{setMode("recovery");setError("");}}>Can&apos;t use your authenticator?</button>
      </form>}
      {screen==="recovery" && <form method="post" onSubmit={e=>void submit(e,"recover")} className="grid gap-4">
        <p>Enter one of your saved one-time recovery codes. This checks your recovery code but does not grant publishing or administrative access.</p>
        <label className="grid gap-2 font-medium">Recovery code<input name="code" autoComplete="off" pattern="[a-zA-Z0-9]{5}-[a-zA-Z0-9]{5}" required className={inputStyle} /></label>
        <button disabled={pending} type="submit" className={actionStyle}>Use recovery code</button>
        <button type="button" className={linkStyle} onClick={()=>{setMode("totp");setError("");}}>Back to authenticator code</button>
        <p className="rounded-lg bg-slate-100 p-3 text-sm">Lost every code? Contact your verified campus account recovery owner. No email-only administrative reset.</p>
      </form>}
      {screen==="recovered" && <><p>A one-time recovery code was accepted. You are not signed in. Contact your verified account recovery owner to replace your authenticator securely.</p><button type="button" className={linkStyle} onClick={()=>{setRecovered(false);setMode("password");setError("");}}>Return to sign in</button></>}
      {own && screen==="account" && <>
        <div className="rounded-xl border border-slate-300 bg-white p-4">
          <p className="font-semibold">{own.kind==="student"?"Student account":"Staff scenario · No actual administrative grant"}</p>
          <p className="mt-2">{own.enabled?"Authenticator connected":"Authenticator not connected"}</p>
          <p className="mt-2 font-medium" data-mfa-proof={String(own.mfaLogin)}>{own.kind==="staff"?(own.mfaLogin?"Authenticator sign-in verified · Existing role checks still required":"Privileged access locked · Fresh authenticator sign-in required"):(own.enabled?"Authenticator adds protection":"Authenticator is optional for ordinary students")}</p>

        </div>
        {!own.enabled && <form method="post" onSubmit={e=>void submit(e,"enroll")} className="grid gap-4">
          <p>Use a free authenticator app such as Google Authenticator. No Google account, SMS or email code service is required.</p>
          <label className="grid gap-2 font-medium">Confirm your password<input name="password" type="password" required autoComplete="current-password" className={inputStyle}/></label>
          <button type="submit" disabled={pending} className={actionStyle}>Set up authenticator</button>
        </form>}
        {own.mfaLogin && <form method="post" className="grid gap-4" onSubmit={e=>void submit(e,"reauth")}>
          <h2 className="text-xl font-semibold">Confirm your current authenticator</h2>
          <p>This is an account security check only. It does not change your role.</p>
          <label className="grid gap-2 font-medium">Current authenticator code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required className={inputStyle}/></label>
          <button type="submit" className={actionStyle} disabled={pending}>Verify current authenticator</button>
          {checked && <p role="status" className="rounded-lg bg-slate-100 p-3">Authenticator checked. No additional permissions granted.</p>}
        </form>}
        {(own.kind==="student" || own.mfaLogin) && <Link href="/select-university" prefetch={false} className={linkStyle+" text-center"}>{!own.enabled ? "Skip for now" : "Choose university"}</Link>}
      </>}
      {screen==="setup" && bundle && <form method="post" onSubmit={e=>void submit(e,"verify")} className="grid min-w-0 gap-4">
        <p>1. Scan the QR code with your authenticator. If you&apos;re using the same phone, choose the manual setup option.</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img data-sensitive="true" src={bundle.qr} alt="Authenticator setup QR code" className="mx-auto h-auto w-full max-w-64 rounded-lg border border-slate-300" />
        <details><summary className="cursor-pointer font-semibold underline">Enter key manually</summary><p>Account: CampusHub. Time-based, six digits.</p><code data-sensitive="true" className="block min-w-0 select-all break-all rounded-lg bg-slate-100 p-3">{bundle.key}</code></details>
        <p>2. Enter the six-digit code your app shows to confirm setup.</p>
        <label className="grid gap-2 font-medium">Authenticator code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required className={inputStyle} /></label>
        <button type="submit" disabled={pending} className={actionStyle}>Confirm setup</button>
      </form>}
      {screen==="codes" && codes && <>
        <p>Each code works once. Store these somewhere private. Do not share them. You won&apos;t see this list again in this trial.</p>
        <ul data-sensitive="true" className="grid grid-cols-1 gap-2 rounded-lg bg-slate-100 p-4 font-mono sm:grid-cols-2">{codes.map(code=><li key={code}>{code}</li>)}</ul>
        <p className="rounded-lg bg-amber-50 p-3">Authenticator connected. All prior sessions have ended. Sign in again using your password and authenticator.</p>
        <button type="button" className={actionStyle} onClick={()=>{setCodes(null);setMode("password");setError("");}}>Sign in again</button>
      </>}
      {own && <form action={signOutAction}><button type="submit" className={linkStyle}>Sign out</button></form>}
      {pending && <p role="status">Please wait…</p>}
    </>}
  </main>;
}
