import { PageMast } from "@/components/ui/campus-print-v2/layout";
import { ThemeSwitch } from "@/components/ui/theme-switch";
import Link from "next/link";
import { StudentSessionActions } from "@/components/auth/student-session-actions";
import { CampusHomeNavigation } from "@/components/campus-home/campus-home-navigation";

import type { FixtureListItem } from "@/server/repositories/fixture-repository";
import { FIXTURE_STATES, parseFixtureState } from "@/domain/sports/fixtures";
import { SPORTS_NAME_MAX_LENGTH } from "@/domain/sports/sports";

import {
  createStudentSportsDateTimeFormatter,
  studentSportsContent,
} from "./student-sports-content";

function stateLabel(state: FixtureListItem["fixture"]["state"]): string {
  return state.charAt(0).toUpperCase() + state.slice(1);
}

function fixtureFilterOptions(names: readonly string[], selected?: string): string[] {
  const options = new Set(names);
  if (selected) {
    options.add(selected);
  }
  return [...options].sort();
}

function fixturePageHref(
  tenantSlug: string,
  filters: Readonly<{
    sport?: string;
    competition?: string;
    team?: string;
    state?: string;
  }>,
  cursor?: string,
): string {
  const params = new URLSearchParams();
  params.set("tenant", tenantSlug);
  if (filters.sport) params.set("sport", filters.sport);
  if (filters.competition) params.set("competition", filters.competition);
  if (filters.team) params.set("team", filters.team);
  if (filters.state) params.set("state", filters.state);
  if (cursor !== undefined) params.set("cursor", cursor);
  return `/sports/fixtures?${params.toString()}`;
}

