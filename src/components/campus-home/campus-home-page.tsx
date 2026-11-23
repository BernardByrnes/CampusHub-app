import Link from "next/link";

import type { CampusHomePublicationCard } from "@/application/content/campus-home";
import { signOutAction } from "@/server/auth/actions";

import { campusHomeContent } from "./campus-home-content";
import { PublicationFeed } from "./publication-feed";

export function CampusHomePage({
  tenantSlug,
  tenantDisplayName,
  items,
  nextCursor,
}: Readonly<{
  tenantSlug: string;
  tenantDisplayName: string;
  items: readonly CampusHomePublicationCard[];
  nextCursor: string | null;
}>) {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10">
      <div className="mx-auto w-full max-w-3xl">
        <a
          className="sr-only rounded-sm bg-white px-5 py-3 text-sm font-semibold text-slate-950 underline underline-offset-4 focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:inline-flex focus:min-h-11 focus:min-w-11 focus:items-center focus:justify-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
          href="#campus-updates-heading"
        >
          {campusHomeContent.skipToCampusUpdates}
        </a>
        <header className="mb-10 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-600">
              CampusHub
            </p>
            <p className="mt-2 text-sm text-slate-600">{tenantDisplayName}</p>
          </div>
          <div className="flex items-center gap-4">
            <p className="text-sm font-medium text-slate-600">
              {campusHomeContent.studentHome}
            </p>
            <form action={signOutAction}>
              <button
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-slate-500 bg-white px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
                type="submit"
              >
                {campusHomeContent.signOut}
              </button>
            </form>
          </div>
        </header>

        <nav aria-label={campusHomeContent.navigation.accessibleName} className="mb-8 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
          <Link
            href={`/?tenant=${encodeURIComponent(tenantSlug)}`}
            aria-current="page"
            className="inline-flex min-h-11 min-w-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
          >
            {campusHomeContent.navigation.campusHome}
          </Link>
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
            href={"/events?tenant=" + encodeURIComponent(tenantSlug)}
            className="inline-flex min-h-11 min-w-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
          >
            {campusHomeContent.navigation.events}
          </Link>
        </nav>

        <div>
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-600">
            {campusHomeContent.campus.eyebrow}
          </p>
          <h1 className="mt-2 text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">
            {campusHomeContent.campus.heading}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-slate-700">
            {campusHomeContent.campus.introduction}
          </p>
        </div>

        <div className="mt-10">
          <PublicationFeed
            tenantSlug={tenantSlug}
            items={items}
            nextCursor={nextCursor}
          />
        </div>
      </div>
    </main>
  );
}
