import { Brand } from "@/components/ui/brand";
import Link from "next/link";
import type {Metadata} from "next";
import {connection} from "next/server";
import {headers} from "next/headers";
import {notFound} from "next/navigation";
import {StudentSessionActions} from "@/components/auth/student-session-actions";
import {LocalReviewRequestForm,LocalReviewDecisionForm} from "@/components/profile/local-derived-review-forms";
import {readLocalDerivedReview} from "@/server/membership/local-derived-review";
import {localAffiliationFixture} from "@/server/membership/local-affiliation-fixture";
import {profileAssuranceText,profileProvenanceText} from "@/domain/membership/own-profile-display";
export const metadata:Metadata={title:"Membership review | CampusHub",robots:{index:false,follow:false}};
export default async function LocalProfileReviewPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();const q=await searchParams;if(q&&Object.keys(q).some(k=>k!=="tenant"))notFound();
 const tenant=typeof q?.tenant==="string"?q.tenant:q?.tenant===undefined?undefined:"";
 const view=await readLocalDerivedReview(await headers(),tenant);if(view.status!=="ready")notFound();
 const integrated=localAffiliationFixture()?.integrated===true;
 const c=view.case,current=c?.version===view.version,pending=current&&!c?.decision&&!!c;
 const canCorrect=view.lifecycle==="verified"&&(view.provenance==="institution_verified"||view.provenance==="roster_derived")&&view.year!==null&&view.years.some(y=>y!==view.year);
 return <main data-desk={view.kind==="student"?undefined:"review"} className="cp-record min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10"><div className="mx-auto max-w-3xl">
 <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4"><div className="min-w-0"><p className="brand-line"><Brand /></p><p className="wrap-anywhere text-sm text-slate-600">{view.label}</p></div><StudentSessionActions/></header>
 <h1 className="text-3xl font-semibold wrap-anywhere">{view.kind==="student"?"Membership review":"Fictional review workspace"}</h1><p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Local test · Fictional accounts and evidence only. No real student verification or reviewer authority.</p>
 <section className="mt-5 rounded-xl border border-slate-200 bg-white p-4" aria-label="Current membership facts"><h2 className="text-xl font-semibold">Current membership</h2><p className="mt-2 font-semibold">{view.lifecycle==="verified"?"Current membership · Verified status":"Membership out of date · Guest access only"}</p>
 <p className="mt-2 text-sm">{profileAssuranceText(view.assurance).label} · {profileAssuranceText(view.assurance).description}</p>
 {view.provenance!==null&&<dl className="mt-4"><dt className="font-semibold">Academic year</dt><dd>{view.year===null?"Not provided":"Year "+view.year}</dd><dd className="text-sm text-slate-600">{profileProvenanceText(view.provenance)}</dd></dl>}
 {view.kind==="student"&&view.lifecycle==="verified"&&<Link className="mt-3 inline-flex min-h-11 items-center underline font-semibold" href={"/profile?tenant="+encodeURIComponent(view.tenant)}>Your profile</Link>}
 {view.kind==="student"&&view.lifecycle==="stale"&&<p className="mt-3 text-sm leading-6">Private campus information stays unavailable until your current affiliation is established through the appropriate review.</p>}</section>
 {c&&<section className="mt-5 rounded-xl border border-slate-200 bg-white p-4" aria-label="Most recent request"><h2 className="text-xl font-semibold">{pending?"Pending review":c.decision==="accepted"?"Review accepted":c.decision==="declined"?"Review declined":"Request needs refresh"}</h2><p className="mt-2 leading-6">{c.kind==="derived_year"?"Correction requested for university-provided academic year":"Membership status review"}{c.kind==="derived_year"&&view.lifecycle==="verified"&&c.requested_year!==null?" · Year "+c.requested_year:""}</p>
 {pending&&<p className="mt-2 text-sm text-slate-700">No membership facts have changed from this request alone.</p>}
 {!pending&&c.decision==="declined"&&<p className="mt-2 text-sm">The existing facts were kept. A reviewed correction path uses current valid evidence.</p>}</section>}
 {view.kind==="student"&&!current&&(!integrated||canCorrect)&&<LocalReviewRequestForm key={view.version} tenant={view.tenant} version={view.version} years={view.years.filter(y=>y!==view.year)} canCorrect={canCorrect} stale={view.lifecycle==="stale"} derivedOnly={integrated}/>}
 {view.kind==="reviewer"&&pending&&c&&<LocalReviewDecisionForm key={c.id+String(view.canAccept)} tenant={view.tenant} version={view.version} requestId={c.id} canAccept={view.canAccept}/>}
 {view.kind==="reviewer"&&!pending&&<p className="mt-5 rounded-lg bg-white p-4 text-sm">No current pending fictional case at this university.</p>}
 <Link href="/select-university" className="mt-6 inline-flex min-h-11 items-center font-semibold underline">Choose university</Link>
 </div></main>;
}
