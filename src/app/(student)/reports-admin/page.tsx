import { Brand } from "@/components/ui/brand";
import Link from "next/link";
import {headers} from "next/headers";
import {connection} from "next/server";
import {notFound} from "next/navigation";
import {StudentSessionActions} from "@/components/auth/student-session-actions";
import {LocalReportReferenceLookup} from "@/components/campus-home/local-report-reference-lookup";
import {LocalModerationForm,type State} from "@/components/campus-home/local-moderation-form";
import {localModerationFields} from "@/domain/content/local-moderation";
import {readLocalModerationView,actLocalModeration} from "@/server/publications/local-moderation";
export const metadata={title:"Reports | CampusHub",robots:{index:false,follow:false}};
function label(s:string){return s.replaceAll("_"," ")}
export default async function ReportsAdmin({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();const q=await searchParams;if(q&&Object.keys(q).some(k=>k!=="tenant"))notFound();
 const hint=typeof q?.tenant==="string"?q.tenant:q?.tenant===undefined?undefined:"";
 const data=await readLocalModerationView(await headers(),hint,"admin");if(!data)notFound();
 const tenant=data.tenant,pending=data.rows.filter(r=>r.status==="pending"),closed=data.rows.filter(r=>r.status!=="pending");
 const seriousPanel=process.env.CAMPUSHUB_LOCAL_SERIOUS_REPORT_PHASE==="fictional-v1"?await import("@/components/opportunities/serious-report-panels"):null;
 const seriousRows=seriousPanel?await (await import("@/server/opportunities/local-serious-report")).readSeriousCases(await headers(),tenant,"admin"):null;
 return <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10"><div className="mx-auto max-w-4xl">
 <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b pb-4"><div><p className="brand-line"><Brand /></p><p className="text-sm">{data.label} · {data.kind==="primary"?"Primary":"Alternate"} fictional administrator</p></div><StudentSessionActions/></header>
 <h1 className="text-3xl font-semibold">Reports</h1><p className="mt-2 rounded bg-amber-50 p-3 text-sm leading-6 text-amber-950">Fictional local queue. Reporter identities, private notes and contact details are not shown. Conflicts are excluded from your queue. No live moderation or urgent safety handling.</p>
 <LocalReportReferenceLookup key={tenant} visibleReferences={data.rows.map(r=>r.caseId)} visibleSeriousReferences={seriousRows?.map(r=>r.caseId)}/>
 {seriousPanel?await seriousPanel.SeriousCasePanel({tenant,role:"admin",visibleRows:seriousRows}):null}
 <section className="my-6"><h2 className="text-xl font-semibold">{process.env.CAMPUSHUB_LOCAL_SERIOUS_REPORT_PHASE==="fictional-v1"?"Pending ordinary reports":"Pending reports"} ({pending.length})</h2>{!pending.length?<p role="status" className="mt-3 rounded-lg bg-white p-3 text-sm">{process.env.CAMPUSHUB_LOCAL_SERIOUS_REPORT_PHASE==="fictional-v1"?"No eligible pending ordinary reports.":"No eligible pending reports."}</p>:<ul className="mt-3 grid gap-4">{pending.map(r=>{
 const caseId=r.caseId,version=r.version;
 async function dismiss(_previous:State,form:FormData):Promise<State>{"use server";const v=localModerationFields(form,["reason","confirm"]);if(!v)return "invalid";return actLocalModeration(await headers(),{kind:"decision",tenant,caseId,version,action:"dismiss",reason:v.reason,confirm:v.confirm==="yes"})}
 async function hold(_previous:State,form:FormData):Promise<State>{"use server";const v=localModerationFields(form,["reason","confirm"]);if(!v)return "invalid";return actLocalModeration(await headers(),{kind:"decision",tenant,caseId,version,action:"hold",reason:v.reason,confirm:v.confirm==="yes"})}
 return <li key={r.caseId} className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6"><h3 id={"local-report-"+r.caseId} tabIndex={-1} className="scroll-mt-4 rounded-sm text-xl font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-4">{r.kind==="notice"?r.publicationTitle:"Administrator complaint"}</h3><p className="mt-1 text-sm capitalize">{label(r.category)}</p><p className="mt-1 text-sm">Reference: <span className="wrap-anywhere">{r.caseId}</span></p><p className="mt-2 text-sm">{r.kind==="notice"?"Reported version "+r.publicationVersion+" · Current version "+r.currentVersion:"About "+r.target+" administrator"}</p><p className="mt-1 text-xs">Received {new Date(r.receivedAt).toLocaleDateString("en-GB",{timeZone:"Africa/Kampala"})}</p>
 {r.kind==="notice"&&r.publicationVersion!==r.currentVersion?<p className="mt-3 text-sm">The content has changed. No action on this stale case is permitted.</p>:<div className="mt-4 grid gap-3 sm:grid-cols-2"><details className="rounded border p-3"><summary className="min-h-11 cursor-pointer font-semibold">Review and close</summary><LocalModerationForm mode="dismiss" action={dismiss}/></details>{r.canHold&&<details className="rounded border p-3"><summary className="min-h-11 cursor-pointer font-semibold">Temporary local hold</summary><LocalModerationForm mode="hold" action={hold}/></details>}</div>}
 </li>})}</ul>}</section>
 <section><h2 className="text-xl font-semibold">{process.env.CAMPUSHUB_LOCAL_SERIOUS_REPORT_PHASE==="fictional-v1"?"Other ordinary reports":"Other reports"} ({closed.length})</h2>{!closed.length?<p className="mt-2 text-sm">{process.env.CAMPUSHUB_LOCAL_SERIOUS_REPORT_PHASE==="fictional-v1"?"No completed ordinary reports.":"No completed reports."}</p>:<ul className="mt-3 grid gap-2">{closed.map(r=><li key={r.caseId} className="min-w-0 rounded border bg-white p-3"><h3 id={"local-report-"+r.caseId} tabIndex={-1} className="scroll-mt-4 rounded-sm font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-4">{r.kind==="notice"?r.publicationTitle:"Administrator complaint"}</h3><p className="text-sm font-semibold">{r.status==="closed"?"Closed":r.status==="held_content"?"Notice held from local student view":"Held for independent review"}</p>{r.decisionReason&&<p className="text-sm capitalize">Decision: {label(r.decisionReason)}</p>}<p className="text-xs wrap-anywhere">{r.caseId}</p></li>)}</ul>}</section>
 <Link href="/select-university" className="mt-5 inline-flex min-h-11 items-center font-semibold underline">Choose university</Link>
 </div></main>;
}