export function StudentFixturesPage({
  tenantSlug,
  tenantDisplayName,
  tenantTimezone,
  items,
  selectedSport,
  selectedCompetition,
  selectedTeam,
  selectedState,
  nextCursor,
  currentCursor,
  continuationPage = false,
  invalidCursor = false,
  invalidRequest = false,
}: Readonly<{
  tenantSlug: string;
  tenantDisplayName: string;
  tenantTimezone: string;
  items: readonly FixtureListItem[];
  selectedSport?: string;
  selectedCompetition?: string;
  selectedTeam?: string;
  selectedState?: string;
  nextCursor?: string;
  currentCursor?: string;
  continuationPage?: boolean;
  invalidCursor?: boolean;
  invalidRequest?: boolean;
}>) {
  const fixtureStartFormatter =
    createStudentSportsDateTimeFormatter(tenantTimezone);
  const sports = fixtureFilterOptions(items.map((item) => item.sportName), selectedSport);
  const competitions = fixtureFilterOptions(
    items.map((item) => item.competitionName),
    selectedCompetition,
  );
  const teams = fixtureFilterOptions(
    items.flatMap((item) => [item.homeTeamName, item.awayTeamName]),
    selectedTeam,
  );
  const filterFormKey = JSON.stringify([
    tenantSlug,
    selectedSport ?? "",
    selectedCompetition ?? "",
    selectedTeam ?? "",
    selectedState ?? "",
    currentCursor,
    continuationPage,
    invalidCursor,
    invalidRequest,
  ]);
  const appliedState = parseFixtureState(selectedState);
  const hasActiveFilters = Boolean(
    selectedSport || selectedCompetition || selectedTeam || appliedState !== null,
  );
  const pageFilters = {
    sport: selectedSport,
    competition: selectedCompetition,
    team: selectedTeam,
    state: selectedState,
  };
  const firstPageHref = fixturePageHref(tenantSlug, pageFilters);
  const filterErrorId = invalidRequest && !invalidCursor ? "fixtures-filter-error" : undefined;
  const filterDescription = filterErrorId
    ? `${filterErrorId} fixtures-filter-help`
    : "fixtures-filter-help";
  const cursorErrorId = invalidCursor ? "fixtures-cursor-error" : undefined;
  const emptyContinuationMessageId =
    continuationPage && items.length === 0 && !invalidCursor && !invalidRequest
      ? "fixtures-empty-continuation"
      : undefined;
  return (
    <main aria-labelledby="fixtures-title" className="min-h-screen bg-slate-50 px-4 py-8 text-slate-950 sm:px-6">
      <div className="mx-auto w-full max-w-5xl">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-600">{studentSportsContent.brandLabel}</p>
        <ThemeSwitch />
        <PageMast id="fixtures-title" kind="sports">{studentSportsContent.fixtures.heading}</PageMast>
        <p className="mt-2 text-sm text-slate-600 wrap-anywhere">{studentSportsContent.universityAndTimezoneLabel(tenantDisplayName, tenantTimezone)}</p>
        <p className="mt-4 max-w-2xl text-base leading-7 text-slate-700">{studentSportsContent.fixtures.introduction}</p>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <CampusHomeNavigation tenantSlug={tenantSlug} currentPage="fixtures" compact />
          <div className="flex flex-wrap items-center gap-3"><StudentSessionActions /></div>
        </div>
        <form key={filterFormKey} method="get" className="mt-6 grid gap-4 rounded-2xl border border-slate-200 bg-white p-[10px] shadow-sm sm:grid-cols-3 sm:p-5">
          <input type="hidden" name="tenant" value={tenantSlug} />
          {!invalidRequest && appliedState !== null ? (
            <p className="text-sm text-slate-700 sm:col-span-3">
              {studentSportsContent.fixtures.appliedStateLabel(stateLabel(appliedState))}
            </p>
          ) : null}
          <p id="fixtures-filter-help" className="text-sm leading-6 text-slate-700 sm:col-span-3">
            {studentSportsContent.fixtures.filterHelp}
          </p>
          <label className="min-w-0 text-sm font-medium">
            {studentSportsContent.filters.sport}
            <input
              type="text"
              name="sport"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              list="fixtures-sport-options"
              aria-describedby={filterDescription}
              defaultValue={selectedSport ?? ""}
              maxLength={SPORTS_NAME_MAX_LENGTH}
              placeholder={studentSportsContent.filters.allSports}
              className="mt-2 block min-h-11 w-full min-w-0 rounded-lg border border-slate-500 px-[6px] py-2 sm:p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950 placeholder:text-slate-600"
            />
            <datalist id="fixtures-sport-options">
              {sports.map((sport) => <option key={sport} value={sport}>{sport}</option>)}
            </datalist>
          </label>
          <label className="min-w-0 text-sm font-medium">
            {studentSportsContent.filters.competition}
            <input
              type="text"
              name="competition"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              list="fixtures-competition-options"
              aria-describedby={filterDescription}
              defaultValue={selectedCompetition ?? ""}
              maxLength={SPORTS_NAME_MAX_LENGTH}
              placeholder={studentSportsContent.filters.allCompetitions}
              className="mt-2 block min-h-11 w-full min-w-0 rounded-lg border border-slate-500 px-[6px] py-2 sm:p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950 placeholder:text-slate-600"
            />
            <datalist id="fixtures-competition-options">
              {competitions.map((competition) => <option key={competition} value={competition}>{competition}</option>)}
            </datalist>
          </label>
          <label className="min-w-0 text-sm font-medium">
            {studentSportsContent.filters.team}
            <input
              type="text"
              name="team"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              list="fixtures-team-options"
              aria-describedby={filterDescription}
              defaultValue={selectedTeam ?? ""}
              maxLength={SPORTS_NAME_MAX_LENGTH}
              placeholder={studentSportsContent.filters.allTeams}
              className="mt-2 block min-h-11 w-full min-w-0 rounded-lg border border-slate-500 px-[6px] py-2 sm:p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950 placeholder:text-slate-600"
            />
            <datalist id="fixtures-team-options">
              {teams.map((team) => <option key={team} value={team}>{team}</option>)}
            </datalist>
          </label>
          <label className="min-w-0 text-sm font-medium">
            {studentSportsContent.fixtures.statusFilter}
            <select
              name="state"
              aria-describedby={filterDescription}
              defaultValue={appliedState ?? ""}
              className="mt-2 block min-h-11 w-full min-w-0 rounded-lg border border-slate-500 bg-white px-[6px] py-2 sm:p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
            >
              <option value="">{studentSportsContent.fixtures.allStatuses}</option>
              {FIXTURE_STATES.map((state) => <option key={state} value={state}>{stateLabel(state)}</option>)}
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-4 sm:col-span-2 sm:self-end">
            <button type="submit" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950">{studentSportsContent.filters.apply}</button>
            <a href={`/sports/fixtures?tenant=${encodeURIComponent(tenantSlug)}`} aria-describedby={filterErrorId} className="inline-flex min-h-11 min-w-11 items-center text-sm font-semibold text-slate-900 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{studentSportsContent.filters.clear}</a>
          </div>
        </form>
        {invalidCursor || invalidRequest ? <p id={cursorErrorId ?? filterErrorId} role="status" className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-slate-700">{invalidCursor ? studentSportsContent.fixtures.invalidPage : studentSportsContent.fixtures.invalidRequest}</p> : null}
        {!invalidRequest && (invalidCursor || continuationPage || nextCursor) ? <nav aria-label={studentSportsContent.fixtures.pageAccessibleName} className="mt-6 flex flex-wrap gap-4 text-sm font-semibold">
          {continuationPage || invalidCursor ? <Link href={firstPageHref} aria-describedby={cursorErrorId ?? emptyContinuationMessageId} className="inline-flex min-h-11 min-w-11 items-center underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{studentSportsContent.fixtures.firstPage}</Link> : null}
          {nextCursor ? <Link href={fixturePageHref(tenantSlug, pageFilters, nextCursor)} className="inline-flex min-h-11 min-w-11 items-center underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{studentSportsContent.fixtures.nextPage}</Link> : null}
        </nav> : null}
        {invalidCursor || invalidRequest ? null : items.length === 0 ? (
          <p id={emptyContinuationMessageId} role={emptyContinuationMessageId ? "status" : undefined} className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 text-slate-700">{continuationPage
            ? hasActiveFilters
              ? studentSportsContent.fixtures.emptyAfterPage
              : studentSportsContent.fixtures.emptyAfterPageUnfiltered
            : hasActiveFilters
              ? studentSportsContent.fixtures.empty
              : studentSportsContent.fixtures.emptyUnfiltered}</p>
        ) : (
          <ul role="list" aria-label={studentSportsContent.fixtures.listAccessibleName} className="mt-6 grid gap-4">
            {items.map((item) => (
              <li key={item.fixture.id}>
                <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm font-medium text-slate-600 wrap-anywhere">{item.sportName} · {item.competitionName} · {item.campusLabel}</p><span className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold">{studentSportsContent.fixtures.stateLabel(stateLabel(item.fixture.state))}</span></div><h2 className="mt-3 text-xl font-semibold wrap-anywhere">{item.homeTeamName} <span aria-hidden="true" className="text-slate-500">{studentSportsContent.fixtures.matchupVisible}</span><span className="sr-only">{studentSportsContent.fixtures.matchupAccessible}</span> {item.awayTeamName}</h2><p className="mt-2 text-sm text-slate-700 wrap-anywhere"><time dateTime={item.fixture.startsAt.toISOString()}>{fixtureStartFormatter.format(item.fixture.startsAt)}</time> · <span className="whitespace-pre-wrap">{item.fixture.venue}</span></p>{item.fixture.reason !== null ? <p className="mt-2 text-sm text-slate-700 whitespace-pre-wrap wrap-anywhere">{studentSportsContent.fixtures.noteLabel(item.fixture.reason)}</p> : null}</article>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}

export function PublisherFixturesManagementPage() {
  return (
    <main aria-labelledby="publisher-fixtures-title" className="min-h-screen bg-slate-50 px-4 py-8 text-slate-950 sm:px-6">
      <div className="mx-auto w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-600">CampusHub · Publisher</p>
        <h1 id="publisher-fixtures-title" className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">Fixture management</h1>
        <p className="mt-4 text-base leading-7 text-slate-700">Fixture controls will be available when this request has a server-produced trusted Publisher context.</p>
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">This page does not accept identity, Tenant, capability, or Fixture values from the browser. No management action is available without the trusted context seam.</p>
      </div>
    </main>
  );
}
