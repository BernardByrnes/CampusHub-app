"use client";
import {useActionState} from "react";
export type EventAttributionState="idle"|"invalid"|"conflict"|"failed";
export function EventAttributionForm({title,version,organiserName,selected,action}:{title:string;version:number;organiserName:string;selected:boolean;
  action:(previous:EventAttributionState,form:FormData)=>Promise<EventAttributionState>}){
  const [state,submit,pending]=useActionState(action,"idle");
  const error=state==="conflict"?"The saved draft changed. Reopen it to review the latest version.":state==="invalid"?"Choose one of the existing options.":state==="failed"?"The organiser was not saved. Try again.":null;
  return <section aria-labelledby="attribution-heading" className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
    <h1 id="attribution-heading" className="text-3xl font-semibold">Event organiser</h1>
    <p className="mt-2 text-slate-700">Choose an existing attribution label. It is not an account or permission.</p>
    <p className="mt-4 wrap-anywhere font-semibold">{title}</p><p className="text-sm text-slate-600">Private draft · Version {version}</p>
    <form action={submit} aria-busy={pending} className="mt-5 space-y-4">
      <label className="block text-sm font-semibold" htmlFor="event-organiser">Organiser</label>
      <select id="event-organiser" name="choice" defaultValue={selected?"existing":"none"} disabled={pending}
        className="w-full min-h-12 rounded-xl border border-slate-400 bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2">
        <option value="none">No organiser</option><option value="existing">{organiserName}</option>
      </select>
      <button type="submit" disabled={pending||state==="conflict"} className="min-h-12 rounded-xl bg-slate-950 px-5 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50">{pending?"Saving…":"Save organiser"}</button>
      {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{error}</p>}
    </form>
  </section>;
}
