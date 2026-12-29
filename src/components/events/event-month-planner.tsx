import type { EventReadProjection } from "@/application/events/read-events";

const monthFormatter = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "long", year: "numeric" });
const shortMonthFormatter = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", month: "short", year: "numeric" });
const calendarDayFormatter = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
const calendarWeekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const monthLabel = (month: string) => monthFormatter.format(new Date(month + "-01T00:00:00.000Z"));

/** Position calendar dates from local date labels, not hours or the device clock.
 * Each marked day reflects only the existing authorized, filtered list. */
export function EventMonthPlanner({month,months,days,today,query,tenantSlug}: {
  month: string;
  months: readonly string[];
  days: ReadonlyMap<string,{label:string; events:readonly EventReadProjection[]}>;
  today: string;
  query: string;
  tenantSlug: string;
}) {
  const first = new Date(month + "-01T00:00:00.000Z");
  const end = new Date(first);
  end.setUTCMonth(end.getUTCMonth() + 1);
  end.setUTCDate(0);
  const leading = (first.getUTCDay() + 6) % 7;
  const rows = Math.ceil((leading + end.getUTCDate()) / 7);
  function eventCount(date: string) {
    const count = days.get(date)?.events.length ?? 0;
    return count === 1 ? "1 listed event" : `${count} listed events`;
  }
  return <section aria-label="Month planning calendar" className="cp-month-planner mt-5 min-w-0 rounded-xl border border-slate-200 bg-white p-4">
    <form key={JSON.stringify([tenantSlug,month,query])} method="get" action="/events" className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="tenant" value={tenantSlug}/>
      <input type="hidden" name="view" value="month"/>
      {query && <input type="hidden" name="q" value={query}/>}
      <div className="min-w-0 flex-1 basis-40">
        <label htmlFor="event-month" className="block text-sm font-semibold">Planning month</label>
        <select id="event-month" name="month" defaultValue={month} className="mt-2 min-h-11 w-full min-w-0 rounded-lg border border-slate-500 bg-white px-2 py-2 text-base focus-visible:outline-2">
          {months.map(option=><option key={option} value={option}>{shortMonthFormatter.format(new Date(option + "-01T00:00:00.000Z"))}</option>)}
        </select>
        <p className="mt-1 text-sm text-slate-600 wrap-anywhere">Showing {monthLabel(month)}</p>
      </div>
      <button type="submit" className="min-h-11 rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2">Show month</button>
    </form>
    <h2 className="mt-5 text-lg font-semibold">{monthLabel(month)}</h2>
    <p className="mt-1 text-sm text-slate-600">Choose a date with listed events to jump to its agenda below. Counts reflect only this loaded, filtered list.</p>
    <table className="mt-4 hidden w-full table-fixed border-collapse text-center text-sm sm:table">
      <caption className="sr-only">Listed event start dates in {monthLabel(month)}</caption>
      <thead><tr>{calendarWeekdays.map(day=><th scope="col" key={day} className="py-1 font-semibold">{day}</th>)}</tr></thead>
      <tbody>{Array.from({length:rows},(_,row)=><tr key={row}>{Array.from({length:7},(_,col)=>{
        const value = row*7+col-leading+1;
        if(value<1||value>end.getUTCDate()) return <td key={col} className="border border-slate-100"/>;
        const date=month+"-"+String(value).padStart(2,"0");
        const count=days.get(date)?.events.length??0;
        const fullDate=calendarDayFormatter.format(new Date(date+"T00:00:00.000Z"));
        return <td key={col} className="border border-slate-200 p-1">
          {count ? <a href={"#event-day-"+date} aria-label={fullDate+": "+eventCount(date)} aria-current={date===today?"date":undefined} className="flex min-h-11 flex-col items-center justify-center rounded bg-sky-50 font-semibold text-sky-900 underline focus-visible:outline-2 focus-visible:outline-offset-2">
            <span>{value}</span><span className="text-xs">{count}</span>
          </a> : <time dateTime={date} aria-current={date===today?"date":undefined} className="block py-2 text-slate-600">{value}</time>}
        </td>;
      })}</tr>)}</tbody>
    </table>
    <div className="mt-4 sm:hidden">
      <p className="text-sm font-semibold">Dates with listed events</p>
      {days.size===0?<p className="mt-2 text-sm text-slate-600">None in this view.</p>:<ul className="mt-2 grid gap-2">
        {[...days].map(([date,group])=><li key={date}><a href={"#event-day-"+date} className="flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-2 text-sm font-semibold text-sky-900 underline focus-visible:outline-2 focus-visible:outline-offset-2">
          <span className="wrap-anywhere">{group.label}</span><span>{eventCount(date)}</span>
        </a></li>)}
      </ul>}
    </div>
  </section>;
}
