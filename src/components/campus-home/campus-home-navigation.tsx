import Link from "next/link";

import { campusHomeContent } from "./campus-home-content";

export function CampusHomeNavigation({
  tenantSlug,
  omitCampusHomeLink = false,
  isCampusHomeLinkCurrent = true,
}: Readonly<{
  tenantSlug: string;
  omitCampusHomeLink?: boolean;
  isCampusHomeLinkCurrent?: boolean;
}>) {
  return (
    <nav
      aria-label={campusHomeContent.navigation.accessibleName}
      className="mb-8 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold"
    >
      {omitCampusHomeLink ? null : (
        <Link
          href={`/?tenant=${encodeURIComponent(tenantSlug)}`}
          aria-current={isCampusHomeLinkCurrent ? "page" : undefined}
          className="inline-flex min-h-11 min-w-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
        >
          {campusHomeContent.navigation.campusHome}
        </Link>
      )}
      <Link
        href={`/sports/fixtures?tenant=${encodeURIComponent(tenantSlug)}`}
        className="inline-flex min-h-11 min-w-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
      >
        {campusHomeContent.navigation.fixtures}
      </Link>
      <Link
        href={`/sports/results?tenant=${encodeURIComponent(tenantSlug)}`}
        className="inline-flex min-h-11 min-w-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
      >
        {campusHomeContent.navigation.results}
      </Link>
      <Link
        href={`/events?tenant=${encodeURIComponent(tenantSlug)}`}
        className="inline-flex min-h-11 min-w-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
      >
        {campusHomeContent.navigation.events}
      </Link>
      <Link
        href={`/opportunities?tenant=${encodeURIComponent(tenantSlug)}`}
        className="inline-flex min-h-11 min-w-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
      >
        {campusHomeContent.navigation.opportunities}
      </Link>
    </nav>
  );
}
