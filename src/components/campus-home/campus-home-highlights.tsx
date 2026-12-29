import { Icon } from "@/components/ui/icon";
import Link from "next/link";
import { NavigationPendingHint } from "@/components/ui/navigation-pending-hint";

import { campusHomeContent, formatPublicationTimeLabel } from "./campus-home-content";

export type CampusHomeHighlight =
  | Readonly<{ kind: "event" | "opportunity"; id: string; title: string; at: Date }>
  | Readonly<{ kind: "fixture"; title: string; at: Date }>
  | Readonly<{ kind: "result"; title: string; homeScore: number; awayScore: number }>;

/** Only already authorized, bounded projections from the Home route. */
export function CampusHomeHighlights({
  items, tenantSlug, tenantTimezone,
}: Readonly<{
  items: readonly CampusHomeHighlight[];
  tenantSlug: string;
  tenantTimezone: string;
}>) {
  if (items.length === 0) return null;
  const copy = campusHomeContent.highlights;
  const query = "?tenant=" + encodeURIComponent(tenantSlug);
  function href(item: CampusHomeHighlight): string {
    if (item.kind === "event") return "/events/" + encodeURIComponent(item.id) + query;
    if (item.kind === "opportunity") return "/opportunities/" + encodeURIComponent(item.id) + query;
    return (item.kind === "fixture" ? "/sports/fixtures" : "/sports/results") + query;
  }
  function dateLabel(at: Date): string {
    const label = new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium", timeStyle: "short", timeZone: tenantTimezone,
    }).format(at);
    return formatPublicationTimeLabel(label, at, tenantTimezone);
  }
  return (
    <section className="mt-10" aria-labelledby="home-highlights-heading">
      <h2 className="cp-h2 scroll-mt-4 text-2xl font-semibold tracking-tight text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950" id="home-highlights-heading" tabIndex={-1}>
        {copy.heading}
      </h2>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item) => (
          <li data-kind={item.kind} className="min-w-0 rounded-xl border border-slate-200 bg-white px-5 py-4" key={item.kind}>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600"><Icon name={item.kind === "event" ? "events" : item.kind === "fixture" ? "fixtures" : item.kind === "result" ? "results" : "opportunities"} />{copy[item.kind]}</p>
            <h3 className="cp-h3 mt-1 text-base font-semibold text-slate-950">
              <Link prefetch={false} href={href(item)}
                className="inline-flex min-h-11 items-center rounded-sm wrap-anywhere underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950">
                {item.title}
              <NavigationPendingHint /></Link>
            </h3>
            {item.kind === "result" ? (
              <p className="mt-2 text-sm font-medium text-slate-700">{item.homeScore}–{item.awayScore}</p>
            ) : (
              <time className="cp-caption mt-2 block text-sm text-slate-700" dateTime={item.at.toISOString()}>{dateLabel(item.at)}</time>
            )}
              {/* Fixed local decorative tile; browser loads it only near the viewport. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="hub-highlight-art" src={item.kind==="event"?"/campus-static/campus-art-ticket.24a823765426fb03.webp":item.kind==="opportunity"?"/campus-static/campus-art-opportunity.7f281c8f9fefac45.webp":"/campus-static/campus-art-sports.f8f3340d2f79b866.webp"} width={252} height={252} alt="" aria-hidden="true" loading="lazy" decoding="async" />
          </li>
        ))}
      </ul>
    </section>
  );
}
