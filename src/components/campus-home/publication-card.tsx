import { Icon } from "@/components/ui/icon";
import Link from "next/link";
import { NavigationPendingHint } from "@/components/ui/navigation-pending-hint";

import type { CampusHomePublicationCard } from "@/application/content/campus-home";
import { publicationCardHref } from "./campus-updates-browse";

import {
  campusHomeContent,
  formatPublicationTimeLabel,
} from "./campus-home-content";

export function PublicationCard({
  tenantSlug,
  tenantTimezone,
  publication,
  returnCursor,
  browseUpdates = false,
  publicationQuery = "",
}: Readonly<{
  tenantSlug: string;
  tenantTimezone: string;
  publication: CampusHomePublicationCard;
  returnCursor?: string;
  browseUpdates?: boolean;
  publicationQuery?: string;
}>) {
  const priority = publication.priority === "priority";
  const publicationTypeId = `publication-type-${publication.id}`;
  const detailHref = publicationCardHref(tenantSlug, publication.id, returnCursor, browseUpdates, publicationQuery);

  return (
    <article data-priority={publication.priority} data-kind={publication.type}
      className={
        "rounded-2xl border bg-white p-5 shadow-sm motion-safe:transition-shadow hover:shadow-md sm:p-6 " +
        (priority
          ? "border-amber-300 ring-1 ring-amber-100"
          : "border-slate-200")
      }
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs font-semibold uppercase tracking-[0.12em] text-slate-600">
        <Icon name={publication.type} /><span id={publicationTypeId}>
          {campusHomeContent.publicationTypes[publication.type]}
        </span>
        {priority ? (
          <span
            id={`publication-priority-${publication.id}`}
            className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-950"
          >
            {campusHomeContent.priority}
          </span>
        ) : null}
      </div>
      <h3 className="mt-3 text-xl font-semibold tracking-tight text-slate-950">
        <Link prefetch={false}
          aria-describedby={publicationTypeId}
          aria-labelledby={`publication-title-${publication.id}${priority ? ` publication-priority-${publication.id}` : ""} publication-office-${publication.id} publication-time-${publication.id}`}
          className="inline-flex min-h-11 min-w-11 max-w-full items-center rounded-sm wrap-anywhere underline decoration-slate-500 underline-offset-4 hover:decoration-slate-950 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
          href={detailHref}
        >
          <span id={`publication-title-${publication.id}`}>
            {publication.title}
          </span>
        <NavigationPendingHint /></Link>
      </h3>
      <p className="mt-3 text-base leading-7 text-slate-700 wrap-anywhere">
        {publication.excerpt}
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
        <span
          className="wrap-anywhere"
          id={`publication-office-${publication.id}`}
        >
          {publication.authorOfficeLabel}
        </span>
        <span aria-hidden="true">·</span>
        <time
          dateTime={publication.publishedAt.toISOString()}
          id={`publication-time-${publication.id}`}
        >
          {formatPublicationTimeLabel(
            publication.publishedAtLabel,
            publication.publishedAt,
            tenantTimezone,
          )}
        </time>
      </div>
    </article>
  );
}
