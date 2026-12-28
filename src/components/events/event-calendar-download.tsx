"use client";

import { useState } from "react";

export function EventCalendarDownload({file}:{file:string}){
  const [notice,setNotice]=useState("");
  function download(){
    let url:string|undefined;
    let anchor:HTMLAnchorElement|undefined;
    try {
      url=URL.createObjectURL(new Blob([file],{type:"text/calendar;charset=utf-8"}));
      anchor=document.createElement("a");
      anchor.href=url;anchor.download="campushub-event.ics";
      document.body.append(anchor);anchor.click();
      setNotice("Calendar file prepared. Open it in your calendar to add the event.");
    } catch {
      setNotice("Could not prepare the calendar file. Please try again.");
    } finally {
      anchor?.remove();
      if(url){const created=url;window.setTimeout(()=>URL.revokeObjectURL(created),1000);}
    }
  }
  return <section aria-labelledby="event-calendar-heading" className="mt-6 rounded-xl border border-slate-200 bg-white p-4">
    <h2 id="event-calendar-heading" className="text-lg font-semibold">Save the date</h2>
    <p id="event-calendar-help" className="mt-1 text-sm leading-6 text-slate-600">Download the event time and venue to your own calendar. This is a private copy, not an RSVP. Changes are not synced; check CampusHub for updates.</p>
    <button type="button" onClick={download} aria-describedby="event-calendar-help" className="mt-3 inline-flex min-h-11 min-w-0 max-w-full items-center rounded-lg border border-slate-400 bg-white px-4 text-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">Download calendar file (.ics)</button>
    <p role="status" className="mt-2 text-sm text-slate-700">{notice}</p>
  </section>;
}
