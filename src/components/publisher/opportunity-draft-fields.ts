import "server-only";

import { parseOpportunityApplicationUrl, parseOpportunityType } from "@/domain/opportunities/opportunities";

const names = ["type", "title", "description", "providerName", "eligibility", "deadline", "applicationMethod", "applicationUrl"] as const;

/** datetime-local is explicitly UTC here, not the browser or server timezone. */
function parseUtcDeadline(value: string): Date | null {
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(value);
  if (!match) return null;
  const iso = match[1] + ":" + (match[2] ?? "00") + "." + (match[3] ?? "").padEnd(3, "0") + "Z";
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) && date.toISOString() === iso ? date : null;
}

export function parseOpportunityDraftForm(form: FormData, editing: boolean) {
  const allowed = new Set<string>([...names, ...(editing ? ["expectedVersion"] : [])]);
  for (const name of form.keys()) {
    // Framework transport fields are never mapped into the domain input.
    if (!allowed.has(name) && !name.startsWith("$ACTION_")) return null;
  }
  const fields: Record<string, string> = {};
  for (const name of allowed) {
    const values = form.getAll(name);
    if (values.length !== 1 || typeof values[0] !== "string" || !values[0].trim()) return null;
    fields[name] = values[0];
  }
  const type = parseOpportunityType(fields.type);
  const applicationUrl = parseOpportunityApplicationUrl(fields.applicationUrl);
  const deadline = parseUtcDeadline(fields.deadline);
  if (!type || !applicationUrl || !deadline) return null;
  const expectedVersion = editing ? Number(fields.expectedVersion) : undefined;
  if (editing && (!/^[1-9]\d*$/.test(fields.expectedVersion) || !Number.isSafeInteger(expectedVersion))) return null;
  return { expectedVersion, input: {
    type, title: fields.title, description: fields.description, providerName: fields.providerName,
    eligibility: fields.eligibility, deadline, applicationMethod: fields.applicationMethod, applicationUrl,
    visibility: "MEMBERS", audienceMode: "entire_tenant", audienceGroups: [],
  } };
}
