import { Notice } from "@/components/ui/campus-print-v2/static";
import { Brand } from "@/components/ui/brand";
import Link from "next/link";
import type { ReactNode } from "react";
import type { LocalSaveControl } from "@/domain/opportunities/local-save-intent";
import { LocalSaveToggle } from "./local-save-toggle";
import { StudentSessionActions } from "@/components/auth/student-session-actions";
import { CampusHomeNavigation } from "@/components/campus-home/campus-home-navigation";
import { OPPORTUNITY_TYPES, type OpportunityType } from "@/domain/opportunities/opportunity-vocabulary";
import type { OpportunityCollectionItem, OpportunityDetail } from "@/application/opportunities/read-opportunity";
import { OpportunityList } from "./opportunity-list";
import { deadlineLabel, opportunityLabels as labels } from "./opportunity-list-filter";
const linkStyle = "inline-flex min-h-11 items-center rounded-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950";
type CampusDisplay = Readonly<{ tenantSlug: string; tenantDisplayName: string; tenantTimezone: string }>;

function CampusHeader({ campus, detail = false, backPageHref }: { campus: CampusDisplay; detail?: boolean;backPageHref?:string }) {
  const query = "?tenant=" + encodeURIComponent(campus.tenantSlug);
  return <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
    <div className="min-w-0">
      <p className="brand-line"><Brand /></p>
      <p className="mt-2 text-sm text-slate-600 wrap-anywhere">{campus.tenantDisplayName}</p>
    </div>
    <div className="flex flex-wrap items-center gap-4">
      {detail ? <Link href={"/opportunities" + query} prefetch={false} className={linkStyle}>All opportunities</Link> : null}
      {detail&&backPageHref&&<Link href={backPageHref} prefetch={false} className={linkStyle}>Back to this list page</Link>}
      <StudentSessionActions />
    </div>
  </header>;
}

