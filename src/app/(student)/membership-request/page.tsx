import { Brand } from "@/components/ui/brand";
import Link from "next/link";
import type {Metadata} from "next";
import {headers} from "next/headers";
import {connection} from "next/server";
import {notFound} from "next/navigation";
import {PendingMembershipForm} from "@/components/profile/pending-membership-form";
import {StudentSessionActions} from "@/components/auth/student-session-actions";
import {readLocalPendingMembership} from "@/server/membership/local-pending-membership";
export const metadata:Metadata={title:"Membership request | CampusHub",robots:{index:false,follow:false}};
export default async function LocalPendingMembershipPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();
 const q=await searchParams;if(q&&Object.keys(q).some(k=>k!=="tenant"))notFound();
 const tenant=typeof q?.tenant==="string"?q.tenant:q?.tenant===undefined?undefined:"";
 const view=await readLocalPendingMembership(await headers(),tenant);
 if(view.status!=="ready")notFound();
 const selected=view.selected;
 return <main className="membership-screen min-h-screen bg-slate-50 p-3 text-slate-950 sm:p-6"><div className="mx-auto max-w-3xl">
  <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4"><div><p className="brand-line"><Brand /></p><p className="text-sm text-slate-600">Local test · Fictional accounts only</p></div><StudentSessionActions/></header>
  <h1 className="text-2xl font-semibold wrap-anywhere sm:text-3xl">Request university membership</h1><p className="mt-2 text-slate-700">{view.boundToSignup?"Your university was selected when you created your account. Choose your campus to request membership. Academic details are optional; they do not prove membership or unlock private access.":"Choose the university where you study, then request membership. Choosing a university does not prove membership or unlock private access."}</p>
  {!view.boundToSignup&&<form method="get" className="mt-5 rounded-xl border border-slate-200 bg-white p-3 sm:p-4"><label htmlFor="university-request" className="block font-semibold">University (required)</label><select required id="university-request" name="tenant" defaultValue={selected?.tenant.slug??""} className="mt-2 min-h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-3 py-2 focus-visible:outline-2 focus-visible:outline-offset-2"><option value="">Choose your university</option>{view.choices.map(t=><option key={t.id} value={t.slug}>{t.label}</option>)}</select><button className="mt-3 min-h-11 min-w-0 max-w-full rounded-lg bg-teal-800 px-3 py-2 font-semibold text-white wrap-anywhere sm:px-4" type="submit">Continue with university</button></form>}
  {selected&&<section className="mt-5" aria-label="Selected university request"><h2 className="text-xl font-semibold">{selected.tenant.label}</h2>
   {selected.existing==="none"?<PendingMembershipForm key={selected.tenant.slug} tenant={selected.tenant.slug} catalogue={selected.catalogue}/>:selected.existing==="pending"&&selected.receipt?<div className="mt-3 rounded-xl border border-teal-200 bg-white p-3 sm:p-4"><h3 className="text-lg font-semibold text-teal-900">Pending membership request</h3><p className="mt-2 text-sm leading-6">Your membership request has been saved and is waiting for university review. You can browse public campus information; private student features and verified membership are not yet available.</p><dl className="mt-4 grid gap-3 sm:grid-cols-2"><div><dt className="font-semibold">Campus</dt><dd>{selected.receipt.campus}</dd></div><div><dt className="font-semibold">Academic unit</dt><dd>{selected.receipt.division}</dd></div><div><dt className="font-semibold">Programme</dt><dd>{selected.receipt.programme}</dd></div><div><dt className="font-semibold">Admission year</dt><dd>{selected.receipt.admissionYear??"Not given"}</dd></div><div><dt className="font-semibold">Study schedule</dt><dd>{selected.receipt.schedule??"Not given"}</dd></div></dl><p className="mt-3 text-sm">Your academic details, if you chose to provide them, come from you and are not verification evidence.</p></div>:<div className="mt-3 rounded-xl border border-slate-200 bg-white p-4"><h3 className="font-semibold">Membership already exists</h3><p className="mt-2 text-sm">A second membership or request will not be created. Use your existing university membership or request.</p></div>}
  </section>}
  {view.boundToSignup&&selected&&<Link href={"/registration-campus?tenant="+encodeURIComponent(selected.tenant.slug)} className="mt-5 inline-flex min-h-11 items-center font-semibold underline">Back to public campus</Link>}
   <p className="mt-6 text-sm text-slate-700">You can review how CampusHub handles information while waiting. Private information remains unavailable until the applicable membership checks are satisfied.</p><Link href="/transparency#your-data-rights" prefetch={false} className="mt-2 inline-flex min-h-11 items-center font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">How CampusHub handles information and privacy help</Link>
 </div></main>;
}
