"use client";
import { useState, useRef } from "react";
import Link from "next/link";
import type { LocalSaveControl } from "@/domain/opportunities/local-save-intent";

const button = "inline-flex min-h-11 items-center justify-center rounded-full border border-slate-600 px-4 py-2 font-semibold text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950 disabled:opacity-60";
export function LocalSaveToggle({ initial, onRemoved, showMeLink = false, waitingForCurrentList = false }: { initial: LocalSaveControl; onRemoved?: (next:LocalSaveControl) => void; showMeLink?: boolean; waitingForCurrentList?: boolean }) {
  const [current, setCurrent] = useState(initial), [pending,setPending] = useState(false);
  const [problem,setProblem] = useState(false), [notice,setNotice] = useState("");
  const inFlight = useRef(false);
  async function toggle() {
    if (inFlight.current || problem || waitingForCurrentList) return;
    inFlight.current = true; setPending(true); setNotice("");
    const desiredSaved = !current.saved;
    try {
      const response = await fetch("/api/local/opportunity-save", {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({ tenantSlug: current.tenantSlug, opportunityId: current.opportunityId,
          resourceVersion: current.resourceVersion, revision: current.revision, desiredSaved, proof: current.proof }),
      });
      if (!response.ok) throw Error("Not confirmed");
      const result = await response.json();
      const next = result.control;
      if (result.status !== "DONE" || typeof result.changed !== "boolean" || !next ||
          next.tenantSlug !== current.tenantSlug || next.opportunityId !== current.opportunityId ||
          next.resourceVersion !== current.resourceVersion || next.saved !== desiredSaved ||
          next.revision !== current.revision + (result.changed ? 1 : 0) ||
          !/^[a-f0-9]{64}$/.test(next.proof)) throw Error("Not confirmed");
      setCurrent(next);
      setNotice(desiredSaved ? "Saved to Me. Only you can see it." : "Removed from your saved opportunities.");
      if (!desiredSaved) onRemoved?.(next);
    } catch {
      // A timeout may follow a successful write. Do not retry an old intent or
      // infer the outcome; read the current authoritative state first.
      setProblem(true);
      setNotice("We could not confirm the change. Refresh to check your current saved list.");
    } finally { inFlight.current = false; setPending(false); }
  }
  return <div className="mt-5 min-w-0">
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" disabled={pending || problem || waitingForCurrentList} onClick={()=>void toggle()} className={button}>
        {current.saved ? "Remove from saved" : "Save opportunity"}
      </button>
      {showMeLink && <Link prefetch={false} href={"/me?tenant="+encodeURIComponent(current.tenantSlug)}
        className="inline-flex min-h-11 items-center rounded-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">Me · Saved opportunities</Link>}
      {problem && <button type="button" className={button} onClick={()=>window.location.reload()}>Refresh</button>}
    </div>
    <p role="status" className="mt-2 min-h-5 text-sm text-slate-700">{pending ? "Checking…" : notice || (current.saved ? "Saved privately." : "Save this privately to revisit later.")}</p>
  </div>;
}
