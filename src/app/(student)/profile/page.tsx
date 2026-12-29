import "@/components/ui/profile-inbox-auth-fidelity.css";
import { Notice } from "@/components/ui/campus-print-v2/static";
import { Brand } from "@/components/ui/brand";
import Link from "next/link";
import { NavigationPendingHint } from "@/components/ui/navigation-pending-hint";
import type { Metadata } from "next";
import { connection } from "next/server";
import { headers } from "next/headers";
import {readLocalProfileYearEditor} from "@/server/membership/local-profile-year-correction";
import {ProfileYearEditor} from "@/components/profile/profile-year-editor";
import {PrivateProfilePreset} from "@/components/profile/private-profile-preset";
import {PlayProgress} from "@/components/quiz/play-progress";
import { notFound,redirect } from "next/navigation";
import { StudentSessionActions } from "@/components/auth/student-session-actions";
import { readHostedStudentProofContract } from "@/server/config/hosted-read-proof-contract";
import { localProfileFixture } from "@/server/membership/local-profile-fixture";
import { localAffiliationFixture } from "@/server/membership/local-affiliation-fixture";
import { readLocalDerivedReview } from "@/server/membership/local-derived-review";
import { readOwnProfileRequest } from "@/server/membership/read-local-own-profile";

export const metadata:Metadata={title:"Your profile | CampusHub",robots:{index:false,follow:false}};

export default async function StudentProfileRoute({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
  await connection();
  const hosted=readHostedStudentProofContract(process.env);
  const fixture=localProfileFixture(),affiliation=localAffiliationFixture(),integrated=affiliation?.integrated===true;
  if(hosted?(fixture!==null||affiliation!==null):(!fixture&&!integrated))notFound();
  const value=(await searchParams)?.tenant;
  const expectedTenantSlug=typeof value==="string"||value===undefined?value:"";
  const access=await readOwnProfileRequest(expectedTenantSlug);
  if(access.status==="AUTH_REQUIRED")redirect("/sign-in");
  if(access.status==="SELECTION_REQUIRED")redirect("/select-university");
  const profile=access.status==="READY"?access.profile:null;
  if(!profile)return <main className="cp-state-page mx-auto max-w-xl p-6"><h1 className="cp-h1">Profile unavailable</h1>
    <Notice tone="warning" className="mt-4"><p>We could not check your profile right now.</p></Notice><Link prefetch={false} href="/" className="mt-4 inline-flex min-h-11 items-center underline">Campus Home<NavigationPendingHint /></Link></main>;
  const integratedReview=!hosted&&integrated?await readLocalDerivedReview(await headers(),profile.tenantSlug):null;
    const editor=!hosted&&fixture?.correctionEnabled?await readLocalProfileYearEditor(await headers(),profile.tenantSlug):null;
  return <main className="cp-profile-page min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10">
    <div className="mx-auto w-full max-w-3xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="min-w-0"><p className="brand-line"><Brand /></p><p className="mt-2 text-sm text-slate-600 wrap-anywhere">{profile.university}</p></div>
        <StudentSessionActions/>
      </header>
      <Link prefetch={false} href={"/?tenant="+encodeURIComponent(profile.tenantSlug)} className="mb-4 inline-flex min-h-11 items-center rounded-md font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">← Campus Home<NavigationPendingHint /></Link>
      <h1 className="cp-h1 text-4xl font-semibold tracking-tight wrap-anywhere">Your profile</h1>
      <p className="mt-3 text-slate-700">A summary of your membership at this university and where the existing details came from.</p>
      <Notice tone="warning" note className="stage-mode-note"><p className="cp-caption">{hosted?(hosted.mode==="remote"?"Fictional hosted-test proof.":"Fictional local hosted-test proof.")+" This view is read-only.":<>Local test · Fictional details only. {fixture?.correctionEnabled?"Only your own stated academic year may be changed here.":"This view is read-only."}</>}</p></Notice>
      <div className="cp-profile-facts mt-6">
      <section aria-labelledby="membership-heading" className="cp-profile-panel rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <h2 id="membership-heading" className="cp-h2 text-xl font-semibold">Membership</h2>
        <dl className="mt-4 space-y-5">
          <div><dt className="text-sm font-semibold text-slate-700">University</dt><dd className="mt-1 text-lg font-semibold wrap-anywhere">{profile.university}</dd></div>
          <div><dt className="text-sm font-semibold text-slate-700">Membership status</dt><dd className="mt-1 font-semibold">{profile.membershipState}</dd></div>
          <div className="border-t border-slate-200 pt-4"><dt className="text-sm font-semibold text-slate-700">Verification level</dt><dd className="mt-1 font-semibold">{profile.assurance.label}</dd><dd className="mt-2 text-sm leading-6 text-slate-700">{profile.assurance.description}</dd></div>
        </dl>
      </section>
      <section aria-labelledby="details-heading" className="cp-profile-panel rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <h2 id="details-heading" className="cp-h2 text-xl font-semibold">Campus details</h2>
        <dl className="mt-4 space-y-5">
          <div><dt className="text-sm font-semibold text-slate-700">Campus</dt><dd className="mt-1 font-semibold wrap-anywhere">{profile.campus.value}</dd><dd className="mt-1 text-sm text-slate-600">{profile.campus.provenance}</dd></div>
          <div className="border-t border-slate-200 pt-4"><dt className="text-sm font-semibold text-slate-700">Academic year</dt><dd className="mt-1 font-semibold">{profile.year.value}</dd>
            {profile.year.value!==profile.year.provenance&&<dd className="mt-1 text-sm text-slate-600">{profile.year.provenance}</dd>}</div>
        </dl>
        {!hosted&&(fixture?.reviewEnabled||integratedReview?.status==="ready"&&integratedReview.kind==="student")&&<Link prefetch={false} href={"/profile-review?tenant="+encodeURIComponent(profile.tenantSlug)} className="mt-4 inline-flex min-h-11 items-center rounded-md border border-slate-400 px-4 py-2 font-semibold underline">Request university-provided correction or membership review<NavigationPendingHint /></Link>}
          {!hosted&&fixture?.correctionEnabled&&(editor?<ProfileYearEditor key={profile.tenantSlug} tenant={profile.tenantSlug} initial={editor.value} version={editor.version} years={editor.years}/>:<p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">University-provided details stay read-only. A verified correction needs the appropriate review; this local view cannot change them directly.</p>)}
      </section>
      </div>
      {((hosted?.mode==="local"&&hosted.learnerReadOnly===true)||(hosted?.mode==="remote"&&hosted.learnerRevision==="fictional-v3"))&&profile.xpPreview!==undefined&&<div className="mt-6">{profile.xpPreview?<PlayProgress summary={profile.xpPreview} readOnlyPreview/>:<Notice tone="warning" announce="status"><p>XP unavailable. We could not check your recorded XP right now.</p></Notice>}</div>}
      {profile.presetScope&&<PrivateProfilePreset key={profile.presetScope} scope={profile.presetScope}/>}
      <p className="mt-5 text-sm leading-6 text-slate-700">You do not have to complete optional profile fields to read your campus information.</p>
    </div>
  </main>;
}
