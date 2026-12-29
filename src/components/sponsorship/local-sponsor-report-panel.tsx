import {CampusCard} from "@/components/ui/campus-controls";
import type {LocalSponsorMetricReport} from "@/domain/sponsorship/local-sponsor-report";
import styles from "./local-sponsor-report.module.css";

export type LocalSponsorReportContext=Readonly<{
  university:string;campaign:string;sponsor:string;
  startsAt:string;startLabel:string;endsAt:string;endLabel:string;checkedAt:string;checkedLabel:string;
}>;

/** Presentation only. The existing authorized reader computes and masks all numbers. */
export function LocalSponsorReportPanel({metrics,context}:{metrics:LocalSponsorMetricReport;context:LocalSponsorReportContext|null}){
  const identity=(metrics.status==="ready"||metrics.status==="suppressed")?context:null;
  return <CampusCard variant="receipt" aria-label="Campaign report" className={styles.report+" mt-4 min-w-0 text-sm wrap-anywhere sm:p-4"}>
    <h2 className="text-lg font-semibold">Campaign report</h2>
    <p className="mt-2 text-slate-700">Fictional whole-flight example only. No real adverts, tracking, individual activity or sponsor login.</p>
    {identity&&<dl className="mt-4 grid min-w-0 gap-3 border-b border-slate-200 pb-4 sm:grid-cols-2">
      <div><dt className="font-semibold">University</dt><dd>{identity.university}</dd></div>
      <div><dt className="font-semibold">Campaign</dt><dd>{identity.campaign}</dd></div>
      <div><dt className="font-semibold">Sponsor</dt><dd>{identity.sponsor}</dd></div>
      <div><dt className="font-semibold">Whole campaign window</dt><dd><time dateTime={identity.startsAt}>{identity.startLabel}</time> to <time dateTime={identity.endsAt}>{identity.endLabel}</time></dd></div>
      <div><dt className="font-semibold">Snapshot checked at</dt><dd><time dateTime={identity.checkedAt}>{identity.checkedLabel}</time></dd></div>
    </dl>}
    {metrics.status==="ready"&&identity?<>
      <dl className="mt-4 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="min-w-0 rounded-lg bg-slate-50 p-3"><dt className="font-semibold text-slate-700">Views</dt><dd className="mt-1 text-2xl font-bold">{new Intl.NumberFormat("en-GB").format(metrics.views)}</dd></div>
        <div className="min-w-0 rounded-lg bg-slate-50 p-3"><dt className="font-semibold text-slate-700">Clicks</dt><dd className="mt-1 text-2xl font-bold">{new Intl.NumberFormat("en-GB").format(metrics.clicks)}</dd></div>
        <div className="min-w-0 rounded-lg bg-slate-50 p-3"><dt className="font-semibold text-slate-700">Click-through rate</dt><dd className="mt-1 text-2xl font-bold">{new Intl.NumberFormat("en-GB",{style:"percent",maximumFractionDigits:1}).format(metrics.clickThroughRate)}</dd></div>
      </dl>
      <p className="mt-3 text-xs leading-5 text-slate-600">Views are eligible recorded impressions. Clicks count an eligible impression once if clicked. Rate = clicks divided by views. Staff, preview and automated facts are excluded.</p>
    </>:<p className="mt-3 rounded-lg bg-slate-100 p-3 font-semibold">{metrics.status==="suppressed"?"Report withheld: not enough fictional audience evidence to share totals.":metrics.status==="pending"?"Report may be available after the campaign ends if coverage is complete.":"A verified complete fictional report is unavailable."}</p>}
    <p className="mt-4 text-xs text-slate-600">Private local preview only. This snapshot is not an audited report or authorization to export or share it.</p>
  </CampusCard>;
}
