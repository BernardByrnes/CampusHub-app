import Link from "next/link";

import type { CampusHomePublicationCard } from "@/application/content/campus-home";

import { campusHomeContent } from "./campus-home-content";

export function PublicationCard({
  tenantSlug,
  publication,
}: Readonly<{ tenantSlug: string; publication: CampusHomePublicationCard }>) {
  const priority = publication.priority === "priority";

  return (
    <article
      className={
        "rounded-2xl border bg-white p-5 shadow-sm motion-safe:transition-shadow hover:shadow-md sm:p-6 " +
        (priority
          ? "border-amber-300 ring-1 ring-amber-100"
          : "border-slate-200")
      }
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs font-semibold uppercase tracking-[0.12em] text-slate-600">
        <span>{campusHomeContent.publicationTypes[publication.type]}</span>
        {priority ? (
          <span className="rounded-full bg-amber-100 px-2.5 py-1 text-amber-950">
            {campusHomeContent.priority}
          </span>
        ) : null}
      </div>
      <h3 className="mt-3 text-xl font-semibold tracking-tight text-slate-950">
        <Link
          className="inline-flex min-h-11 min-w-11 max-w-full items-center rounded-sm wrap-anywhere underline decoration-slate-300 underline-offset-4 hover:decoration-slate-950 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
          href={"/publications/" + encodeURIComponent(publication.id) + "?tenant=" + encodeURIComponent(tenantSlug)}
        >
          {publication.title}
        </Link>
      </h3>
      <p className="mt-3 text-base leading-7 text-slate-700 wrap-anywhere">
        {publication.excerpt}
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
        <span>{publication.authorOfficeLabel}</span>
        <span aria-hidden="true">·</span>
        <time dateTime={publication.publishedAt.toISOString()}>
          {publication.publishedAtLabel}
        </time>
      </div>
    </article>
  );
}
