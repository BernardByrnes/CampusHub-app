/** Literal term for bounded authenticated Upcoming/Past Event search.
 * Undefined or whitespace means ordinary browsing; malformed text is invalid.
 * Search is never authority and never includes description or hidden metadata.
 */
export const EVENT_DISCOVER_SEARCH_LIMIT = 80;

export function normalizeDiscoverEventSearch(value: unknown): string | null {
  if (value === undefined) return "";
  // PostgreSQL text excludes NUL; reject unpaired UTF-16 surrogates too,
  // rather than replacing malformed input with a different search.
  if (typeof value !== "string" || /[\u0000\uD800-\uDFFF]/u.test(value)) return null;
  return Array.from(value.trim().normalize("NFC").toLowerCase().normalize("NFC"))
    .slice(0, EVENT_DISCOVER_SEARCH_LIMIT).join("").trim();
}

export function matchesDiscoverEventSearch(
  event: Readonly<{title:string;venue:string;organiserName:string|null}>,
  normalizedSearch: string,
): boolean {
  return !normalizedSearch || [event.title,event.venue,event.organiserName ?? ""].some(value =>
    value.normalize("NFC").toLowerCase().normalize("NFC").includes(normalizedSearch));
}
