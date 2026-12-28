import { Brand } from "@/components/ui/brand";
import type {Metadata} from "next";
import Link from "next/link";
import {localOnboardingFixture} from "@/server/membership/local-onboarding-fixture";
import {readLocalPendingMembership} from "@/server/membership/local-pending-membership";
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
 const requestHeaders=await headers();const v=await readLocalRegistrationPending(requestHeaders,slug);if(!v)notFound();
   const membership=localOnboardingFixture()?await readLocalPendingMembership(requestHeaders,v.tenant):null;
   const selected=membership?.status==="ready"&&membership.boundToSignup?membership.selected:null;
 return <main className="guest-screen min-h-screen bg-slate-50 p-3 text-slate-950 sm:p-6"><div className="mx-auto max-w-3xl">
 <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4"><div><p className="brand-line"><Brand /></p><p className="text-sm text-slate-600">{v.label}</p></div><form action={signOutAction}><StudentSignOutSubmit idleLabel="Sign out"/></form></header>
 <h1 className="text-2xl font-semibold wrap-anywhere sm:text-3xl">Welcome to {v.label}</h1><p className="my-4 rounded-lg bg-amber-50 p-3 text-sm leading-6">Email verified · University membership is not verified. You are browsing as a guest of {v.label}. You can see public campus information now. Private student features remain unavailable until your university membership is approved.</p>
 {selected?<section aria-label="Your membership" className="mb-6 mt-4 min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-4"><h2 className="font-semibold text-lg">Your membership</h2><p className="mt-2 text-sm">{selected.existing==="none"?"You have not requested membership yet. Request membership when you are ready; you can leave academic details blank.":selected.existing==="pending"?"Your request has been saved and is awaiting review. You can continue browsing public campus notices.":"Use your existing membership or request to check its current status."}</p><div className="flex flex-wrap gap-3 mt-3"><Link href={"/membership-request?tenant="+encodeURIComponent(selected.tenant.slug)} className="min-h-11 inline-flex min-w-0 max-w-full items-center justify-center rounded-lg bg-teal-800 px-3 py-2 text-center font-semibold text-white wrap-anywhere sm:px-4 focus-visible:outline-2 focus-visible:outline-offset-4">{selected.existing==="none"?"Request university membership":"View membership request"}</Link>{selected.existing==="pending"&&<Link href={"/membership-roster-review?tenant="+encodeURIComponent(selected.tenant.slug)} className="min-h-11 inline-flex min-w-0 max-w-full items-center font-semibold underline wrap-anywhere">View review status</Link>}</div></section>:<p className="mt-4 rounded bg-slate-100 p-3 text-sm">University membership requests and review will be available through the existing membership workflow when enabled.</p>}
  <h2 className="text-xl font-semibold">Public campus notices</h2>
 {v.notices.length===0?<p className="mt-3 rounded-xl bg-white p-4">No public notices are available.</p>:v.notices.map((n,i)=><article key={i} className="mt-3 rounded-xl border border-slate-200 bg-white p-4"><h3 className="font-semibold wrap-anywhere">{n.title}</h3><p className="mt-2 whitespace-pre-wrap wrap-anywhere">{n.body}</p></article>)}
 <p className="mt-5 text-sm text-slate-700">Want to understand how CampusHub uses information or how privacy help will work?</p><Link href="/transparency#your-data-rights" prefetch={false} className="mt-2 inline-flex min-h-11 items-center rounded font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">How CampusHub handles information and privacy help</Link>
 </div></main>
}
