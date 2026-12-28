import { Brand } from "@/components/ui/brand";
import Link from "next/link";
import type {Metadata} from "next";
import {headers} from "next/headers";
import {connection} from "next/server";
import {notFound} from "next/navigation";
import {StudentSessionActions} from "@/components/auth/student-session-actions";
import {readLocalGuildAnalytics} from "@/server/analytics/local-guild-analytics";
export const metadata:Metadata={title:"Fictional Guild overview | CampusHub",robots:{index:false,follow:false}};
const count=(value:number|null)=>value===null?"Unavailable":String(value);
function Metric({label,value,description}:{label:string;value:number|null;description:string}){
 return <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-4"><h2 className="text-base font-semibold text-slate-700">{label}</h2><p className="mt-2 text-3xl font-semibold tracking-tight wrap-anywhere" data-metric-value>{count(value)}</p><p className="mt-2 text-sm leading-6 text-slate-600">{description}</p></article>;
}
export default async function LocalGuildOverviewPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();const q=await searchParams;if(q&&Object.keys(q).some(k=>k!=="tenant"))notFound();
 const tenant=typeof q?.tenant==="string"?q.tenant:q?.tenant===undefined?undefined:"";
 const data=await readLocalGuildAnalytics(await headers(),tenant);if(!data)notFound();
 const m=data.metrics;
 return <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10"><div className="mx-auto max-w-4xl">
 <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4"><div className="min-w-0"><p className="brand-line"><Brand /></p><p className="text-sm text-slate-600 wrap-anywhere">{data.label}</p></div><StudentSessionActions/></header>
 <h1 className="text-3xl font-semibold wrap-anywhere">Fictional Guild overview</h1><p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-950">Local test · Fictional data only. Fixed seven campus-days: {m.periodStart} to before {m.periodEnd} ({m.timezone}). Example test suppression floor {m.exampleFloor}; not a real-world reporting policy. No individual tracking, contact data or exports.</p>
 <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Aggregate membership and activity">
 <Metric label="Registered" value={m.registered} description="Non-closed ordinary fictional student membership records."/>
 <Metric label="Verified" value={m.verified} description="Current verified L2 roster match or stronger fictional records, not proof of real identity."/>
 <Metric label="Weekly active" value={m.weeklyActive} description="Distinct ordinary fictional students with an authenticated activity or open in the fixed seven days."/>
 <Metric label="Returning" value={m.returning} description="Active in both the fixed period and previous seven campus-days."/>
 <Metric label="Published notices" value={m.published} description="Currently published ordinary broad-campus notices or news published during the fixed period."/>
 </div>
 <section aria-labelledby="notice-metrics-heading" className="mt-7 rounded-xl border border-slate-200 bg-white p-4 sm:p-6"><h2 id="notice-metrics-heading" className="text-xl font-semibold">Publication reach and open rates</h2><p className="mt-2 text-sm leading-6 text-slate-600">Reach counts distinct eligible fictional student opens. Open rate uses the known eligible-at-publication snapshot. Repeated opens never inflate reach. Missing, inconsistent or small related groups are unavailable, never zero-filled.</p>
 {m.notices.length===0?<p role="status" className="mt-4 rounded-lg bg-slate-50 p-3 text-sm">{m.published===0?"No eligible currently published notices in this fixed sample.":"Publication metrics are unavailable for this sample."}</p>:<ul className="mt-4 grid gap-3">{m.notices.map((n,i)=><li key={i} className="min-w-0 rounded-lg border border-slate-200 p-3"><h3 className="font-semibold wrap-anywhere">{n.title}</h3><dl className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3"><div><dt className="text-sm text-slate-600">Reach</dt><dd className="font-semibold">{count(n.reach)}</dd></div><div><dt className="text-sm text-slate-600">Eligible at publication</dt><dd className="font-semibold">{count(n.eligible)}</dd></div><div><dt className="text-sm text-slate-600">Open rate</dt><dd className="font-semibold">{n.open_rate===null?"Unavailable":n.open_rate.toFixed(1)+"%"}</dd></div></dl></li>)}</ul>}</section>
 <p className="mt-5 text-sm leading-6 text-slate-700">Staff, tests, automation and preview activity are excluded. This fixed report shows only masked aggregate values; no names, pseudonyms, activity histories or drill-down are available.</p><Link href="/select-university" className="mt-3 inline-flex min-h-11 items-center font-semibold underline">Choose university</Link>
 </div></main>;
}
