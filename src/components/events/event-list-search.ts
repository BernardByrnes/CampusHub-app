export const EVENT_SEARCH_LIMIT = 80;
export type EventListView = "upcoming" | "week" | "past";

/** A bounded plain display hint; never an authorization or database search input. */
export function normalizeEventListSearch(value: unknown): string {
  if (typeof value !== "string") return "";
  return Array.from(value.trim().normalize("NFC")).slice(0, EVENT_SEARCH_LIMIT).join("").trim();
}

/** Search only fields already rendered in the bounded canonical list. */
export function matchListedEvents<T extends { title: string; venue: string; organiserName: string | null }>(
  items: readonly T[], query: string,
): readonly T[] {
  const keyword = normalizeEventListSearch(query).toLowerCase();
  if (!keyword) return items;
  return items.filter(({title,venue,organiserName}) =>
    [title,venue,organiserName ?? ""].some(value => value.normalize("NFC").toLowerCase().includes(keyword)));
}

export function eventListHref(tenantSlug: string, view: EventListView, query = ""): string {
  const keyword = normalizeEventListSearch(query);
  return "/events?tenant=" + encodeURIComponent(tenantSlug) +
    (view === "upcoming" ? "" : "&view=" + view) +
    (keyword ? "&q=" + encodeURIComponent(keyword) : "");
}
