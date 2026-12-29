import { Brand } from "@/components/ui/brand";
import Link from "next/link";
import type {Metadata} from "next";
import {headers} from "next/headers";
import {connection} from "next/server";
import {notFound} from "next/navigation";
import {StudentSessionActions} from "@/components/auth/student-session-actions";
import {LocalRosterDecisionForm} from "@/components/profile/local-roster-decision-form";
import {LocalRosterDisputeForm} from "@/components/profile/local-roster-dispute-form";
import {readLocalRosterReview} from "@/server/membership/local-roster-review";
export const metadata:Metadata={title:"Fictional membership review | CampusHub",robots:{index:false,follow:false}};
export default async function LocalRosterReviewPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();
 const q=await searchParams;if(q&&Object.keys(q).some(k=>k!=="tenant"))notFound();
 const tenant=typeof q?.tenant==="string"?q.tenant:q?.tenant===undefined?undefined:"";
 const view=await readLocalRosterReview(await headers(),tenant);if(view.status!=="ready")notFound();
 const m=view.member,student=view.kind==="student";
 const card="mt-4 rounded-xl border border-slate-200 bg-white p-4";
 return <main data-desk={student?undefined:"review"} className="cp-record min-h-screen bg-slate-50 p-3 text-slate-950 sm:p-6"><div className="mx-auto max-w-3xl">
  <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4"><div><p className="brand-line"><Brand /></p><p className="text-sm text-slate-600">{view.label}</p></div><StudentSessionActions/></header>
  <h1 className="text-3xl font-semibold wrap-anywhere">{student?"Membership request status":"Fictional roster-match review"}</h1>
  <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-950">Local test · Invented accounts and evidence only. No actual student verification or institutional authority.</p>
  {!m?<section className={card}><h2 className="text-lg font-semibold">No request yet</h2><p className="mt-2">A membership request must be submitted before review.</p>{student&&<Link className="mt-3 inline-flex min-h-11 items-center font-semibold underline" href={"/membership-request?tenant="+encodeURIComponent(view.tenant)}>Request membership</Link>}</section>:<>
   <section className={card}><h2 className="text-lg font-semibold">{m.claim?.frozen?"Membership verification paused":m.claim?.state==="held"?"Membership needs further review":m.request.decision==="accepted"?"Fictional roster match accepted":m.request.decision==="declined"?"Request declined":"Pending membership review"}</h2>
    <p className="mt-2 font-semibold">{m.claim?.frozen?"Verification paused · No verification-dependent access":m.lifecycle==="verified"?"Current membership · L2 roster match":"Pending membership · L0 · No private campus access"}</p>
    {m.claim?.frozen&&<p className="mt-2 text-sm">Recorded status: {m.assurance==="L2"?"L2 roster match":"L0 pending request"} (not active verification).</p>}<p className="mt-2 text-sm leading-6">{m.claim?.frozen?"Your recorded assurance and submitted facts are retained. Verification-dependent rights are not available until this review is resolved.":m.lifecycle==="verified"?"A roster match alone does not establish identity. No publisher or administrator permission was granted.":m.request.decision==="declined"?"The existing request and facts are retained. No private access was granted.":"The student request does not verify membership."}</p>
    <dl className="mt-4 grid gap-3 sm:grid-cols-2"><div><dt className="font-semibold">Campus</dt><dd>{m.request.campus}</dd></div><div><dt className="font-semibold">Academic unit</dt><dd>{m.request.division??"Not given"}</dd></div><div><dt className="font-semibold">Programme</dt><dd>{m.request.notListed?"Not listed":m.request.programme??"Not given"}</dd></div><div><dt className="font-semibold">Admission year</dt><dd>{m.request.admissionYear??"Not given"}</dd></div><div><dt className="font-semibold">Study schedule</dt><dd>{m.request.schedule??"Not given"}</dd></div></dl><p className="mt-3 text-sm text-slate-700">These submitted facts remain self-declared; the decision does not alter them.</p></section>
   {m.claim?.frozen&&<section className={card} aria-label="Your verification notice"><h2 className="text-lg font-semibold">Verification review notice</h2><p className="mt-2">Your membership verification is paused pending a review. This notice concerns your request only. No other student information is available.</p>{m.claim.disputeRequested&&<p className="mt-2 font-semibold">Your review request is saved.</p>}</section>}
   {student&&m.claim?.state==="held"&&!m.claim.frozen&&<section className={card}><h2 className="text-lg font-semibold">Request further review</h2><p className="my-3 text-sm leading-6">Your request needs further review. No membership access was granted. You can ask for reconsideration without submitting additional personal information.</p><LocalRosterDisputeForm key={m.version} tenant={view.tenant} membershipId={m.id} version={m.version}/></section>}
   {!student&&!m.request.decision&&(!m.claim||m.claim.state===null&&!m.claim.frozen)&&<section className={card}><h2 className="text-lg font-semibold">Review decision</h2><p className="my-3 text-sm leading-6">{m.canAccept?"A current exact fictional roster-match marker supports this request.":"No matching current fictional evidence is available. Acceptance is unavailable."}</p><LocalRosterDecisionForm key={m.version} tenant={view.tenant} membershipId={m.id} version={m.version} canAccept={m.canAccept}/><Link className="mt-3 inline-flex min-h-11 items-center font-semibold underline" prefetch={false} href={"/membership-roster-review?tenant="+encodeURIComponent(view.tenant)}>Refresh case</Link></section>}
  </>}
  <Link className="mt-4 inline-flex min-h-11 items-center font-semibold underline" href={view.boundToSignup&&student&&m?.lifecycle!=="verified"?"/registration-campus?tenant="+encodeURIComponent(view.tenant):"/select-university"}>{view.boundToSignup&&student&&m?.lifecycle!=="verified"?"Back to public campus":view.boundToSignup&&student&&m?.lifecycle==="verified"?"Open your university":"Choose university"}</Link>
 </div></main>
}
