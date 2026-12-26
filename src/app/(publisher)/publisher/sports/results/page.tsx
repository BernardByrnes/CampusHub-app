import type { Metadata } from "next";
import { connection } from "next/server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { isUuid } from "@/domain/identifiers/uuid";
import { isValidTenantSlug } from "@/domain/tenancy/tenant";
import { PublicationWorkspaceContext } from "@/components/publisher/publication-management-page";
import { ResultDraftForm, type ResultDraftEditorState } from "@/components/publisher/result-draft-form";
import { parseResultDraftForm } from "@/components/publisher/result-draft-fields";
import { ResultLocalLifecycleForm, type ResultLifecycleEditorState } from "@/components/publisher/result-local-lifecycle-form";
import { parseLocalResultLifecycleForm } from "@/domain/sports/local-result-lifecycle";
import { localSportsLifecycleFixture } from "@/server/sports/local-sports-lifecycle-fixture";
import { createStudentSportsDateTimeFormatter } from "@/components/sports/student-sports-content";
import { isSportsDraftEngineeringWorkspace } from "@/server/sports/result-draft-engineering-workspace";
import type { PublisherResultDraftItem } from "@/server/sports/publisher-result-drafts";

export const metadata: Metadata = { title: "Manage results | CampusHub", robots: { index: false, follow: false } };
const route = "/publisher/sports/results";
const linkClass = "inline-flex min-h-12 min-w-11 items-center justify-center rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2";

function Unavailable() {
  return <main className="mx-auto max-w-2xl px-4 py-12 text-slate-950">
    <h1 className="text-3xl font-semibold">Result management unavailable</h1>
    <p className="mt-3 leading-6 text-slate-600">This workspace requires an authorized Sports Publisher session and the selected university.</p>
    <div className="mt-6 flex flex-wrap gap-3"><Link className={linkClass} href="/sign-in" prefetch={false}>Sign in</Link><Link className={linkClass} href="/" prefetch={false}>CampusHub home</Link></div>
  </main>;
}
function FixtureSummary({ item, timezone }: { item: PublisherResultDraftItem; timezone: string }) {
  return <div className="min-w-0 flex-1">
    <p className="wrap-anywhere text-sm text-slate-600">{item.sportName} · {item.competitionName}</p>
    <p className="mt-1 wrap-anywhere font-semibold text-slate-950">{item.homeTeamName} vs {item.awayTeamName}</p>
    <p className="mt-1 wrap-anywhere text-sm leading-6 text-slate-600">{createStudentSportsDateTimeFormatter(timezone).format(item.startsAt)} · {item.campusLabel}</p>
    {item.kind === "create" ? <p className="mt-2 text-sm font-medium text-slate-600">Completed · No draft</p> :
      <p className="mt-2 text-sm font-medium text-slate-700">Private draft · Version {item.version} · {item.homeScore} – {item.awayScore}</p>}
  </div>;
}

