import Link from "next/link";

import type { FixtureListItem } from "@/server/repositories/fixture-repository";

import { studentSportsContent } from "./student-sports-content";

function stateLabel(state: FixtureListItem["fixture"]["state"]): string {
  return state.charAt(0).toUpperCase() + state.slice(1);
}

export function StudentFixturesPage({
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
  items: readonly FixtureListItem[];
  selectedSport?: string;
  selectedCompetition?: string;
  selectedTeam?: string;
}>) {
  const sports = [...new Set(items.map((item) => item.sportName))].sort();
  const competitions = [...new Set(items.map((item) => item.competitionName))].sort();
  const teams = [...new Set(items.flatMap((item) => [item.homeTeamName, item.awayTeamName]))].sort();
  const filterFormKey = JSON.stringify([
    selectedSport ?? "",
    selectedCompetition ?? "",
    selectedTeam ?? "",
  ]);
  return (
    <main aria-labelledby="fixtures-title" className="min-h-screen bg-slate-50 px-4 py-8 text-slate-950 sm:px-6">
      <div className="mx-auto w-full max-w-5xl">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-600">{studentSportsContent.brandLabel}</p>
        <h1 id="fixtures-title" className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">{studentSportsContent.fixtures.heading}</h1>
        <p className="mt-2 text-sm text-slate-600">{studentSportsContent.universityAndTimezoneLabel(tenantDisplayName, tenantTimezone)}</p>
        <p className="mt-4 max-w-2xl text-base leading-7 text-slate-700">{studentSportsContent.fixtures.introduction}</p>
        <nav aria-label={studentSportsContent.navigation.accessibleName} className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold">
          <Link href={`/?tenant=${encodeURIComponent(tenantSlug)}`} className="inline-flex min-h-11 min-w-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{studentSportsContent.navigation.campusHome}</Link>
          <Link href={`/sports/results?tenant=${encodeURIComponent(tenantSlug)}`} className="inline-flex min-h-11 min-w-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{studentSportsContent.navigation.results}</Link>
        </nav>
        <form key={filterFormKey} method="get" className="mt-6 grid gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:grid-cols-3">
          <input type="hidden" name="tenant" value={tenantSlug} />
          <label className="text-sm font-medium">{studentSportsContent.filters.sport}<select name="sport" defaultValue={selectedSport ?? ""} className="mt-2 block min-h-11 w-full rounded-lg border border-slate-500 p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"><option value="">{studentSportsContent.filters.allSports}</option>{sports.map((sport) => <option key={sport} value={sport}>{sport}</option>)}</select></label>
          <label className="text-sm font-medium">{studentSportsContent.filters.competition}<select name="competition" defaultValue={selectedCompetition ?? ""} className="mt-2 block min-h-11 w-full rounded-lg border border-slate-500 p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"><option value="">{studentSportsContent.filters.allCompetitions}</option>{competitions.map((competition) => <option key={competition} value={competition}>{competition}</option>)}</select></label>
          <label className="min-w-0 text-sm font-medium">{studentSportsContent.filters.team}<select name="team" defaultValue={selectedTeam ?? ""} className="mt-2 block min-h-11 w-full min-w-0 rounded-lg border border-slate-500 p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"><option value="">{studentSportsContent.filters.allTeams}</option>{teams.map((team) => <option key={team} value={team}>{team}</option>)}</select></label>
          <div className="flex flex-wrap items-center gap-4 sm:col-span-3">
            <button type="submit" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950">{studentSportsContent.filters.apply}</button>
            <Link href={`/sports/fixtures?tenant=${encodeURIComponent(tenantSlug)}`} className="inline-flex min-h-11 min-w-11 items-center text-sm font-semibold text-slate-900 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950">{studentSportsContent.filters.clear}</Link>
          </div>
        </form>
        <section aria-label={studentSportsContent.fixtures.listAccessibleName} className="mt-6 grid gap-4">
          {items.length === 0 ? <p className="rounded-2xl border border-slate-200 bg-white p-6 text-slate-700">{studentSportsContent.fixtures.empty}</p> : items.map((item) => <article key={item.fixture.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm font-medium text-slate-600">{item.sportName} · {item.competitionName} · {item.campusLabel}</p><span className="rounded-full border border-slate-300 px-3 py-1 text-xs font-semibold">{studentSportsContent.fixtures.stateLabel(stateLabel(item.fixture.state))}</span></div><h2 className="mt-3 text-xl font-semibold wrap-anywhere">{item.homeTeamName} <span aria-hidden="true" className="text-slate-500">{studentSportsContent.fixtures.matchupVisible}</span><span className="sr-only">{studentSportsContent.fixtures.matchupAccessible}</span> {item.awayTeamName}</h2><p className="mt-2 text-sm text-slate-700 wrap-anywhere"><time dateTime={item.fixture.startsAt.toISOString()}>{item.fixture.startsAt.toLocaleString("en-GB", { timeZone: tenantTimezone, dateStyle: "medium", timeStyle: "short" })}</time> · {item.fixture.venue}</p>{item.fixture.reason !== null ? <p className="mt-2 text-sm text-slate-700 wrap-anywhere">{studentSportsContent.fixtures.noteLabel(item.fixture.reason)}</p> : null}</article>)}
        </section>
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
