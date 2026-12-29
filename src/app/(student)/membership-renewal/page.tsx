import { Brand } from "@/components/ui/brand";
import Link from "next/link";
import type {Metadata} from "next";
import {headers} from "next/headers";
import {connection} from "next/server";
import {notFound} from "next/navigation";
import {StudentSessionActions} from "@/components/auth/student-session-actions";
import {LocalAffiliationRenewalForm} from "@/components/profile/local-affiliation-renewal-form";
import {readLocalOwnAffiliation} from "@/server/membership/local-affiliation-currentness";
export const metadata:Metadata={title:"Membership currentness | CampusHub",robots:{index:false,follow:false}};
export default async function LocalMembershipRenewalPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();const q=await searchParams;if(q&&Object.keys(q).some(k=>k!=="tenant"))notFound();
 const tenant=typeof q?.tenant==="string"?q.tenant:q?.tenant===undefined?undefined:"";
 const view=await readLocalOwnAffiliation(await headers(),tenant);if(view.status!=="ready")notFound();
 const selected=view.selected;
 return <main className="cp-record cp-membership min-h-screen bg-slate-50 p-3 text-slate-950 sm:p-6"><div className="mx-auto max-w-3xl">
  <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4"><div><p className="brand-line"><Brand /></p><p className="text-sm text-slate-600">Local test · Fictional universities only</p></div><StudentSessionActions/></header>
  <h1 className="text-3xl font-semibold wrap-anywhere">Membership currentness</h1>
  <p className="mt-3 text-sm leading-6">The fictional six-year review point checks the admission year, not an actual graduation date. This test never proves graduation or sends a real notice.</p>
  <form method="get" className="mt-4 rounded-xl border border-slate-200 bg-white p-4"><label htmlFor="affiliation-tenant" className="block font-semibold">University (required)</label><select id="affiliation-tenant" name="tenant" required defaultValue={selected?.tenant??""} className="mt-2 min-h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-3 py-2"><option value="">Choose university</option>{view.choices.map(t=><option key={t.tenant} value={t.tenant}>{t.label}</option>)}</select><button type="submit" className="mt-3 min-h-11 rounded-lg bg-teal-800 px-4 py-2 font-semibold text-white">Check membership</button></form>
  {selected&&<section aria-label={selected.label} className="mt-5"><h2 className="text-xl font-semibold wrap-anywhere">{selected.label}</h2>
   <div className="mt-3 rounded-xl border border-slate-200 bg-white p-4"><h3 className="text-lg font-semibold">{selected.currentness==="expired"?"Membership review due · Guest access":"Current membership"}</h3>
    <dl className="mt-4 grid gap-3 sm:grid-cols-2"><div><dt className="font-semibold">Fictional admission year</dt><dd>{selected.admissionYear}</dd></div><div><dt className="font-semibold">Fictional reference year</dt><dd>{selected.referenceYear}</dd></div><div><dt className="font-semibold">Six-year review year</dt><dd>{selected.admissionYear+6}</dd></div><div><dt className="font-semibold">Recorded assurance</dt><dd>{selected.assurance}{selected.currentness==="expired"?" (historical, not current verification)":""}</dd></div></dl>
    {selected.currentness==="expired"?<><p className="mt-3 text-sm leading-6">Your recorded information is retained. Student-only access is paused; you may read public information while your university membership is reviewed.</p>{selected.reviewBeyond?<p className="mt-3 rounded-lg bg-slate-100 p-3 font-semibold">The previous review is no longer current. A new review is needed; student-only access remains unavailable.</p>:selected.reviewDecision==="declined"?<p className="mt-3 rounded-lg bg-slate-100 p-3 font-semibold">Renewal declined. Student-only access remains unavailable.</p>:selected.renewal?<p className="mt-3 rounded-lg bg-teal-50 p-3 font-semibold">Renewal request pending. Student-only access remains unavailable.</p>:<LocalAffiliationRenewalForm key={selected.version} tenant={selected.tenant} membershipId={selected.memberId} version={selected.version}/>}</>:<p className="mt-3 text-sm">{selected.reviewDecision==="accepted"?"Renewal approved. Your existing fictional membership is current again.":"The fictional review point has not been reached. Your university membership remains current."}</p>}
   </div>
   {selected.currentness==="expired"&&<section aria-label="Public guest information" className="mt-5"><h3 className="text-xl font-semibold">Public notices</h3><p className="mt-2 text-sm text-slate-700">Up to 20 current public notices from this university. Private information is not shown.</p>
    {selected.notices.length===0&&<p className="mt-3 rounded-xl border border-slate-200 bg-white p-4">No current public notices to display.</p>}
    <div className="mt-3 space-y-3">{selected.notices.map((n,i)=><article key={i} className="min-w-0 rounded-xl border border-slate-200 bg-white p-4"><h4 className="text-lg font-semibold wrap-anywhere">{n.title}</h4><p className="mt-2 whitespace-pre-wrap wrap-anywhere text-sm leading-6">{n.body}</p></article>)}</div>
   </section>}
  </section>}
  <Link className="mt-5 inline-flex min-h-11 items-center font-semibold underline" href="/select-university">Choose university</Link>
 </div></main>;
}
