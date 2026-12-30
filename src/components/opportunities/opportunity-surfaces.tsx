import { PageMast, StudentShell } from "@/components/ui/campus-print-v2/layout";
import { Notice, DemoNotice } from "@/components/ui/campus-print-v2/static";
import { LearnerSurfaceHeader } from "@/components/ui/learner-surface-header";
import { CampusCard } from "@/components/ui/campus-controls";
import { Icon } from "@/components/ui/icon";
import Link from "next/link";
import type { ReactNode } from "react";
import type { LocalSaveControl } from "@/domain/opportunities/local-save-intent";
import { LocalSaveToggle } from "./local-save-toggle";
import { StudentSessionActions } from "@/components/auth/student-session-actions";
import { CampusHomeNavigation } from "@/components/campus-home/campus-home-navigation";
import { type OpportunityType } from "@/domain/opportunities/opportunity-vocabulary";
import type { OpportunityCollectionItem, OpportunityDetail } from "@/application/opportunities/read-opportunity";
import { OpportunityList } from "./opportunity-list";
import { OrdinaryOpportunityList,type OrdinaryBoardAction,type OrdinaryBoardPage } from "./ordinary-opportunity-list";
import { deadlineLabel, opportunityLabels as labels } from "./opportunity-list-filter";
const linkStyle = "inline-flex min-h-11 items-center rounded-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950";
type CampusDisplay = Readonly<{ tenantSlug: string; tenantDisplayName: string; tenantTimezone: string }>;

function CampusHeader({ campus, detail = false, backPageHref }: { campus: CampusDisplay; detail?: boolean;backPageHref?:string }) {
  const query = "?tenant=" + encodeURIComponent(campus.tenantSlug);
  return <>
    <LearnerSurfaceHeader campusLabel={campus.tenantDisplayName}><StudentSessionActions /></LearnerSurfaceHeader>
    {detail && <nav aria-label="Opportunity navigation" className="learner-detail-back">
      <Link href={"/opportunities" + query} prefetch={false} className={linkStyle}>All opportunities</Link>
      {backPageHref && <Link href={backPageHref} prefetch={false} className={linkStyle}>Back to this list page</Link>}
    </nav>}
  </>;
}

export function OpportunityCollectionPage({ campus, opportunities, complete, pagination,showLocalSave=false,hostedType,ordinaryBoard }: {
  campus: CampusDisplay; opportunities: readonly OpportunityCollectionItem[]; complete: boolean; pagination?:Readonly<{afterId:string|null;nextAfterId:string|null}>;showLocalSave?:boolean; hostedType?: OpportunityType | null; ordinaryBoard?:Readonly<{initial:OrdinaryBoardPage;action:OrdinaryBoardAction}>;
}) {
  const hosted = hostedType !== undefined;
  return <StudentShell className="learner-opportunity-board">
      <CampusHeader campus={campus} />
      <CampusHomeNavigation tenantSlug={campus.tenantSlug} currentPage="opportunities" showLocalSave={showLocalSave && !hosted} localReadOnlyProof={hosted} showLocalHostedOpportunities={hosted} />
      <PageMast kind="opportunities">Opportunities</PageMast>
      {hosted && <DemoNotice><p className="cp-caption">Fictional test opportunities. Applications and saving are disabled.</p></DemoNotice>}
      {!ordinaryBoard&&!complete && <p role="status" className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">This list may be incomplete. Not all opportunities could be checked.</p>}
      {!hosted&&ordinaryBoard?<OrdinaryOpportunityList key={campus.tenantSlug+":"+JSON.stringify(ordinaryBoard.initial.filters)} tenantSlug={campus.tenantSlug} tenantTimezone={campus.tenantTimezone} initial={ordinaryBoard.initial} action={ordinaryBoard.action}/>:<OpportunityList key={campus.tenantSlug+":"+String(pagination?.afterId??"")+":"+String(hostedType??"")} items={opportunities} tenantSlug={campus.tenantSlug} tenantTimezone={campus.tenantTimezone} complete={complete} pagination={pagination} hostedType={hostedType}/>}
    </StudentShell>;
}

export function OpportunityDetailPage({ campus, opportunity, saveControl, reportControl,backPageHref,hostedReadOnly=false }: {
  campus: CampusDisplay; opportunity: OpportunityDetail | Omit<OpportunityDetail,"applicationUrl"|"applicationMethod">;
  saveControl?: LocalSaveControl; reportControl?: ReactNode; backPageHref?:string; hostedReadOnly?:boolean;
}) {
  return <main className="learner-opportunity-detail min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10">
    <div className="learner-surface-inner">
      <CampusHeader campus={campus} detail backPageHref={backPageHref}/>
      {hostedReadOnly && <CampusHomeNavigation tenantSlug={campus.tenantSlug} currentPage="opportunities" localReadOnlyProof showLocalHostedOpportunities />}
      <CampusCard as="article" variant="list" data-offer={opportunity.type} className="learner-reading-card">
        <p className="learner-opportunity-type cp-caption"><Icon name="opportunities" /><span>{labels[opportunity.type]}</span></p>
        <h1 className="cp-h1 mt-3 wrap-anywhere">{opportunity.title}</h1>
        <p className="mt-3 text-slate-700 wrap-anywhere">{opportunity.providerName}</p>
        {!hostedReadOnly && saveControl && <LocalSaveToggle key={saveControl.proof} initial={saveControl} showMeLink/>}
        <p className="learner-opportunity-deadline cp-caption"><Icon name="events"/> <span>Deadline: <time dateTime={opportunity.deadline.toISOString()}>{deadlineLabel(opportunity.deadline, campus.tenantTimezone)}</time></span></p>
        {opportunity.state === "expired" && <p role="status" className="mt-5 rounded-lg bg-slate-100 p-4 font-semibold">Expired — the application deadline has passed.</p>}
        <section className="mt-8 border-t border-slate-200 pt-6"><h2 className="text-lg font-semibold">About this opportunity</h2><p className="mt-3 whitespace-pre-wrap leading-7 wrap-anywhere">{opportunity.description}</p></section>
        <section className="mt-6"><h2 className="text-lg font-semibold">Eligibility</h2><p className="mt-3 whitespace-pre-wrap leading-7 wrap-anywhere">{opportunity.eligibility}</p></section>
        {hostedReadOnly
        ? <DemoNotice><p className="cp-caption">This listing is fictional. There is no external application in this test.</p></DemoNotice>
        : "applicationMethod" in opportunity && <section className="mt-6"><h2 className="text-lg font-semibold">Application method</h2><p className="mt-3 whitespace-pre-wrap leading-7 wrap-anywhere">{opportunity.applicationMethod}</p>
          {opportunity.state === "active" && <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="mb-2 text-sm text-slate-700">You will leave CampusHub and visit the external application website.</p>
            <a href={opportunity.applicationUrl} rel="noreferrer noopener" className={linkStyle}>Continue to external application</a>
          </div>}
        </section>}
      </CampusCard>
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
