import "server-only";

import { parseResultExpectedVersion, parseResultScore, RESULT_REVISION_NUMBER_MAX } from "@/domain/sports/results";

/** Only score values and the stale-version assertion cross the form boundary.
 * Resource, actor, Tenant, lifecycle and authority are server-bound. */
export function parseResultDraftForm(form: FormData, editing: boolean) {
  const names = editing ? ["homeScore", "awayScore", "expectedVersion"] : ["homeScore", "awayScore"];
  for (const name of form.keys()) {
    if (!names.includes(name) && !name.startsWith("$ACTION_")) return null;
  }
  const fields: Record<string, string> = {};
  for (const name of names) {
    const values = form.getAll(name);
    if (values.length !== 1 || typeof values[0] !== "string" || !/^(?:0|[1-9][0-9]{0,9})$/.test(values[0])) return null;
    fields[name] = values[0];
  }
  const homeScore = parseResultScore(Number(fields.homeScore)), awayScore = parseResultScore(Number(fields.awayScore));
  if (homeScore === null || awayScore === null) return null;
  const expectedVersion = editing ? parseResultExpectedVersion(Number(fields.expectedVersion)) : null;
  if (editing && (expectedVersion === null || expectedVersion >= RESULT_REVISION_NUMBER_MAX)) return null;
  return { homeScore, awayScore, expectedVersion };
}
