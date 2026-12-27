import type {Metadata} from "next";
import {headers} from "next/headers";
import {notFound} from "next/navigation";
import {connection} from "next/server";
import {StudentSignOutSubmit} from "@/components/auth/student-sign-out-submit";
import {signOutAction} from "@/server/auth/actions";
import {readLocalRegistrationPending} from "@/server/auth/local-registration";
export const metadata:Metadata={title:"Pending university membership | CampusHub",robots:{index:false,follow:false}};
export default async function LocalRegistrationCampusPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();const q=await searchParams;if(q&&Object.keys(q).some(k=>k!=="tenant"))notFound();
 const slug=q?.tenant;if(slug!==undefined&&typeof slug!=="string")notFound();
 const v=await readLocalRegistrationPending(await headers(),slug);if(!v)notFound();
 return <main className="min-h-screen bg-slate-50 p-3 text-slate-950 sm:p-6"><div className="mx-auto max-w-3xl">
 <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4"><div><p className="font-semibold uppercase tracking-widest text-slate-700">CampusHub</p><p className="text-sm text-slate-600">{v.label}</p></div><form action={signOutAction}><StudentSignOutSubmit idleLabel="Sign out"/></form></header>
 <h1 className="text-3xl font-semibold wrap-anywhere">Welcome to {v.label}</h1><p className="my-4 rounded-lg bg-amber-50 p-3 text-sm leading-6">Email verified · University membership is not verified. You can see public campus information while waiting for membership approval. Private student features remain unavailable.</p>
 <h2 className="text-xl font-semibold">Public campus notices</h2>
 {v.notices.length===0?<p className="mt-3 rounded-xl bg-white p-4">No public notices are available.</p>:v.notices.map((n,i)=><article key={i} className="mt-3 rounded-xl border border-slate-200 bg-white p-4"><h3 className="font-semibold wrap-anywhere">{n.title}</h3><p className="mt-2 whitespace-pre-wrap wrap-anywhere">{n.body}</p></article>)}
 <p className="mt-4 rounded bg-slate-100 p-3 text-sm">University membership requests and review will be available through the existing membership workflow when enabled.</p>
 </div></main>
}