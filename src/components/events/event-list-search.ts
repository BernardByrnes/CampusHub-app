import {isUuid} from "@/domain/identifiers/uuid";
export const EVENT_SEARCH_LIMIT = 80;
export function parseEventListCursor(value:unknown):{valid:true;afterId:string|null}|{valid:false}{
  return value===undefined?{valid:true,afterId:null}:typeof value==="string"&&isUuid(value)?{valid:true,afterId:value}:{valid:false};
}
export type EventListView = "upcoming" | "week" | "month" | "past" | "responses";

/** Closed calendar display hint; never a read-scope or persistence input. */
export function normalizeEventMonth(value: unknown): string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : "";
}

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

export function eventListHref(tenantSlug: string, view: EventListView, query = "", month = "", afterId?:string|null,beforeId?:string|null): string {
  const keyword = normalizeEventListSearch(query);
  return "/events?tenant=" + encodeURIComponent(tenantSlug) +
    (view === "upcoming" ? "" : "&view=" + view) +
    (view === "month" && normalizeEventMonth(month) ? "&month=" + month : "") +
    (keyword ? "&q=" + encodeURIComponent(keyword) : "")+
    ((view==="upcoming"||view==="past")&&typeof afterId==="string"&&isUuid(afterId)&&!beforeId?"&after="+encodeURIComponent(afterId):"")+
    ((view==="upcoming"||view==="past")&&typeof beforeId==="string"&&isUuid(beforeId)&&!afterId?"&before="+encodeURIComponent(beforeId):"");
}
