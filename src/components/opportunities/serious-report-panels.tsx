import Link from "next/link";
import {headers} from "next/headers";
import {readSeriousCases,actSeriousReport,readSeriousReportControl,type SeriousCase} from "@/server/opportunities/local-serious-report";
import {LocalMyReportReference} from "@/components/campus-home/local-my-report-reference";
import {CampusCard} from "@/components/ui/campus-controls";
import {localModerationFields} from "@/domain/content/local-moderation";
import {seriousStatusLabel,type SeriousOperation} from "@/domain/content/local-serious-report";
import {SeriousReportForm,type SeriousFormState} from "./local-serious-report-form";
export async function SeriousOpportunityReport({tenant,id}:{tenant:string;id:string}){
 const c=await readSeriousReportControl(await headers(),tenant,id);if(!c)return null;const version=c.version;
 async function report(_prev:SeriousFormState,form:FormData):Promise<SeriousFormState>{"use server";const x=localModerationFields(form,["reason","note","confirm"]);if(!x)return "invalid";return actSeriousReport(await headers(),{operation:"report",tenant,id,version,reason:x.reason,note:x.note.trim()||null,confirm:x.confirm==="yes"})}
 return <section className="mt-8 min-w-0 rounded-xl border border-slate-300 bg-white p-4"><h2 className="text-lg font-semibold">Report suspected financial harm</h2><p className="my-2 text-sm">Fictional local exercise only. A report is a confidential concern, not a finding of wrongdoing. No payment, external contact or emergency response.</p>{c.received?<p role="status" className="text-sm">Your report has been received.</p>:<SeriousReportForm mode="report" action={report}/>}<Link className="mt-3 inline-flex min-h-11 items-center font-semibold underline" href={"/my-reports?tenant="+encodeURIComponent(tenant)}>My reports</Link></section>
}
export async function SeriousCasePanel({tenant,role,visibleRows}:{tenant:string;role:"student"|"admin";visibleRows?:readonly SeriousCase[]|null}){
 const rows=visibleRows===undefined?await readSeriousCases(await headers(),tenant,role):visibleRows;if(!rows)return null;
 return <section className="my-6 min-w-0"><h2 className="text-xl font-semibold">Financial-harm reports and appeals</h2><p className="mt-2 text-sm">Fictional local review only. Reports do not automatically remove content. An appeal goes to a different eligible reviewer; if none is available it remains awaiting independent review. Reopening requires separately approved follow-up.</p>
 {!rows.length?<p className="mt-3 text-sm" role="status">No eligible financial-harm reports.</p>:<ul className="mt-3 grid gap-3">{rows.map(row=>{const id=row.caseId,version=row.version,mode:SeriousOperation=role==="student"?"appeal":row.status==="appeal_pending"?"appeal_review":"review";
 async function action(_prev:SeriousFormState,form:FormData):Promise<SeriousFormState>{"use server";const x=localModerationFields(form,["reason","confirm"]);if(!x)return "invalid";return actSeriousReport(await headers(),{operation:mode,tenant,id,version,reason:x.reason,note:null,confirm:x.confirm==="yes"})}
 return <CampusCard as="li" variant="receipt" key={id} className="min-w-0"><h3 id={"local-serious-report-"+id} tabIndex={-1} className="scroll-mt-4 rounded-sm text-base font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-4">{row.title??"Your confidential concern"}</h3><p className="my-2 text-sm">{row.category==="payment_requested"?"A payment was requested":"Suspected scam"}</p><p className="font-medium text-sm" role="status">{seriousStatusLabel(row.status)}</p>{role==="student"?<LocalMyReportReference reference={id}/>:<p className="my-2 break-all text-xs">Reference: {id}</p>}{(row.canReview||row.canAppeal)&&<details className="mt-3"><summary className="min-h-11 cursor-pointer font-semibold">{role==="student"?"Appeal this decision":mode==="review"?"Review this serious report":"Independently review appeal"}</summary><SeriousReportForm mode={mode} action={action}/></details>}</CampusCard>})}</ul>}</section>
}