export function OpportunityCollectionPage({ campus, opportunities, complete, pagination,showLocalSave=false,hostedType }: {
  campus: CampusDisplay; opportunities: readonly OpportunityCollectionItem[]; complete: boolean; pagination?:Readonly<{afterId:string|null;nextAfterId:string|null}>;showLocalSave?:boolean; hostedType?: OpportunityType | null;
}) {
  const hosted = hostedType !== undefined;
  return <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10">
    <div className="mx-auto max-w-3xl">
      <CampusHeader campus={campus} />
      <CampusHomeNavigation tenantSlug={campus.tenantSlug} currentPage="opportunities" showLocalSave={showLocalSave && !hosted} localReadOnlyProof={hosted} showLocalHostedOpportunities={hosted} />
      <h1 className="cp-h1 text-4xl font-semibold tracking-tight wrap-anywhere">Opportunities</h1>
      <p className="mt-3 leading-7 text-slate-700">Explore internships, scholarships, graduate roles and other opportunities available to you.</p>
      {hosted && <Notice tone="warning" note className="stage-mode-note"><p className="cp-caption">Fictional test opportunities. Applications and saving are disabled.</p></Notice>}
      {hosted && <form action="/opportunities" method="get" className="mt-6 flex min-w-0 flex-wrap items-end gap-3">
        <input type="hidden" name="tenant" value={campus.tenantSlug} />
        <div className="min-w-0">
          <label htmlFor="opportunity-board-type" className="block text-sm font-semibold text-slate-800">Filter the board by type</label>
          <select id="opportunity-board-type" name="type" defaultValue={hostedType ?? ""} className="mt-2 min-h-11 w-full rounded-lg border border-slate-400 bg-white px-3 py-2 text-base focus-visible:outline-2">
            <option value="">All types</option>
            {OPPORTUNITY_TYPES.map(type => <option key={type} value={type}>{labels[type]}</option>)}
          </select>
        </div>
        <button type="submit" className="min-h-11 rounded-lg border border-slate-400 bg-white px-3 py-2 font-semibold focus-visible:outline-2">Apply type filter</button>
      </form>}
      {!complete && <p role="status" className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">This list may be incomplete. Not all opportunities could be checked.</p>}
      <OpportunityList key={campus.tenantSlug+":"+String(pagination?.afterId??"")+":"+String(hostedType??"")} items={opportunities} tenantSlug={campus.tenantSlug} tenantTimezone={campus.tenantTimezone} complete={complete} pagination={pagination} hostedType={hostedType}/>
    </div>
  </main>;
}

export function OpportunityDetailPage({ campus, opportunity, saveControl, reportControl,backPageHref,hostedReadOnly=false }: {
  campus: CampusDisplay; opportunity: OpportunityDetail | Omit<OpportunityDetail,"applicationUrl"|"applicationMethod">;
  saveControl?: LocalSaveControl; reportControl?: ReactNode; backPageHref?:string; hostedReadOnly?:boolean;
}) {
  return <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10">
    <div className="mx-auto max-w-3xl">
      <CampusHeader campus={campus} detail backPageHref={backPageHref}/>
      {hostedReadOnly && <CampusHomeNavigation tenantSlug={campus.tenantSlug} currentPage="opportunities" localReadOnlyProof showLocalHostedOpportunities />}
      <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">{labels[opportunity.type]}</p>
        <h1 className="cp-h1 mt-2 text-3xl font-semibold tracking-tight wrap-anywhere sm:text-4xl">{opportunity.title}</h1>
        <p className="mt-3 text-slate-700 wrap-anywhere">{opportunity.providerName}</p>
        {!hostedReadOnly && saveControl && <LocalSaveToggle key={saveControl.proof} initial={saveControl} showMeLink/>}
        <p className="mt-5 font-medium text-slate-700">Deadline: <time dateTime={opportunity.deadline.toISOString()}>{deadlineLabel(opportunity.deadline, campus.tenantTimezone)}</time></p>
        {opportunity.state === "expired" && <p role="status" className="mt-5 rounded-lg bg-slate-100 p-4 font-semibold">Expired — the application deadline has passed.</p>}
        <section className="mt-8 border-t border-slate-200 pt-6"><h2 className="text-lg font-semibold">About this opportunity</h2><p className="mt-3 whitespace-pre-wrap leading-7 wrap-anywhere">{opportunity.description}</p></section>
        <section className="mt-6"><h2 className="text-lg font-semibold">Eligibility</h2><p className="mt-3 whitespace-pre-wrap leading-7 wrap-anywhere">{opportunity.eligibility}</p></section>
        {hostedReadOnly
        ? <Notice tone="warning" note className="stage-mode-note"><p className="cp-caption">This listing is fictional. There is no external application in this test.</p></Notice>
        : "applicationMethod" in opportunity && <section className="mt-6"><h2 className="text-lg font-semibold">Application method</h2><p className="mt-3 whitespace-pre-wrap leading-7 wrap-anywhere">{opportunity.applicationMethod}</p>
          {opportunity.state === "active" && <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="mb-2 text-sm text-slate-700">You will leave CampusHub and visit the external application website.</p>
            <a href={opportunity.applicationUrl} rel="noreferrer noopener" className={linkStyle}>Continue to external application</a>
          </div>}
        </section>}
      </article>
      {!hostedReadOnly && reportControl}
    </div>
  </main>;
}

export function OpportunitiesUnavailable({ error = false,restartHref }: { error?: boolean;restartHref?:string }) {
  return <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-950">
    <div className="mx-auto max-w-xl rounded-xl border border-slate-200 bg-white p-6">
      <h1 className="cp-h1 text-2xl font-semibold">Opportunities unavailable</h1>
      <Notice tone="warning" className="mt-3"><p className="cp-body">{error ? "We could not load opportunities right now. Please try again." : "This opportunity or campus view is not available."}</p></Notice>
      {restartHref&&<Link className={linkStyle+" mt-4 mr-4"} href={restartHref} prefetch={false}>Restart opportunity list</Link>}
      <Link className={linkStyle + " mt-4"} href="/">Campus Home</Link>
    </div>
  </main>;
}
