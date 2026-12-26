/** Display-only browse mode and matching over the existing authorized card page. */
export function browseCampusUpdates(value: unknown): boolean {
  return value === "updates";
}

export const CAMPUS_UPDATES_QUERY_LIMIT = 80;

export function normalizeCampusUpdatesQuery(value: unknown): string {
  return typeof value === "string" ? Array.from(value.trim()).slice(0, CAMPUS_UPDATES_QUERY_LIMIT).join("") : "";
}

type VisibleCampusCard = Readonly<{ title: string; authorOfficeLabel: string; excerpt: string }>;

export function filterCampusUpdateCards<T extends VisibleCampusCard>(cards: readonly T[], value: unknown): readonly T[] {
  const query = normalizeCampusUpdatesQuery(value).toLowerCase();
  return query ? cards.filter(card => [card.title, card.authorOfficeLabel, card.excerpt].some(text => text.toLowerCase().includes(query))) : cards;
}

export function campusUpdatesHref(tenantSlug: string, cursor?: string, browse = false, search = ""): string {
  const query = browse ? normalizeCampusUpdatesQuery(search) : "";
  return "/?tenant=" + encodeURIComponent(tenantSlug) +
    (cursor ? "&cursor=" + encodeURIComponent(cursor) : "") +
    (browse ? "&view=updates" : "") + (query ? "&q=" + encodeURIComponent(query) : "");
}

export function publicationCardHref(tenantSlug: string, publicationId: string, cursor?: string, browse = false, search = ""): string {
  const query = browse ? normalizeCampusUpdatesQuery(search) : "";
  return "/publications/" + encodeURIComponent(publicationId) + "?tenant=" + encodeURIComponent(tenantSlug) +
    (cursor ? "&fromCursor=" + encodeURIComponent(cursor) : "") +
    (browse ? "&fromView=updates" : "") + (query ? "&fromQ=" + encodeURIComponent(query) : "");
}
