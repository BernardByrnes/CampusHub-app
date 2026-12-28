import { Brand } from "@/components/ui/brand";
import Link from "next/link";
import type {Metadata} from "next";
import {headers} from "next/headers";
import {connection} from "next/server";
import {notFound} from "next/navigation";
import {StudentSessionActions} from "@/components/auth/student-session-actions";
import {LocalRenewalReviewForm} from "@/components/profile/local-renewal-review-form";
import {readLocalCurrentnessReviewer} from "@/server/membership/local-affiliation-currentness";
export const metadata:Metadata={title:"Fictional renewal review | CampusHub",robots:{index:false,follow:false}};
export default async function LocalCurrentnessReviewPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();const q=await searchParams;if(q&&Object.keys(q).some(k=>k!=="tenant"))notFound();
 const tenant=typeof q?.tenant==="string"?q.tenant:q?.tenant===undefined?undefined:"",v=await readLocalCurrentnessReviewer(await headers(),tenant);
 if(v.status!=="ready")notFound();
 const labels={not_requested:"No pending renewal",pending:"Renewal awaiting decision",accepted:"Renewal approved",declined:"Renewal declined",new_review_due:"A new review will be needed"};
 return <main className="min-h-screen bg-slate-50 p-3 text-slate-950 sm:p-6"><div className="mx-auto max-w-3xl">
 <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4"><div><p className="brand-line"><Brand /></p><p className="text-sm text-slate-600">{v.label}</p></div><StudentSessionActions/></header>
 <h1 className="text-3xl font-semibold wrap-anywhere">Fictional renewal review</h1><p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-950">Local test · One current scoped fictional case only. No real institution or student verification.</p>
 <section className="mt-5 rounded-xl border border-slate-200 bg-white p-4"><h2 className="text-xl font-semibold">{labels[v.phase]}</h2><p className="mt-2 text-sm leading-6">Recorded assurance: {v.assurance}. Review may restore only the existing assurance with fresh matching evidence; it never grants an administrator role or changes academic facts.</p></section>
 {v.phase==="pending"&&<LocalRenewalReviewForm key={v.version+String(v.canAccept)} tenant={v.tenant} membershipId={v.membershipId} version={v.version} canAccept={v.canAccept}/>}
 <Link href="/select-university" className="mt-5 inline-flex min-h-11 items-center font-semibold underline">Choose university</Link>
 </div></main>
}
