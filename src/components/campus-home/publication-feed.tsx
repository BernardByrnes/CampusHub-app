import { Icon } from "@/components/ui/icon";
import Link from "next/link";
import { NavigationPendingHint } from "@/components/ui/navigation-pending-hint";

import type { CampusHomePublicationCard } from "@/application/content/campus-home";

import { campusHomeContent } from "./campus-home-content";
import { PublicationCard } from "./publication-card";
import { CAMPUS_UPDATES_QUERY_LIMIT, campusUpdatesHref, filterCampusUpdateCards, normalizeCampusUpdatesQuery } from "./campus-updates-browse";

export function PublicationFeed({
  tenantSlug,
  tenantTimezone,
  items,
  nextCursor,
  returnCursor,
  browseUpdates = false,
  publicationQuery = "",
}: Readonly<{
  tenantSlug: string;
  tenantTimezone: string;
  items: readonly CampusHomePublicationCard[];
  nextCursor: string | null;
  returnCursor?: string;
  browseUpdates?: boolean;
  publicationQuery?: string;
}>) {
  const emptyContinuationId =
    returnCursor !== undefined && items.length === 0
      ? "campus-home-empty-continuation"
      : undefined;
  const query = browseUpdates ? normalizeCampusUpdatesQuery(publicationQuery) : "";
  const shown = filterCampusUpdateCards(items, query);

  return (
    <section aria-labelledby="campus-updates-heading">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-slate-600">
            {campusHomeContent.feed.eyebrow}
          </p>
          <h2
            className="mt-2 text-2xl font-semibold tracking-tight text-slate-950"
            id="campus-updates-heading"
            tabIndex={-1}
          >
            {campusHomeContent.feed.heading}
          </h2>
        </div>
        {!browseUpdates && items.length > 0 && <Link prefetch={false} aria-label="Browse campus updates" href={campusUpdatesHref(tenantSlug, undefined, true)} className="inline-flex min-h-11 min-w-11 items-center rounded-md text-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">
          Browse <Icon name="arrow" />
        <NavigationPendingHint /></Link>}
      </div>

      {browseUpdates && <form key={JSON.stringify([returnCursor, query])} method="get" action="/" className="mt-5 min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-5">
        <input type="hidden" name="tenant" value={tenantSlug}/>
        <input type="hidden" name="view" value="updates"/>
        {returnCursor && <input type="hidden" name="cursor" value={returnCursor}/>}
        <label htmlFor="campus-updates-query" className="block font-semibold">Search updates on this page</label>
        <p id="campus-updates-search-help" className="mt-1 text-sm text-slate-600">Search titles, offices and excerpts in this page of updates. Older pages may contain more matches.</p>
        <input id="campus-updates-query" name="q" type="search" defaultValue={query} maxLength={CAMPUS_UPDATES_QUERY_LIMIT} aria-describedby="campus-updates-search-help"
          className="mt-3 block min-h-11 w-full min-w-0 rounded-md border border-slate-400 p-2 focus-visible:outline-2 focus-visible:outline-offset-4"/>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="submit" className="inline-flex min-h-11 min-w-11 items-center rounded-md bg-slate-900 px-4 py-2 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-4">Search</button>
          {query && <Link prefetch={false} href={campusUpdatesHref(tenantSlug, returnCursor, true)} className="inline-flex min-h-11 items-center rounded-md font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">Clear search<NavigationPendingHint /></Link>}
        </div>
      </form>}

      {browseUpdates && query && <p role="status" className="mt-4 text-sm text-slate-700">{shown.length} {shown.length === 1 ? "match" : "matches"} on this page</p>}

      {shown.length === 0 ? (
        <p
          className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-base leading-7 text-slate-700"
          id={emptyContinuationId}
          role={emptyContinuationId ? "status" : undefined}
        >
          {items.length > 0 && query ? "No updates on this page match your search." : campusHomeContent.feed.empty}
        </p>
      ) : (
        <ul role="list" className="mt-6 grid gap-4" aria-label={campusHomeContent.feed.publicationsAccessibleName}>
          {shown.map((publication) => (
            <li key={publication.id}>
              <PublicationCard
                tenantSlug={tenantSlug}
                tenantTimezone={tenantTimezone}
                publication={publication}
                returnCursor={returnCursor}
                browseUpdates={browseUpdates}
                publicationQuery={query}
              />
            </li>
          ))}
        </ul>
      )}

      {nextCursor ? (
        <div className="mt-6">
          <Link prefetch={false}
            className="inline-flex min-h-11 items-center rounded-full border border-slate-500 bg-white px-5 py-3 text-sm font-semibold text-slate-950 underline-offset-4 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
            aria-describedby={emptyContinuationId}
            href={campusUpdatesHref(tenantSlug, nextCursor, browseUpdates, query)}
          >
            {campusHomeContent.feed.viewOlderUpdates}
          <NavigationPendingHint /></Link>
        </div>
      ) : returnCursor !== undefined ? (
        <div className="mt-6">
          <Link prefetch={false}
            className="inline-flex min-h-11 min-w-11 items-center rounded-full border border-slate-500 bg-white px-5 py-3 text-sm font-semibold text-slate-950 underline-offset-4 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
            aria-describedby={emptyContinuationId}
            href={campusUpdatesHref(tenantSlug, undefined, browseUpdates, query)}
          >
            {campusHomeContent.viewLatestUpdates}
          <NavigationPendingHint /></Link>
        </div>
      ) : null}
    </section>
  );
}
