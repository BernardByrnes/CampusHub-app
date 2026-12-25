import Link from "next/link";
import { StudentSessionActions } from "@/components/auth/student-session-actions";
import { CampusHomeNavigation } from "@/components/campus-home/campus-home-navigation";
import type { OpportunityCollectionItem, OpportunityDetail } from "@/application/opportunities/read-opportunity";
import type { OpportunityType } from "@/domain/opportunities/opportunity-vocabulary";

const labels: Record<OpportunityType, string> = {
  internship: "Internship", scholarship: "Scholarship", fellowship: "Fellowship",
  graduate_role: "Graduate role", competition: "Competition", hackathon: "Hackathon",
  volunteering: "Volunteering", campus_role: "Campus role",
};
const linkStyle = "inline-flex min-h-11 items-center rounded-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950";
type CampusDisplay = Readonly<{ tenantSlug: string; tenantDisplayName: string; tenantTimezone: string }>;

function deadlineLabel(deadline: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone, day: "numeric", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", timeZoneName: "short",
  }).format(deadline);
}

function CampusHeader({ campus, detail = false }: { campus: CampusDisplay; detail?: boolean }) {
  const query = "?tenant=" + encodeURIComponent(campus.tenantSlug);
  return <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
    <div className="min-w-0">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-600">CampusHub</p>
      <p className="mt-2 text-sm text-slate-600 wrap-anywhere">{campus.tenantDisplayName}</p>
    </div>
    <div className="flex flex-wrap items-center gap-4">
      {detail ? <Link href={"/opportunities" + query} className={linkStyle}>All opportunities</Link> : null}
      <StudentSessionActions />
    </div>
  </header>;
}

export function OpportunityCollectionPage({ campus, opportunities, complete }: {
  campus: CampusDisplay; opportunities: readonly OpportunityCollectionItem[]; complete: boolean;
}) {
  return <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10">
    <div className="mx-auto max-w-3xl">
      <CampusHeader campus={campus} />
      <CampusHomeNavigation tenantSlug={campus.tenantSlug} currentPage="opportunities" />
      <h1 className="text-4xl font-semibold tracking-tight">Opportunities</h1>
      <p className="mt-3 leading-7 text-slate-700">Explore internships, scholarships, competitions and other opportunities available to you.</p>
      {!complete && <p role="status" className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">This list may be incomplete. Not all opportunities could be checked.</p>}
      {opportunities.length === 0 ? <p className="mt-8 rounded-xl border border-slate-200 bg-white p-5 text-slate-700">{complete ? "No active opportunities are available to you right now." : "No eligible opportunities were found in the checked results."}</p> :
        <ul className="mt-8 space-y-4">
          {opportunities.map(item => <li key={item.id} className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">{labels[item.type]}</p>
            <h2 className="mt-1 text-xl font-semibold wrap-anywhere"><Link className={linkStyle} href={"/opportunities/" + encodeURIComponent(item.id) + "?tenant=" + encodeURIComponent(campus.tenantSlug)}>{item.title}</Link></h2>
            <p className="text-sm text-slate-700 wrap-anywhere">{item.providerName}</p>
            <p className="mt-4 text-sm font-medium text-slate-700">Deadline: <time dateTime={item.deadline.toISOString()}>{deadlineLabel(item.deadline, campus.tenantTimezone)}</time></p>
          </li>)}
        </ul>}
    </div>
  </main>;
}

export function OpportunityDetailPage({ campus, opportunity }: { campus: CampusDisplay; opportunity: OpportunityDetail }) {
  return <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10">
    <div className="mx-auto max-w-3xl">
      <CampusHeader campus={campus} detail />
      <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">{labels[opportunity.type]}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight wrap-anywhere sm:text-4xl">{opportunity.title}</h1>
        <p className="mt-3 text-slate-700 wrap-anywhere">{opportunity.providerName}</p>
        <p className="mt-5 font-medium text-slate-700">Deadline: <time dateTime={opportunity.deadline.toISOString()}>{deadlineLabel(opportunity.deadline, campus.tenantTimezone)}</time></p>
        {opportunity.state === "expired" && <p role="status" className="mt-5 rounded-lg bg-slate-100 p-4 font-semibold">Expired — the application deadline has passed.</p>}
        <section className="mt-8 border-t border-slate-200 pt-6"><h2 className="text-lg font-semibold">About this opportunity</h2><p className="mt-3 whitespace-pre-wrap leading-7 wrap-anywhere">{opportunity.description}</p></section>
        <section className="mt-6"><h2 className="text-lg font-semibold">Eligibility</h2><p className="mt-3 whitespace-pre-wrap leading-7 wrap-anywhere">{opportunity.eligibility}</p></section>
        <section className="mt-6"><h2 className="text-lg font-semibold">Application method</h2><p className="mt-3 whitespace-pre-wrap leading-7 wrap-anywhere">{opportunity.applicationMethod}</p>
          {opportunity.state === "active" && <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
            <p className="mb-2 text-sm text-slate-700">You will leave CampusHub and visit the external application website.</p>
            <a href={opportunity.applicationUrl} rel="noreferrer noopener" className={linkStyle}>Continue to external application</a>
          </div>}
        </section>
      </article>
    </div>
  </main>;
}

export function OpportunitiesUnavailable({ error = false }: { error?: boolean }) {
  return <main className="min-h-screen bg-slate-50 px-4 py-10 text-slate-950">
    <div className="mx-auto max-w-xl rounded-xl border border-slate-200 bg-white p-6">
      <h1 className="text-2xl font-semibold">Opportunities unavailable</h1>
      <p className="mt-3 leading-7 text-slate-700">{error ? "We could not load opportunities right now. Please try again." : "This opportunity or campus view is not available."}</p>
      <Link className={linkStyle + " mt-4"} href="/">Campus Home</Link>
    </div>
  </main>;
}
