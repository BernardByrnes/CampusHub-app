import Link from "next/link";

import type { CampusHomePublicationCard } from "@/application/content/campus-home";

import { campusHomeContent } from "./campus-home-content";
import { PublicationCard } from "./publication-card";

export function PublicationFeed({
  tenantSlug,
  tenantTimezone,
  items,
  nextCursor,
  returnCursor,
}: Readonly<{
  tenantSlug: string;
  tenantTimezone: string;
  items: readonly CampusHomePublicationCard[];
  nextCursor: string | null;
  returnCursor?: string;
}>) {
  const emptyContinuationId =
    returnCursor !== undefined && items.length === 0
      ? "campus-home-empty-continuation"
      : undefined;

  return (
    <section aria-labelledby="campus-updates-heading">
      <div className="flex items-end justify-between gap-4">
        <div>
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
      </div>

      {items.length === 0 ? (
        <p
          className="mt-6 rounded-2xl border border-dashed border-slate-300 bg-white p-6 text-base leading-7 text-slate-700"
          id={emptyContinuationId}
          role={emptyContinuationId ? "status" : undefined}
        >
          {campusHomeContent.feed.empty}
        </p>
      ) : (
        <ul role="list" className="mt-6 grid gap-4" aria-label={campusHomeContent.feed.publicationsAccessibleName}>
          {items.map((publication) => (
            <li key={publication.id}>
              <PublicationCard
                tenantSlug={tenantSlug}
                tenantTimezone={tenantTimezone}
                publication={publication}
                returnCursor={returnCursor}
              />
            </li>
          ))}
        </ul>
      )}

      {nextCursor ? (
        <div className="mt-6">
          <Link
            className="inline-flex min-h-11 items-center rounded-full border border-slate-500 bg-white px-5 py-3 text-sm font-semibold text-slate-950 underline-offset-4 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
            aria-describedby={emptyContinuationId}
            href={"/?tenant=" + encodeURIComponent(tenantSlug) + "&cursor=" + encodeURIComponent(nextCursor)}
          >
            {campusHomeContent.feed.viewOlderUpdates}
          </Link>
        </div>
      ) : returnCursor !== undefined ? (
        <div className="mt-6">
          <Link
            className="inline-flex min-h-11 min-w-11 items-center rounded-full border border-slate-500 bg-white px-5 py-3 text-sm font-semibold text-slate-950 underline-offset-4 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
            aria-describedby={emptyContinuationId}
            href={"/?tenant=" + encodeURIComponent(tenantSlug)}
          >
            {campusHomeContent.viewLatestUpdates}
          </Link>
        </div>
      ) : null}
    </section>
  );
}
