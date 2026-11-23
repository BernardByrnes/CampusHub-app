import Link from "next/link";

import type {
  StudentResultHistoryItem,
  StudentResultItem,
} from "@/application/sports/list-results";

import { studentSportsContent } from "./student-sports-content";

function scoreLabel(homeScore: number, awayScore: number): string {
  return `${homeScore} – ${awayScore}`;
}

export function StudentSportsReadRetryState({
  surface,
}: Readonly<{
  surface: "Fixtures" | "Results" | "Correction history";
}>) {
  return (
    <main
      aria-labelledby="sports-read-retry-title"
      className="mx-auto flex min-h-screen w-full max-w-3xl flex-col justify-center gap-6 px-6 py-16"
    >
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-600">
        {studentSportsContent.brandLabel}
      </p>
      <h1
        id="sports-read-retry-title"
        className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl"
      >
        {studentSportsContent.retry.heading(surface)}
      </h1>
      <p className="max-w-xl text-base leading-7 text-slate-700">
        {studentSportsContent.retry.message}
      </p>
      <a
        href=""
        className="inline-flex min-h-11 w-fit items-center rounded-full border border-slate-500 px-5 py-3 text-sm font-semibold text-slate-950 underline-offset-4 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
      >
        {studentSportsContent.retry.tryAgain}
      </a>
    </main>
  );
}

