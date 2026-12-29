import { Brand } from "@/components/ui/brand";
import Link from "next/link";
import {headers} from "next/headers";
import {connection} from "next/server";
import {notFound} from "next/navigation";
import {StudentSessionActions} from "@/components/auth/student-session-actions";
import {LocalMyReportReference} from "@/components/campus-home/local-my-report-reference";
import {LocalPrivacyRequestForm,type PrivacyFormState} from "@/components/privacy/local-privacy-request-form";
import {privacyRequestLabels} from "@/domain/privacy/local-privacy-request";
import {localModerationFields} from "@/domain/content/local-moderation";
import {readLocalPrivacyRequests,submitLocalPrivacyRequest} from "@/server/privacy/local-privacy-requests";
export const metadata={title:"Privacy & my data | CampusHub",robots:{index:false,follow:false}};
export default async function PrivacyPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();const q=await searchParams;if(!q||Object.keys(q).length!==1||typeof q.tenant!=="string")notFound();
 const data=await readLocalPrivacyRequests(await headers(),q.tenant);if(!data)notFound();const tenant=data.tenant;
 async function request(_prev:PrivacyFormState,form:FormData):Promise<PrivacyFormState>{"use server";const x=localModerationFields(form,["kind","confirm"]);if(!x)return "invalid";return submitLocalPrivacyRequest(await headers(),{tenant,kind:x.kind,confirm:x.confirm==="yes"})}
 return <main className="cp-record cp-personal min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10"><div className="mx-auto max-w-3xl">
 <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b pb-4"><div><p className="brand-line"><Brand /></p><p className="text-sm wrap-anywhere">{data.label}</p></div><StudentSessionActions/></header>
 <h1 className="text-3xl font-semibold wrap-anywhere">Privacy &amp; my data</h1><p className="mt-3 rounded bg-amber-50 p-3 text-sm leading-6 text-amber-950">Fictional local privacy demonstration. This is a draft explanation, not an approved university privacy notice or a live statutory rights service.</p>
 <section className="my-6 rounded-xl border bg-white p-4 sm:p-6"><h2 className="text-xl font-semibold">How CampusHub uses information</h2><ul className="mt-3 space-y-2 text-sm leading-6"><li><strong>Account:</strong> contact and selected university are needed for initial access. Contact verification is not proof of university membership.</li><li><strong>Membership:</strong> additional academic details are requested only when necessary for affiliation checks or a feature.</li><li><strong>Access:</strong> your university information and private receipts are scoped. Roles have limited duties; ordinary university reports are confidential.</li><li><strong>Participation:</strong> polls and sponsorship reporting use separate eligibility and aggregate display in this local model. Actual data practices, retention and responsible contacts require approval before rollout.</li></ul><p className="mt-3 text-sm">No real ID document, actual private data, payment or contact should be entered here.</p></section>
 <section className="my-6 rounded-xl border bg-white p-4 sm:p-6"><h2 className="mb-3 text-xl font-semibold">Request help with your data</h2><p className="mb-3 text-sm leading-6">Choose one request type. This demonstration records a private request and reference only; no information is exported, corrected, erased or restricted automatically.</p><LocalPrivacyRequestForm action={request}/></section>
 <section className="my-6 rounded-xl border bg-white p-4 sm:p-6"><h2 className="text-xl font-semibold">My private requests ({data.rows.length})</h2>{data.rows.length===0?<p role="status" className="mt-3 text-sm">No privacy requests submitted yet.</p>:<ul className="mt-3 grid gap-3">{data.rows.map(r=><li key={r.reference} className="min-w-0 rounded border p-3"><h3 className="font-semibold">{privacyRequestLabels[r.kind]}</h3><p className="mt-1 text-sm">Received · fictional receipt only</p><p className="text-xs">Submitted {new Date(r.receivedAt).toLocaleString("en-GB",{timeZone:data.timezone,dateStyle:"medium",timeStyle:"short"})}</p><LocalMyReportReference reference={r.reference}/></li>)}</ul>}<p className="mt-4 text-sm">No live response deadline, administrative decision or completed rights action is confirmed. A real service needs approved identity checks, responsible contacts and lawful processing.</p></section>
 <Link href={"/?tenant="+encodeURIComponent(tenant)} className="inline-flex min-h-11 items-center font-semibold underline">Back to Campus Home</Link>
 </div></main>
}