/** Engineering-only. Every query and Server Action resolves signed authority again. */
export default async function PublisherResultsRoute({ searchParams }: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  if (!isSportsDraftEngineeringWorkspace()) return <Unavailable />;
  const tenantSlug = (await cookies()).get("campushub-selected-tenant")?.value;
  if (!tenantSlug || !isValidTenantSlug(tenantSlug)) return <Unavailable />;
  const params = await searchParams ?? {};
  const lifecycleFixture=localSportsLifecycleFixture();
  if (Object.keys(params).some(key => !["fixture", "draft", "after", ...(lifecycleFixture?["publish","correct"]:[])].includes(key))) return <Unavailable />;
  const { fixture, draft, after, publish, correct } = params;
  const values = [fixture, draft, after, publish, correct].filter(value => value !== undefined);
  if (values.length > 1 || values.some(value => typeof value !== "string" || !isUuid(value))) return <Unavailable />;
  const lifecycleMode=typeof publish==="string"?"publish":typeof correct==="string"?"correct":null;
  if(lifecycleMode){
    if(!lifecycleFixture)return <Unavailable/>;
    const {readPublisherResultLifecycle}=await import("@/server/sports/publisher-result-drafts");
    const current=await readPublisherResultLifecycle(await headers(),tenantSlug);
    const id=lifecycleMode==="publish"?publish:correct;
    if(!current||!id||current.item.resultId!==id||current.item.lifecycle!==(lifecycleMode==="publish"?"draft":"published"))return <Unavailable/>;
    const item=current.item,slug=tenantSlug,version=item.version,mode=lifecycleMode,resultId=item.resultId;
    async function apply(_previous:ResultLifecycleEditorState,form:FormData):Promise<ResultLifecycleEditorState>{
      "use server";
      if(!isSportsDraftEngineeringWorkspace()||!localSportsLifecycleFixture()||(await cookies()).get("campushub-selected-tenant")?.value!==slug)redirect(route);
      const target=parseLocalResultLifecycleForm(mode,resultId,version,form);
      if(!target)return "invalid";
      const {savePublisherResultLifecycle}=await import("@/server/sports/publisher-result-drafts");
      const outcome=await savePublisherResultLifecycle(await headers(),slug,target);
      if(outcome.outcome==="SAVED")redirect(route);
      if(outcome.outcome==="UNCHANGED")return "unchanged";
      if(outcome.code==="PERMISSION_DENIED"||outcome.code==="NOT_FOUND")redirect(route);
      if(outcome.code==="NOT_READY"||outcome.code==="VERSION_CONFLICT"||outcome.code==="INVALID_STATE")return "conflict";
      return "failed";
    }
    return <main className="mx-auto max-w-3xl px-4 py-6 text-slate-950 sm:px-6">
      <PublicationWorkspaceContext tenantDisplayName={current.tenantDisplayName}/>
      <Link href={route} prefetch={false} className="inline-flex min-h-11 items-center text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2">Back to results</Link>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight">{mode==="publish"?"Publish result":"Correct result"}</h1>
      <p className="mt-2 wrap-anywhere text-sm text-slate-600">{item.sportName} · {item.competitionName} · {createStudentSportsDateTimeFormatter(current.tenantTimezone).format(item.startsAt)} · {item.campusLabel}</p>
      <p className="my-4 wrap-anywhere text-base font-semibold">{item.homeTeamName} vs {item.awayTeamName}</p>
      <ResultLocalLifecycleForm key={resultId+":"+version} mode={mode} score={item} action={apply}/>
    </main>;
  }
  const selection = typeof fixture === "string" ? { kind: "create" as const, fixtureId: fixture } :
    typeof draft === "string" ? { kind: "edit" as const, resultId: draft } :
    typeof after === "string" ? { kind: "list" as const, afterFixtureId: after } : { kind: "list" as const };
  const { readPublisherResultDrafts } = await import("@/server/sports/publisher-result-drafts");
  const result = await readPublisherResultDrafts(await headers(), tenantSlug, selection);
  if (result.status === "LIST" && selection.kind === "list") {
    const lifecycle=lifecycleFixture?await (await import("@/server/sports/publisher-result-drafts")).readPublisherResultLifecycle(await headers(),tenantSlug):null;
    return <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 text-slate-950 sm:px-8">
      <header className="mb-6 border-b border-slate-200 pb-6">
        <PublicationWorkspaceContext tenantDisplayName={result.tenantDisplayName}/>
        <p className="mt-5 text-xs font-semibold uppercase tracking-widest text-slate-600">Publisher workspace · Sports</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Manage results</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">{lifecycleFixture?"Record private final-score drafts for completed fixtures. The designated fictional fixture supports reviewed publication and correction.":"Record and edit private final-score drafts for completed fixtures at your university. Publishing and corrections are not available here."}</p>
      </header>
      <section aria-labelledby="completed-fixtures-heading">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id="completed-fixtures-heading" className="text-xl font-semibold">Completed fixtures and drafts</h2>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700">{result.items.length}{result.nextAfterFixtureId ? "+" : ""} shown</span>
        </div>
        {result.items.length === 0 ? <p className="rounded-xl border border-slate-200 bg-white p-5 text-slate-600">{after ? "No older eligible fixtures on this page." : "No completed fixtures awaiting a private score draft."}</p> :
          <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
            {result.items.map(item => <li key={item.fixtureId} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <FixtureSummary item={item} timezone={result.tenantTimezone}/>
              <Link href={item.kind === "create" ? route + "?fixture=" + encodeURIComponent(item.fixtureId) : route + "?draft=" + encodeURIComponent(item.resultId)}
                prefetch={false} className={linkClass} aria-label={(item.kind === "create" ? "Record score for " : "Edit draft for ") + item.homeTeamName + " vs " + item.awayTeamName + ", " + item.competitionName + ", " + createStudentSportsDateTimeFormatter(result.tenantTimezone).format(item.startsAt)}>
                {item.kind === "create" ? "Record score" : "Edit draft"}
              </Link>
              {item.kind==="edit"&&lifecycle?.item.lifecycle==="draft"&&lifecycle.item.resultId===item.resultId&&<Link href={route+"?publish="+encodeURIComponent(item.resultId)} prefetch={false} className={linkClass}>Review to publish</Link>}
            </li>)}
          </ul>}
        {(after || result.nextAfterFixtureId) && <nav aria-label="Completed fixture pages" className="mt-4 flex flex-wrap gap-3">
          {after && <Link href={route} prefetch={false} className={linkClass}>Latest fixtures</Link>}
          {result.nextAfterFixtureId && <Link href={route + "?after=" + encodeURIComponent(result.nextAfterFixtureId)} prefetch={false} className={linkClass}>Older fixtures</Link>}
        </nav>}
      </section>
      {lifecycle?.item.lifecycle==="published"&&<section aria-labelledby="published-sports-heading" className="mt-8">
        <h2 id="published-sports-heading" className="mb-4 text-xl font-semibold">Published result</h2>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="min-w-0"><p className="wrap-anywhere font-semibold">{lifecycle.item.homeTeamName} vs {lifecycle.item.awayTeamName}</p>
            <p className="mt-2 text-xl font-semibold tabular-nums">{lifecycle.item.homeScore} – {lifecycle.item.awayScore}</p>
            <p className="mt-2 text-sm text-slate-600">Published · Version {lifecycle.item.version} · Revision {lifecycle.item.revisionNumber}</p>
          </div><Link href={route+"?correct="+encodeURIComponent(lifecycle.item.resultId)} prefetch={false} className={linkClass}>Correct score</Link>
        </div>
      </section>}
    </main>;
  }
  if (result.status !== "FOUND" || selection.kind === "list" ||
      (selection.kind === "create" && (result.fixture.kind !== "create" || result.fixture.fixtureId !== selection.fixtureId)) ||
      (selection.kind === "edit" && (result.fixture.kind !== "edit" || result.fixture.resultId !== selection.resultId))) return <Unavailable />;
  const target = result.fixture;
  const selectedTenant = tenantSlug;
  async function save(_previous: ResultDraftEditorState, form: FormData): Promise<ResultDraftEditorState> {
    "use server";
    if (!isSportsDraftEngineeringWorkspace() || (await cookies()).get("campushub-selected-tenant")?.value !== selectedTenant) redirect(route);
    const parsed = parseResultDraftForm(form, target.kind === "edit");
    if (!parsed) return "invalid";
    if (target.kind === "edit" && parsed.expectedVersion !== target.version) return "conflict";
    const { savePublisherResultDraft } = await import("@/server/sports/publisher-result-drafts");
    const scores = { homeScore: parsed.homeScore, awayScore: parsed.awayScore };
    const outcome = await savePublisherResultDraft(await headers(), selectedTenant,
      target.kind === "create" ? { kind: "create", fixtureId: target.fixtureId, ...scores } :
        { kind: "edit", resultId: target.resultId, expectedVersion: target.version, ...scores });
    if (outcome.outcome === "SAVED") redirect(route);
    if (outcome.code === "PERMISSION_DENIED" || outcome.code === "NOT_FOUND") redirect(route);
    if (outcome.code === "NOT_READY" || outcome.code === "VERSION_CONFLICT" || outcome.code === "INVALID_STATE") return "conflict";
    return "failed";
  }
  return <main className="mx-auto max-w-3xl px-4 py-6 text-slate-950 sm:px-6">
    <PublicationWorkspaceContext tenantDisplayName={result.tenantDisplayName}/>
    <Link href={route} prefetch={false} className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2">Back to results</Link>
    <h1 className="mt-4 text-3xl font-semibold tracking-tight">Result draft</h1>
    <p className="mt-2 text-sm leading-6 text-slate-600">Save draft changes before switching universities or signing out.</p>
    <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:p-5"><FixtureSummary item={target} timezone={result.tenantTimezone}/></div>
    <ResultDraftForm key={selectedTenant + ":" + (target.kind === "create" ? target.fixtureId : target.resultId)}
      homeTeamName={target.homeTeamName} awayTeamName={target.awayTeamName} draft={target.kind === "edit" ? { version: target.version, homeScore: target.homeScore, awayScore: target.awayScore } : undefined} action={save}/>
  </main>;
}