export function StudentResultsPage({
  tenantSlug,
  tenantDisplayName,
  tenantTimezone,
  items,
  selectedSport,
  selectedCompetition,
  selectedTeam,
}: Readonly<{
  tenantSlug: string;
  tenantDisplayName: string;
  tenantTimezone: string;
  items: readonly StudentResultItem[];
  selectedSport?: string;
  selectedCompetition?: string;
  selectedTeam?: string;
}>) {
  return (
    <main aria-labelledby="results-title" className="min-h-screen bg-slate-50 px-4 py-8 text-slate-950 sm:px-6">
      <div className="mx-auto w-full max-w-5xl">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-600">{studentSportsContent.brandLabel}</p>
        <h1 id="results-title" className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">{studentSportsContent.results.heading}</h1>
        <p className="mt-2 text-sm text-slate-600">{studentSportsContent.universityAndTimezoneLabel(tenantDisplayName, tenantTimezone)}</p>
        <p className="mt-4 max-w-2xl text-base leading-7 text-slate-700">{studentSportsContent.results.introduction}</p>
        <nav aria-label={studentSportsContent.navigation.accessibleName} className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
          <Link href={`/?tenant=${encodeURIComponent(tenantSlug)}`} className="inline-flex min-h-11 min-w-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{studentSportsContent.navigation.campusHome}</Link>
          <Link href={`/sports/fixtures?tenant=${encodeURIComponent(tenantSlug)}`} className="inline-flex min-h-11 min-w-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{studentSportsContent.navigation.fixtures}</Link>
        </nav>
        <form method="get" className="mt-6 grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-3">
          <input type="hidden" name="tenant" value={tenantSlug} />
          <label className="text-sm font-medium">{studentSportsContent.filters.sport}<input name="sport" defaultValue={selectedSport ?? ""} className="mt-2 block min-h-11 w-full rounded-lg border border-slate-500 p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950" /></label>
          <label className="text-sm font-medium">{studentSportsContent.filters.competition}<input name="competition" defaultValue={selectedCompetition ?? ""} className="mt-2 block min-h-11 w-full rounded-lg border border-slate-500 p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950" /></label>
          <label className="text-sm font-medium">{studentSportsContent.filters.team}<input name="team" defaultValue={selectedTeam ?? ""} className="mt-2 block min-h-11 w-full rounded-lg border border-slate-500 p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950" /></label>
          <div className="flex flex-wrap items-center gap-4 sm:col-span-3">
            <button type="submit" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950">{studentSportsContent.filters.apply}</button>
            <Link href={`/sports/results?tenant=${encodeURIComponent(tenantSlug)}`} className="inline-flex min-h-11 min-w-11 items-center text-sm font-semibold text-slate-900 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{studentSportsContent.filters.clear}</Link>
          </div>
        </form>
        <section aria-label={studentSportsContent.results.listAccessibleName} className="mt-6 grid gap-4">
          {items.length === 0 ? <p className="rounded-2xl border border-slate-200 bg-white p-6 text-slate-700">{studentSportsContent.results.empty}</p> : items.map((item) => (
            <article key={item.resultId} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="text-sm font-medium text-slate-600">{item.sportName} · {item.competitionName} · {item.campusLabel}</p>
              <h2 className="mt-3 text-xl font-semibold wrap-anywhere">{item.homeTeamName} <span aria-hidden="true" className="text-slate-500">{studentSportsContent.fixtures.matchupVisible}</span><span className="sr-only">{studentSportsContent.fixtures.matchupAccessible}</span> {item.awayTeamName}</h2>
              <p className="mt-3 text-3xl font-semibold tracking-tight">
                <span aria-hidden="true">
                  {scoreLabel(item.homeScore, item.awayScore)}
                </span>
                <span className="sr-only">
                  {studentSportsContent.results.finalScoreAccessibleName(
                    item.homeScore,
                    item.awayScore,
                  )}
                </span>
              </p>
              <p className="mt-2 text-sm text-slate-700">
                {studentSportsContent.results.revisionSummary(item.revisionNumber)}
                {item.corrected ? (
                  <>
                    {studentSportsContent.results.correctedSuffix}
                    {item.correctedAt !== null ? (
                      <time dateTime={item.correctedAt.toISOString()}>
                        {item.correctedAt.toLocaleDateString("en-GB", {
                          timeZone: tenantTimezone,
                          dateStyle: "medium",
                        })}
                      </time>
                    ) : null}
                  </>
                ) : null}
              </p>
              <p className="mt-2 text-sm text-slate-600 wrap-anywhere"><time dateTime={item.startsAt.toISOString()}>{item.startsAt.toLocaleString("en-GB", { timeZone: tenantTimezone, dateStyle: "medium", timeStyle: "short" })}</time> · {item.venue}</p>
              <Link
                href={`/sports/results/${encodeURIComponent(item.resultId)}/history?tenant=${encodeURIComponent(tenantSlug)}`}
                aria-label={studentSportsContent.results.viewCorrectionHistoryAccessibleName(item.homeTeamName, item.awayTeamName, item.startsAt.toLocaleString("en-GB", { timeZone: tenantTimezone, dateStyle: "medium", timeStyle: "short" }))}
                className="mt-4 inline-flex min-h-11 min-w-11 items-center rounded-sm px-2 py-2 text-sm font-semibold text-slate-900 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
              >
                {studentSportsContent.results.viewCorrectionHistory}
              </Link>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}

export function StudentResultHistoryPage({
  tenantSlug,
  tenantDisplayName,
  tenantTimezone,
  resultId,
  resultLabel,
  history,
  hasEarlier,
  hasLatest,
  invalidBoundary = false,
}: Readonly<{
  tenantSlug: string;
  tenantDisplayName: string;
  tenantTimezone: string;
  resultId: string;
  resultLabel: string;
  history: readonly StudentResultHistoryItem[];
  hasEarlier: boolean;
  hasLatest: boolean;
  invalidBoundary?: boolean;
}>) {
  const latestHref = `/sports/results/${encodeURIComponent(resultId)}/history?tenant=${encodeURIComponent(tenantSlug)}`;
  const oldestRevisionNumber = history[0]?.revisionNumber;
  const earlierHref =
    hasEarlier && oldestRevisionNumber !== undefined
      ? `${latestHref}&before=${oldestRevisionNumber}`
      : null;

  return (
    <main aria-labelledby="result-history-title" className="min-h-screen bg-slate-50 px-4 py-8 text-slate-950 sm:px-6">
      <div className="mx-auto w-full max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-600">{studentSportsContent.brandLabel}</p>
        <h1 id="result-history-title" className="mt-3 text-3xl font-semibold tracking-tight">{studentSportsContent.results.historyHeading}</h1>
        <p className="mt-2 text-sm text-slate-600">{studentSportsContent.universityAndTimezoneLabel(tenantDisplayName, tenantTimezone)}</p>
        <p className="mt-3 text-base text-slate-700 wrap-anywhere">{resultLabel}</p>
        <nav aria-label={studentSportsContent.navigation.accessibleName} className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
          <Link href={`/?tenant=${encodeURIComponent(tenantSlug)}`} className="inline-flex min-h-11 min-w-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{studentSportsContent.navigation.campusHome}</Link>
          <Link href={`/sports/fixtures?tenant=${encodeURIComponent(tenantSlug)}`} className="inline-flex min-h-11 min-w-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{studentSportsContent.navigation.fixtures}</Link>
          <Link href={`/sports/results?tenant=${encodeURIComponent(tenantSlug)}`} className="inline-flex min-h-11 min-w-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{studentSportsContent.navigation.results}</Link>
        </nav>
        <ol aria-label={studentSportsContent.results.historyAccessibleName} className="mt-6 grid gap-4">
          {history.map((revision) => (
            <li key={revision.revisionNumber} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <p className="font-semibold">{studentSportsContent.results.historyRevisionLabel(revision.revisionNumber, scoreLabel(revision.homeScore, revision.awayScore))}</p>
              <time className="mt-2 block text-sm text-slate-600" dateTime={revision.createdAt.toISOString()}>{revision.createdAt.toLocaleString("en-GB", { timeZone: tenantTimezone, dateStyle: "medium", timeStyle: "short" })}</time>
              {revision.correctionReason !== null ? <p className="mt-3 text-sm leading-6 text-slate-700 wrap-anywhere">{studentSportsContent.results.correctionReasonLabel(revision.correctionReason)}</p> : null}
            </li>
          ))}
        </ol>
        {history.length === 0 ? (
          <p role="status" className="mt-6 text-sm text-slate-700">
            {invalidBoundary
              ? studentSportsContent.results.invalidHistoryBoundary
              : hasLatest
                ? studentSportsContent.results.emptyEarlierHistory
                : studentSportsContent.results.emptyHistory}
          </p>
        ) : null}
        {hasLatest || earlierHref !== null ? (
          <nav
            aria-label={studentSportsContent.results.historyPaginationAccessibleName}
            className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold"
          >
            {hasLatest ? (
              <Link
                href={latestHref}
                className="inline-flex min-h-11 min-w-11 items-center rounded-sm px-2 py-2 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
              >
                {studentSportsContent.results.latestRevisions}
              </Link>
            ) : null}
            {earlierHref !== null ? (
              <Link
                href={earlierHref}
                className="inline-flex min-h-11 min-w-11 items-center rounded-sm px-2 py-2 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
              >
                {studentSportsContent.results.earlierRevisions}
              </Link>
            ) : null}
          </nav>
        ) : null}
      </div>
    </main>
  );
}

export function PublisherResultsManagementPage() {
  return (
    <main aria-labelledby="publisher-results-title" className="min-h-screen bg-slate-50 px-4 py-8 text-slate-950 sm:px-6">
      <div className="mx-auto w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-600">CampusHub · Publisher</p>
        <h1 id="publisher-results-title" className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Result management</h1>
        <p className="mt-4 text-base leading-7 text-slate-700">Result controls will be available when a server-produced trusted Publisher context is available.</p>
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">This page does not accept identity, Tenant, capability, Result, or score values from the browser. No management action is available without the trusted context seam.</p>
      </div>
    </main>
  );
}
