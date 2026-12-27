import type {ExampleTenant} from "@/domain/fictional-local/affiliation-fixture";
export type FictionalNoticeAggregate=Readonly<{title:string;reach:number|null;eligible:number|null;rate:number|null}>;
export type FictionalAggregateReport=Readonly<{tenant:ExampleTenant;registered:number|null;verified:number|null;weeklyActive:number|null;returning:number|null;published:number|null;notices:readonly FictionalNoticeAggregate[]}>;
const amount=(value:number|null)=>value===null?"Unavailable":value.toLocaleString("en-GB");
const rate=(value:number|null)=>value===null?"Unavailable":value.toFixed(1)+"%";
/** Server only aggregate summary; no raw activity, individual identifiers or production authorization. */
export function FictionalAggregatePanel({report}:{report:FictionalAggregateReport}){
 const campus=report.tenant==="alpha"?"Fictional Lakeview":"Fictional Hillcrest";
 const cells=[{name:"Registered students",value:report.registered},{name:"Verified students",value:report.verified},{name:"Weekly active",value:report.weeklyActive},{name:"Returning students",value:report.returning},{name:"Published notices",value:report.published}];
 return <section aria-labelledby="analytics-heading" className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 text-slate-950 wrap-anywhere sm:p-6">
 <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-950">Illustrative analytics only · generated from fixed invented records, not actual student tracking or a production reporting policy.</p>
 <h1 id="analytics-heading" className="text-2xl font-semibold sm:text-3xl">Guild overview</h1>
 <p className="mt-2 font-semibold text-teal-900">{campus}</p><p className="my-3 text-sm text-slate-700">One fixed example week compared with the previous week. Figures are scoped to the selected fictional university; small or unknown groups are unavailable.</p>
 <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{cells.map(c=><div key={c.name} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-4"><dt className="text-sm font-semibold">{c.name}</dt><dd className="mt-2 text-2xl font-bold text-teal-950">{amount(c.value)}</dd></div>)}</dl>
 <h2 className="mb-3 mt-6 text-xl font-semibold">Notice performance</h2>
 <p className="mb-3 text-sm text-slate-700">Unique example students who opened a notice compared with its eligible example audience. No student names, individual activity or export.</p>
 {report.notices.length===0?<p>No reportable notices in this fictional example.</p>:<div className="grid gap-3">{report.notices.map(n=><article key={n.title} className="rounded-xl border border-slate-200 p-4"><h3 className="font-semibold">{n.title}</h3><dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3"><div><dt className="text-sm text-slate-700">Reach</dt><dd className="font-semibold">{amount(n.reach)}</dd></div><div><dt className="text-sm text-slate-700">Eligible audience</dt><dd className="font-semibold">{amount(n.eligible)}</dd></div><div><dt className="text-sm text-slate-700">Open rate</dt><dd className="font-semibold">{rate(n.rate)}</dd></div></dl>{n.reach===null&&<p className="mt-3 text-sm text-slate-700">Small or unknown groups are not displayed. No zero is inferred.</p>}</article>)}</div>}
 </section>;
}
