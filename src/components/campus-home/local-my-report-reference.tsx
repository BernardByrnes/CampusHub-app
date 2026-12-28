"use client";

import { useId, useState, useSyncExternalStore } from "react";

const subscribe = () => () => {};
const client = () => true;
const server = () => false;
type ClipboardWriter = Pick<Clipboard, "writeText">;

export async function copyOwnReportReference(reference: string, clipboard?: ClipboardWriter): Promise<boolean> {
  if (!clipboard) return false;
  try {
    await clipboard.writeText(reference);
    return true;
  } catch {
    return false;
  }
}

export function LocalMyReportReference({ reference }: Readonly<{ reference: string }>) {
  const hydrated = useSyncExternalStore(subscribe, client, server);
  const id = useId();
  const [message, setMessage] = useState("");

  async function copyReference() {
    const copied = await copyOwnReportReference(reference, navigator.clipboard);
    setMessage(copied ? "Reference copied." : "Copy unavailable. Select and copy the reference above.");
  }

  return (
    <div className="mt-1 min-w-0 text-sm">
      <p id={id}>Reference: <span className="select-text wrap-anywhere">{reference}</span></p>
      {hydrated && (
        <>
          <button
            type="button"
            aria-describedby={id}
            onClick={copyReference}
            className="mt-1 min-h-11 rounded-lg px-2 font-semibold text-slate-950 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
          >
            Copy reference
          </button>
          <p role="status" className={message ? "mt-1 text-slate-700" : "sr-only"}>{message}</p>
        </>
      )}
    </div>
  );
}
