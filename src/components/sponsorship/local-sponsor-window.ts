/** Display only: use the exact current authorized server clock snapshot, not browser time,
 * and report configured timing independently of the real student delivery evaluator. */
type WindowInput = Readonly<{
  startsAt: string; endsAt: string; checkedAt: string; timezone: string; enabled: boolean; state: string | null;
}>;
export function localSponsorWindow(input: WindowInput) {
  const start = new Date(input.startsAt), end = new Date(input.endsAt), checked = new Date(input.checkedAt);
  const durationMs = end.getTime() - start.getTime();
  if (![start, end, checked].every(d => Number.isFinite(d.getTime())) || durationMs <= 0 ||
      ![null,"draft","approved","suspended"].includes(input.state)) return null;
  try {
    const formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: input.timezone, day:"numeric", month:"short", year:"numeric", hour:"2-digit",minute:"2-digit",timeZoneName:"shortOffset",
    });
    const before = checked < start, ended = checked >= end;
    const timing = before ? "Window not started" : ended ? "Window ended" : "Window open";
    const status = !input.enabled ? "Module disabled · Not served"
      : input.state === null ? "Placement not created"
      : input.state === "draft" ? "Draft · Not published"
      : input.state === "suspended" ? "Suspended · Not served"
      : before ? "Approved · Window not started"
      : ended ? "Approved · Window ended"
      : "Approved · Within configured window";
    const minutes=durationMs / 60000;
    const duration=minutes<1 ? "Less than a minute" : Number.isInteger(minutes) ? minutes+" minute"+(minutes===1?"":"s") : "About "+Math.round(minutes)+" minutes";
    return {timing,status,duration,startLabel:formatter.format(start),endLabel:formatter.format(end),checkedLabel:formatter.format(checked)};
  } catch { return null; }
}
