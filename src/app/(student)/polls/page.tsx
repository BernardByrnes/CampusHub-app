import { PageMast } from "@/components/ui/campus-print-v2/layout";
import { Brand } from "@/components/ui/brand";
import Link from "next/link";
import type {Metadata} from "next";
import {headers} from "next/headers";
import {connection} from "next/server";
import {notFound} from "next/navigation";
import {StudentSessionActions} from "@/components/auth/student-session-actions";
import {LocalPollForm} from "@/components/polls/local-poll-form";
import {readLocalPolls} from "@/server/polls/local-poll";
export const metadata:Metadata={title:"Campus polls | CampusHub",robots:{index:false,follow:false}};
export default async function LocalPollPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();const q=await searchParams;if(q&&Object.keys(q).some(k=>k!=="tenant"))notFound();
 const tenant=typeof q?.tenant==="string"?q.tenant:q?.tenant===undefined?undefined:"",v=await readLocalPolls(await headers(),tenant);
 if(v.status!=="ready")notFound();
 return <main className="poll-screen min-h-screen bg-slate-50 p-3 text-slate-950 sm:p-6"><div className="mx-auto max-w-3xl">
 <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4"><div><p className="brand-line"><Brand /></p><p className="text-sm text-slate-600">{v.label}</p></div><StudentSessionActions/></header>
 <PageMast kind="polls">Campus polls</PageMast><p className="my-4 rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-950">Local test · Fictional polls only. One response per eligible student. No names, individual responses or live results. Closed totals may be withheld.</p>
 {v.canCreate&&<details className="mb-4 rounded-xl border border-slate-300 bg-white p-4"><summary className="min-h-11 cursor-pointer font-semibold">Create a poll</summary><LocalPollForm tenant={v.tenant} operation="create"/></details>}
 {!v.polls.length&&<p className="rounded-xl border border-slate-200 bg-white p-4">No polls are available at the moment.</p>}
 {v.polls.map(p=><section key={p.id} className="cp-poll mb-4 min-w-0 rounded-xl border border-slate-200 bg-white p-4"><p className="text-sm font-medium uppercase tracking-wider text-slate-600">{p.status}</p><h2 className="mt-2 text-xl font-semibold wrap-anywhere">{p.question}</h2>
 {p.status!=="open"||!p.canVote?<ul className="mt-3 space-y-2">{p.options.map((o,i)=><li key={i} className="wrap-anywhere rounded bg-slate-50 p-2">{o}{p.result&&<strong className="ml-2">{p.result.counts[i]}</strong>}</li>)}</ul>:null}
 {p.status==="closed"&&(p.result?<p className="mt-3 font-semibold">Aggregate responses: {p.result.total}</p>:<p className="mt-3 rounded bg-slate-100 p-3 font-medium">Results withheld to protect response privacy.</p>)}
 {p.voted&&<p className="mt-3 rounded bg-sky-50 p-3 font-medium">Your response has been recorded. No response choice is displayed.</p>}
 {p.status==="open"&&<p className="mt-3 text-sm text-slate-600">Results are not shown until this poll is closed.</p>}
 {p.canEdit&&<details className="mt-3"><summary className="min-h-11 cursor-pointer font-semibold">Edit draft</summary><LocalPollForm key={p.version} tenant={v.tenant} operation="edit" poll={p}/></details>}
 {p.canTransition&&<LocalPollForm key={p.version+p.status} tenant={v.tenant} operation={p.status==="draft"?"open":"close"} poll={p}/>}
 {p.canVote&&<LocalPollForm key={p.version} tenant={v.tenant} operation="vote" poll={p}/>}
 </section>)}
 <Link href={"/?tenant="+encodeURIComponent(v.tenant)} className="inline-flex min-h-11 items-center font-semibold underline">Campus Home</Link>
 </div></main>
}
