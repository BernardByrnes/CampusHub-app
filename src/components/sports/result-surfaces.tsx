import { ThemeSwitch } from "@/components/ui/theme-switch";
import Link from "next/link";
import { StudentSessionActions } from "@/components/auth/student-session-actions";
import { CampusHomeNavigation } from "@/components/campus-home/campus-home-navigation";

import { SPORTS_NAME_MAX_LENGTH } from "@/domain/sports/sports";
import { isUuid } from "@/domain/identifiers/uuid";
import { teamScoreSummary } from "./team-score-summary";
import { CampusHomeUnavailableState } from "@/components/campus-home/home-states";

import type {
  StudentResultHistoryItem,
  StudentResultItem,
} from "@/application/sports/list-results";

import {
  createStudentSportsDateTimeFormatter,
  studentSportsContent,
} from "./student-sports-content";

export function StudentSportsUnavailableState({
  surface,
}: Readonly<{
  surface: "Fixtures" | "Results" | "Correction history";
}>) {
  return (
    <CampusHomeUnavailableState
      surfaceLabel={studentSportsContent.brandLabel}
      heading={studentSportsContent.unavailable.heading(surface)}
      message={studentSportsContent.unavailable.message}
      actionLabel={studentSportsContent.retry.backToCampusHome}
    />
  );
}

/** The existing fixture reader reauthorizes its selected campus and filters.
 * Links carry only the already displayed team/sport/competition names. */
function scheduledFixturesHref(tenantSlug: string, result: StudentResultItem, teamName: string): string {
  const params = new URLSearchParams({
    tenant: tenantSlug, sport: result.sportName, competition: result.competitionName,
    team: teamName, state: "scheduled",
  });
  return "/sports/fixtures?" + params.toString();
}

function scoreLabel(homeScore: number, awayScore: number): string {
  return `${homeScore} – ${awayScore}`;
}

type StudentResultReturnFilters = Readonly<{
  sport?: string;
  competition?: string;
  team?: string;
  teamId?: string;
}>;

function studentResultsSearchParams(
  tenantSlug: string,
  filters: StudentResultReturnFilters,
): URLSearchParams {
  const search = new URLSearchParams({ tenant: tenantSlug });
  const normalizedFilters = [
    ["sport", filters.sport],
    ["competition", filters.competition],
    ["team", filters.team],
  ] as const;
  for (const [key, value] of normalizedFilters) {
    const normalized = value?.trim();
    if (normalized) search.set(key, normalized);
  }
  if (isUuid(filters.teamId)) search.set("teamId", filters.teamId);
  return search;
}

function studentResultsHref({
  tenantSlug,
  sport,
  competition,
  team,
  teamId,
  cursor,
}: Readonly<{
  tenantSlug: string;
  sport?: string;
  competition?: string;
  team?: string;
  teamId?: string;
  cursor?: string;
}>): string {
  const search = studentResultsSearchParams(tenantSlug, {
    sport,
    competition,
    team,
    teamId,
  });
  if (cursor !== undefined) search.set("cursor", cursor);
  return `/sports/results?${search.toString()}`;
}

function studentResultHistoryHref({
  tenantSlug,
  resultId,
  filters,
  returnCursor,
  before,
}: Readonly<{
  tenantSlug: string;
  resultId: string;
  filters: StudentResultReturnFilters;
  returnCursor?: string;
  before?: number;
}>): string {
  const search = studentResultsSearchParams(tenantSlug, filters);
  if (returnCursor !== undefined) search.set("fromCursor", returnCursor);
  if (before !== undefined) search.set("before", String(before));
  return `/sports/results/${encodeURIComponent(resultId)}/history?${search.toString()}`;
}

