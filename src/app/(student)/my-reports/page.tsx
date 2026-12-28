import Link from "next/link";
import {headers} from "next/headers";
import {notFound} from "next/navigation";
import {connection} from "next/server";
import {StudentSessionActions} from "@/components/auth/student-session-actions";
import {LocalMyReportReference} from "@/components/campus-home/local-my-report-reference";
import {LocalModerationForm,type State} from "@/components/campus-home/local-moderation-form";
import {localModerationFields} from "@/domain/content/local-moderation";
import {readLocalModerationView,actLocalModeration} from "@/server/publications/local-moderation";
export const metadata={title:"My reports | CampusHub",robots:{index:false,follow:false}};
const labels={pending:"Pending review",closed:"Closed",held_content:"Notice held from local student view",held_independent:"Held for independent review"} as const;
const category=(s:string)=>s.replaceAll("_"," ");
export default async function MyReports({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();const q=await searchParams;if(q&&Object.keys(q).some(k=>k!=="tenant"))notFound();
 const hint=typeof q?.tenant==="string"?q.tenant:q?.tenant===undefined?undefined:"";
 const data=await readLocalModerationView(await headers(),hint,"student");if(!data)notFound();
 const tenant=data.tenant;
 async function complain(_previous:State,form:FormData):Promise<State>{
 "use server";
 const v=localModerationFields(form,["target","reason"]);if(!v)return "invalid";
 return actLocalModeration(await headers(),{kind:"complaint",tenant,target:v.target,reason:v.reason});
 }
 return <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10"><div className="mx-auto max-w-3xl">
 <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b pb-4"><div><p className="font-semibold">CampusHub</p><p className="text-sm">{data.label}</p></div><StudentSessionActions/></header>
 <h1 className="text-3xl font-semibold">My reports</h1><p className="mt-2 rounded bg-amber-50 p-3 text-sm leading-6 text-amber-950">Local test with fictional accounts. Your reports and receipts are private. A complaint about an administrator cannot be reviewed by that administrator. No external message, safety service or actual case handling is initiated.</p>
 <section className="my-6 rounded-xl border border-slate-200 bg-white p-4 sm:p-6"><h2 className="text-xl font-semibold">Your reports</h2>{!data.rows.length?<p role="status" className="mt-3 text-sm">No reports submitted yet.</p>:<ul className="mt-3 grid gap-3">{data.rows.map(r=><li key={r.caseId} className="min-w-0 rounded border p-3"><p className="font-semibold">{r.kind==="notice"?"Publication report":"Administrator complaint"}</p><p className="mt-1 text-sm capitalize">{category(r.category)}</p><LocalMyReportReference reference={r.caseId}/><p className="mt-2 font-semibold">{labels[r.status]}</p>{r.status==="held_independent"&&<p className="text-sm">No independent fictional administrator is currently eligible. No external escalation was sent.</p>}</li>)}</ul>}</section>
 <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6"><h2 className="mb-3 text-xl font-semibold">Raise a complaint about an administrator</h2><LocalModerationForm mode="complaint" action={complain}/></section>
 <Link href={"/?tenant="+encodeURIComponent(tenant)} className="mt-5 inline-flex min-h-11 items-center font-semibold underline">Back to Campus Home</Link>
 </div></main>;
}
