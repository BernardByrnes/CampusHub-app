import { isUuid } from "@/domain/identifiers/uuid";
import { parseOrdinaryEventDraft } from "./ordinary-event-draft";
import { parseEventReason, type CreateEventInput } from "./events";

export const EVENT_CATEGORIES = {
  pageants: "Pageants and talent shows",
  arts: "Music and arts",
  culture: "Culture and social",
  clubs: "Clubs, debates and competitions",
  careers: "Careers, workshops and hackathons",
  sports: "Sports",
  other: "Other",
} as const;
export type EventCategory = keyof typeof EVENT_CATEGORIES;
export type ProposalStatus = "submitted" | "published" | "declined" | "withdrawn";
export type ProposalFields = Readonly<{ category: EventCategory; customCategory: string | null; draft: CreateEventInput }>;
export type ProposalCommand =
  | Readonly<{ operation: "submit"; fields: ProposalFields }>
  | Readonly<{ operation: "edit"; version: number; fields: ProposalFields; reason: string }>
  | Readonly<{ operation: "publish" | "withdraw"; version: number }>
  | Readonly<{ operation: "decline" | "request_change" | "cancel"; version: number; reason: string }>
  | Readonly<{ operation: "reschedule"; version: number; reason: string; startsAt: Date; endsAt: Date | null }>;

export function proposalCategory(value: unknown): EventCategory | null {
  return typeof value === "string" && Object.hasOwn(EVENT_CATEGORIES, value) ? value as EventCategory : null;
}

function utcMinute(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value)) return null;
  const parsed = new Date(value + ":00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 16) === value ? parsed : null;
}

// The signed selected university, not the browser or a submitted field, supplies the clock.
export function formatProposalMinute(date: Date, timeZone: string): string {
  if (!Number.isFinite(date.getTime())) return "";
  try {
    const dateParts = new Intl.DateTimeFormat("en-GB", {
      timeZone, calendar: "iso8601", numberingSystem: "latn", hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    }).formatToParts(date);
    const p = Object.fromEntries(dateParts.map(part => [part.type, part.value]));
    return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
  } catch { return ""; }
}

function proposalMinute(value: unknown, timeZone: string): Date | null {
  const wall = utcMinute(value);
  if (!wall || typeof value !== "string" || wall.getUTCFullYear() < 1000) return null;
  if (timeZone === "UTC") return wall;
  // Calculate candidate offsets on both sides of a possible clock change. The
  // reverse check rejects a nonexistent/ambiguous local time instead of guessing.
  const offsets = new Set<number>();
  const now = wall.getTime(), halfDay = 12 * 60 * 60 * 1000;
  for (const n of [-3,-2,-1,0,1,2,3]) {
    const at = now + n * halfDay;
    const projected = utcMinute(formatProposalMinute(new Date(at), timeZone));
    if (!projected) return null;
    offsets.add(projected.getTime() - at);
  }
  const candidates = [...offsets].map(offset => new Date(now - offset))
    .filter(candidate => formatProposalMinute(candidate,timeZone) === value);
  return candidates.length === 1 ? candidates[0] : null;
}

const draftKeys = ["title", "description", "venue", "campus", "category", "customCategory", "startsAt", "endsAt", "rsvpEnabled"] as const;
export function parseLocalProposalForm(form: FormData, operation: ProposalCommand["operation"], timeZone="UTC"): ProposalCommand | null {
  const keys = operation === "submit" ? [...draftKeys] : operation === "edit" ? [...draftKeys, "version", "reason"] :
    operation === "reschedule" ? ["version", "startsAt", "endsAt", "reason", "confirmed"] :
    operation === "publish" || operation === "cancel" ? ["version", "confirmed", ...(operation === "cancel" ? ["reason"] : [])] :
    ["version", ...(operation === "withdraw" ? [] : ["reason"])];
  if ([...form.keys()].some(key => !key.startsWith("$ACTION_") && !keys.includes(key)) ||
      keys.some(key => form.getAll(key).length > 1)) return null;

  const versionRaw = form.get("version");
  const version = typeof versionRaw === "string" && /^[1-9][0-9]{0,9}$/.test(versionRaw) ? Number(versionRaw) : undefined;
  if (operation !== "submit" && (!version || version >= 2147483647)) return null;
  const reason = parseEventReason(form.get("reason"));
  if (operation === "publish" || operation === "cancel" || operation === "reschedule") {
    if (form.get("confirmed") !== "yes") return null;
  }
  if (operation === "publish" || operation === "withdraw") return { operation, version: version! };
  if (operation === "decline" || operation === "request_change" || operation === "cancel") {
    return reason ? { operation, version: version!, reason } : null;
  }

  const startsAt = proposalMinute(form.get("startsAt"),timeZone);
  const endRaw = form.get("endsAt"), endsAt = endRaw === "" ? null : proposalMinute(endRaw,timeZone);
  if (!startsAt || (endRaw !== "" && !endsAt) || (endsAt && endsAt <= startsAt)) return null;
  if (operation === "reschedule") return reason ? { operation, version: version!, reason, startsAt, endsAt } : null;

  const campusId = form.get("campus"), category = proposalCategory(form.get("category"));
  const custom = form.get("customCategory");
  const customCategory = typeof custom === "string" && custom.trim().length > 0 && custom.trim().length <= 48 ?
    custom.trim() : null;
  if (!isUuid(campusId) || !category || !(category === "other" ? customCategory : custom === "")) return null;
  const rsvpEnabled = form.get("rsvpEnabled");
  if (rsvpEnabled !== null && rsvpEnabled !== "yes") return null;
  const draft = parseOrdinaryEventDraft({
    title: form.get("title"), description: form.get("description"), venue: form.get("venue"), campusId, startsAt, endsAt,
    organiserId: null, visibility: "MEMBERS", audienceMode: "entire_tenant", rsvpEnabled: rsvpEnabled === "yes",
    audience: { mode: "entire_tenant", groups: [] },
  }, false);
  if (!draft) return null;
  const fields = { draft, category, customCategory };
  if (operation === "submit") return { operation, fields };
  return operation === "edit" && reason ? { operation, version: version!, fields, reason } : null;
}