export function StudentSportsReadRetryState({
  surface,
  returnToResultsTenantSlug,
}: Readonly<{
  surface: "Fixtures" | "Results" | "Correction history";
  returnToResultsTenantSlug?: string;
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
      <div className="flex flex-wrap gap-4">
        <a
          href=""
          className="inline-flex min-h-11 w-fit items-center rounded-full border border-slate-500 px-5 py-3 text-sm font-semibold text-slate-950 underline-offset-4 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
        >
          {studentSportsContent.retry.tryAgain}
        </a>
        <Link
          href="/"
          className="inline-flex min-h-11 min-w-11 items-center rounded-sm px-2 text-sm font-semibold text-slate-950 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
        >
          {studentSportsContent.retry.backToCampusHome}
        </Link>
        {returnToResultsTenantSlug !== undefined ? (
          <Link
            href={studentResultsHref({ tenantSlug: returnToResultsTenantSlug })}
            className="inline-flex min-h-11 min-w-11 items-center rounded-sm px-2 text-sm font-semibold text-slate-950 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
          >
            {studentSportsContent.navigation.results}
          </Link>
        ) : null}
      </div>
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
  selectedTeamId,
  nextCursor,
  returnCursor,
  hasLatest = false,
  invalidPage = false,
  invalidRequest = false,
}: Readonly<{
  tenantSlug: string;
  tenantDisplayName: string;
  tenantTimezone: string;
  items: readonly StudentResultItem[];
  selectedSport?: string;
  selectedCompetition?: string;
  selectedTeam?: string;
  selectedTeamId?: string;
  nextCursor?: string;
  returnCursor?: string;
  hasLatest?: boolean;
  invalidPage?: boolean;
  invalidRequest?: boolean;
}>) {
  const focusedTeamId=isUuid(selectedTeamId)?selectedTeamId.toLowerCase():undefined;
  const summary=!invalidPage&&!invalidRequest&&focusedTeamId?teamScoreSummary(items,focusedTeamId):null;
  const resultStartFormatter =
    createStudentSportsDateTimeFormatter(tenantTimezone);
  const itemsWithStartLabel = items.map((item) => ({
    item,
    startLabel: resultStartFormatter.format(item.startsAt),
  }));
  const latestHref = studentResultsHref({
    tenantSlug,
    sport: selectedSport,
    competition: selectedCompetition,
    team: selectedTeam,
    teamId: focusedTeamId,
  });
  const nextHref = nextCursor === undefined
    ? null
    : studentResultsHref({
        tenantSlug,
        sport: selectedSport,
        competition: selectedCompetition,
        team: selectedTeam,
        teamId: focusedTeamId,
        cursor: nextCursor,
      });
  const hasActiveFilters = Boolean(
    selectedSport || selectedCompetition || selectedTeam || focusedTeamId,
  );

  const filterDescription = invalidRequest
    ? "results-filter-error results-filter-help"
    : "results-filter-help";
  const pageErrorId = invalidPage && !invalidRequest ? "results-page-error" : undefined;
  const emptyContinuationMessageId =
    hasLatest && items.length === 0 && !invalidPage && !invalidRequest
      ? "results-empty-continuation"
      : undefined;
  const filterFormKey = JSON.stringify([
    tenantSlug,
    selectedSport,
    selectedCompetition,
    selectedTeam,
    focusedTeamId,
    returnCursor,
    hasLatest,
    invalidPage,
    invalidRequest,
  ]);

  return (
    <main aria-labelledby="results-title" className="min-h-screen bg-slate-50 px-4 py-8 text-slate-950 sm:px-6">
      <div className="mx-auto w-full max-w-5xl">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-600">{studentSportsContent.brandLabel}</p>
        <ThemeSwitch />
        <h1 id="results-title" className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">{studentSportsContent.results.heading}</h1>
        <p className="mt-2 text-sm text-slate-600 wrap-anywhere">{studentSportsContent.universityAndTimezoneLabel(tenantDisplayName, tenantTimezone)}</p>
        <p className="mt-4 max-w-2xl text-base leading-7 text-slate-700">{studentSportsContent.results.introduction}</p>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <CampusHomeNavigation tenantSlug={tenantSlug} currentPage="results" compact />
          <div className="flex flex-wrap items-center gap-3"><StudentSessionActions /></div>
        </div>
        <form key={filterFormKey} method="get" className="mt-6 grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-3">
          <input type="hidden" name="tenant" value={tenantSlug} />
          <p id="results-filter-help" className="text-sm text-slate-700 sm:col-span-3">{studentSportsContent.results.filterHelp}</p>
          <label className="text-sm font-medium">{studentSportsContent.filters.sport}<input name="sport" defaultValue={selectedSport ?? ""} maxLength={SPORTS_NAME_MAX_LENGTH} autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby={filterDescription} className="mt-2 block min-h-11 w-full rounded-lg border border-slate-500 p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950" /></label>
          <label className="text-sm font-medium">{studentSportsContent.filters.competition}<input name="competition" defaultValue={selectedCompetition ?? ""} maxLength={SPORTS_NAME_MAX_LENGTH} autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby={filterDescription} className="mt-2 block min-h-11 w-full rounded-lg border border-slate-500 p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950" /></label>
          {focusedTeamId?<div className="min-w-0 rounded-lg border border-slate-200 p-3 text-sm">
            <p className="font-medium">Team view</p><p className="mt-1 wrap-anywhere">{summary?.teamName??"Selected team filter"}</p>
            <input type="hidden" name="teamId" value={focusedTeamId}/>{selectedTeam&&<input type="hidden" name="team" value={selectedTeam}/>}
          </div>:(<label className="text-sm font-medium">{studentSportsContent.filters.team}<input name="team" defaultValue={selectedTeam ?? ""} maxLength={SPORTS_NAME_MAX_LENGTH} autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-describedby={filterDescription} className="mt-2 block min-h-11 w-full rounded-lg border border-slate-500 p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950" /></label>)}
          <div className="flex flex-wrap items-center gap-4 sm:col-span-3">
            <button type="submit" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950">{studentSportsContent.filters.apply}</button>
            <a href={`/sports/results?tenant=${encodeURIComponent(tenantSlug)}`} className="inline-flex min-h-11 min-w-11 items-center text-sm font-semibold text-slate-900 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{studentSportsContent.filters.clear}</a>
          </div>
        </form>
        {summary&&<section aria-labelledby="team-score-heading" className="mt-6 min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
          <h2 id="team-score-heading" className="text-xl font-semibold wrap-anywhere">Team results: {summary.teamName}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-700">Score comparison from {summary.sample.length} latest published or updated {summary.sample.length===1?"result":"results"} on this page. Not official standings or tournament points.</p>
          <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {([{label:"Higher score",count:summary.ahead},{label:"Level score",count:summary.tied},{label:"Lower score",count:summary.behind}]).map(x=><div key={x.label} className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-3"><dt className="text-sm font-medium">{x.label}</dt><dd className="mt-1 text-2xl font-bold">{x.count}</dd></div>)}
          </dl>
          <ul aria-label="Latest recorded team scores" className="mt-3 flex min-w-0 flex-wrap gap-2">{summary.sample.map((sample,i)=><li key={i} className="min-w-0 rounded-lg border border-slate-200 px-3 py-2 text-sm wrap-anywhere"><span className="font-semibold">{sample.scored} – {sample.conceded}</span> vs {sample.opponent}</li>)}</ul>
        </section>}
        {invalidPage || invalidRequest ? (
          <p id={invalidRequest ? "results-filter-error" : pageErrorId} role="status" className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-slate-700">
            {invalidRequest
              ? studentSportsContent.results.invalidRequest
              : studentSportsContent.results.invalidPage}
          </p>
        ) : (
          items.length === 0 ? (
            <p id={emptyContinuationMessageId} role={emptyContinuationMessageId ? "status" : undefined} className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-slate-700">{hasLatest
              ? studentSportsContent.results.emptyAfterPage
              : hasActiveFilters
                ? studentSportsContent.results.empty
                : studentSportsContent.results.emptyUnfiltered}</p>
          ) : (
            <ul role="list" aria-label={studentSportsContent.results.listAccessibleName} className="mt-6 grid gap-4">
              {itemsWithStartLabel.map(({ item, startLabel }) => (
                <li key={item.resultId}>
                  <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <p className="text-sm font-medium text-slate-600 wrap-anywhere">{item.sportName} · {item.competitionName} · {item.campusLabel}</p>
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
                    <p id={item.corrected ? `result-correction-${item.resultId}` : undefined} className="mt-2 text-sm text-slate-700">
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
                    <p className="mt-2 text-sm text-slate-600 wrap-anywhere"><time dateTime={item.startsAt.toISOString()}>{startLabel}</time> · <span className="whitespace-pre-wrap">{item.venue}</span></p>
                    <Link
                      href={studentResultHistoryHref({
                        tenantSlug,
                        resultId: item.resultId,
                        filters: {
                          sport: selectedSport,
                          competition: selectedCompetition,
                          team: selectedTeam,
                          teamId: focusedTeamId,
                        },
                        returnCursor,
                      })}
                      aria-describedby={item.corrected ? `result-correction-${item.resultId}` : undefined}
                      aria-label={studentSportsContent.results.viewCorrectionHistoryAccessibleName(
                        item.homeTeamName,
                        item.awayTeamName,
                        startLabel,
                        item.sportName,
                        item.competitionName,
                        item.venue,
                      )}
                      className="mt-4 inline-flex min-h-11 min-w-11 items-center rounded-sm px-2 py-2 text-sm font-semibold text-slate-900 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
                    >
                      {studentSportsContent.results.viewCorrectionHistory}
                    </Link>
                    {isUuid(item.homeTeamId)&&isUuid(item.awayTeamId)&&item.homeTeamId!==item.awayTeamId&&<div className="mt-3 min-w-0 border-t border-slate-200 pt-3">
                      <p className="text-sm font-medium text-slate-700">Team results</p><div className="mt-1 flex min-w-0 flex-wrap gap-x-3 gap-y-1">
                        {[{id:item.homeTeamId,name:item.homeTeamName},{id:item.awayTeamId,name:item.awayTeamName}].map(team=><Link key={team.id} href={studentResultsHref({tenantSlug,teamId:team.id})} prefetch={false} aria-label={"Results for "+team.name} className="inline-flex min-h-11 min-w-0 max-w-full items-center wrap-anywhere rounded-sm px-2 py-2 text-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">{team.name}</Link>)}
                      </div>
                    </div>}
                    <div className="mt-3 min-w-0 border-t border-slate-200 pt-3">
                      <p className="text-sm font-medium text-slate-700">Scheduled fixtures{isUuid(item.homeTeamId)&&isUuid(item.awayTeamId)?" (team name)":""}</p>
                      <div className="mt-1 flex min-w-0 flex-wrap gap-x-3 gap-y-1">
                        {Array.from(new Set([item.homeTeamName, item.awayTeamName])).map(teamName => (
                          <Link key={teamName} href={scheduledFixturesHref(tenantSlug,item,teamName)} prefetch={false}
                            aria-label={"Scheduled fixtures for " + teamName}
                            className="inline-flex min-h-11 min-w-0 max-w-full items-center wrap-anywhere rounded-sm px-2 py-2 text-sm font-semibold text-slate-900 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">
                            {teamName}
                          </Link>
                        ))}
                      </div>
                    </div>
                  </article>
                </li>
              ))}
            </ul>
          )
        )}
        {hasLatest || nextHref !== null ? (
          <nav
            aria-label={studentSportsContent.results.pageAccessibleName}
            className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold"
          >
            {hasLatest ? (
              <Link
                href={latestHref}
                aria-describedby={pageErrorId ?? emptyContinuationMessageId}
                className="inline-flex min-h-11 min-w-11 items-center rounded-sm px-2 py-2 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
              >
                {studentSportsContent.results.latestResults}
              </Link>
            ) : null}
            {nextHref !== null ? (
              <Link
                href={nextHref}
                className="inline-flex min-h-11 min-w-11 items-center rounded-sm px-2 py-2 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
              >
                {studentSportsContent.results.nextPage}
              </Link>
            ) : null}
          </nav>
        ) : null}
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
  returnFilters,
  returnCursor,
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
  returnFilters?: StudentResultReturnFilters;
  returnCursor?: string;
  history: readonly StudentResultHistoryItem[];
  hasEarlier: boolean;
  hasLatest: boolean;
  invalidBoundary?: boolean;
}>) {
  const latestHref = studentResultHistoryHref({
    tenantSlug,
    resultId,
    filters: returnFilters ?? {},
    returnCursor,
  });
  const resultsHref = studentResultsHref({
    tenantSlug,
    ...returnFilters,
    cursor: returnCursor,
  });
  const oldestRevisionNumber = history[0]?.revisionNumber;
  const earlierHref =
    hasEarlier && oldestRevisionNumber !== undefined
      ? studentResultHistoryHref({
          tenantSlug,
          resultId,
          filters: returnFilters ?? {},
          returnCursor,
          before: oldestRevisionNumber,
        })
      : null;
  const historyRecoveryMessageId = history.length === 0 && hasLatest
    ? "result-history-recovery-message"
    : undefined;
  const revisionTimeFormatter = createStudentSportsDateTimeFormatter(tenantTimezone);

  return (
    <main aria-labelledby="result-history-title" className="min-h-screen bg-slate-50 px-4 py-8 text-slate-950 sm:px-6">
      <div className="mx-auto w-full max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-600">{studentSportsContent.brandLabel}</p>
        <ThemeSwitch />
        <h1 id="result-history-title" className="mt-3 text-3xl font-semibold tracking-tight">{studentSportsContent.results.historyHeading}</h1>
        <p className="mt-2 text-sm text-slate-600 wrap-anywhere">{studentSportsContent.universityAndTimezoneLabel(tenantDisplayName, tenantTimezone)}</p>
        <p className="mt-3 text-base text-slate-700 wrap-anywhere">{resultLabel}</p>
        <nav aria-label={studentSportsContent.navigation.accessibleName} className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
          <Link href={`/?tenant=${encodeURIComponent(tenantSlug)}`} className="inline-flex min-h-11 min-w-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{studentSportsContent.navigation.campusHome}</Link>
          <Link href={`/sports/fixtures?tenant=${encodeURIComponent(tenantSlug)}`} className="inline-flex min-h-11 min-w-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{studentSportsContent.navigation.fixtures}</Link>
          <StudentSessionActions />
          <Link href={resultsHref} className="inline-flex min-h-11 min-w-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{studentSportsContent.navigation.results}</Link>
        </nav>
        {history.length === 0 ? (
          <p id={historyRecoveryMessageId} role="status" className="mt-6 text-sm text-slate-700">
            {invalidBoundary
              ? studentSportsContent.results.invalidHistoryBoundary
              : hasLatest
                ? studentSportsContent.results.emptyEarlierHistory
                : studentSportsContent.results.emptyHistory}
          </p>
        ) : (
          <ol role="list" aria-label={studentSportsContent.results.historyAccessibleName} className="mt-6 grid gap-4">
            {history.map((revision) => (
              <li key={revision.revisionNumber} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <p className="font-semibold">{studentSportsContent.results.historyRevisionLabel(revision.revisionNumber, revision.homeScore, revision.awayScore)}</p>
                <time className="mt-2 block text-sm text-slate-600" dateTime={revision.createdAt.toISOString()}>{revisionTimeFormatter.format(revision.createdAt)}</time>
                {revision.correctionReason !== null ? <p className="mt-3 text-sm leading-6 text-slate-700 whitespace-pre-wrap wrap-anywhere">{studentSportsContent.results.correctionReasonLabel(revision.correctionReason)}</p> : null}
              </li>
            ))}
          </ol>
        )}
        {hasLatest || earlierHref !== null ? (
          <nav
            aria-label={studentSportsContent.results.historyPaginationAccessibleName}
            className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold"
          >
            {hasLatest ? (
              <Link
                href={latestHref}
                aria-describedby={historyRecoveryMessageId}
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
