import { Brand } from "@/components/ui/brand";
import type {Metadata} from "next";
import Link from "next/link";
import {headers} from "next/headers";
import {connection} from "next/server";
import {notFound} from "next/navigation";
import {StudentSessionActions} from "@/components/auth/student-session-actions";
import {LocalGovernanceCommandForm} from "@/components/governance/local-governance-command-form";
import {readLocalGovernance} from "@/server/governance/local-governance";
import {commandLabels} from "@/domain/governance/local-governance";
import {CampusCard} from "@/components/ui/campus-controls";
export const metadata:Metadata={title:"University admin | CampusHub",robots:{index:false,follow:false}};
export default async function LocalUniversityAdminPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();const q=await searchParams;if(q&&Object.keys(q).some(k=>k!=="tenant"))notFound();
 const slug=q?.tenant;if(slug!==undefined&&typeof slug!=="string")notFound();
 const v=await readLocalGovernance(await headers(),slug);if(!v)notFound();
 const date=(value:string)=>new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Kampala"}).format(new Date(value));
 return <main className="min-h-screen bg-slate-50 p-3 text-slate-950 sm:p-6"><div className="mx-auto max-w-3xl">
 <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4"><div><p className="brand-line"><Brand /></p><p className="text-sm">{v.label} · {v.administrator==="primary"?"Primary":"Alternate"} fictional administrator</p></div><StudentSessionActions/></header>
 <h1 className="text-3xl font-semibold wrap-anywhere">University admin</h1><p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm leading-6">Invented local accounts only. These scoped permissions and guild terms are not real institutional grants. A student with publishing or approval permission is not a general administrator.</p>
 <p className="mt-4"><Link className="inline-flex min-h-11 items-center font-semibold underline" prefetch={false} href={"/university-admin/students?tenant="+encodeURIComponent(v.tenant)}>Student memberships</Link></p>
   <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4"><h2 className="text-lg font-semibold">Guild term</h2>
 {v.term?<p className="mt-2">{v.term.label} · {v.term.status==="active"?"Current":v.term.status==="expired"?"Expired":"Closed"} · Ends {date(v.term.ends)} EAT</p>:<p className="mt-2">No current term. Privileged actions are unavailable.</p>}
 {v.next&&<p className="mt-2">Next term: {v.next.label} · Upcoming</p>}</section>
 <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4"><h2 className="text-lg font-semibold">Designated student account</h2>
 <dl className="mt-3 grid gap-3 sm:grid-cols-2"><div><dt className="font-semibold">Ordinary publishing</dt><dd>{v.publishing==="current"?"Granted for current term":"Not granted"}</dd></div>{v.eventPublishing&&<div><dt className="font-semibold">Event publisher</dt><dd>{v.eventPublishing==="current"?"Granted for current term":"Not granted"}</dd></div>}<div><dt className="font-semibold">Membership-request approval</dt><dd>{v.invites==="current"?"Granted for current term":"Not granted"}</dd></div></dl><p className="mt-3 text-sm">Only this fictional account can receive these specific permissions. Nothing carries automatically to a new term.</p></section>
 {v.lastChange!==undefined&&<CampusCard><h2 className="text-lg font-semibold">Latest recorded permission change</h2>
   {v.lastChange?<><dl className="mt-3 grid gap-3 sm:grid-cols-2"><div><dt className="font-semibold">Applied action</dt><dd>{commandLabels[v.lastChange.command]}</dd></div><div><dt className="font-semibold">Recorded time</dt><dd><time dateTime={v.lastChange.recordedAt}>{date(v.lastChange.recordedAt)} EAT</time></dd></div><div><dt className="font-semibold">Administrator</dt><dd>{v.lastChange.operator==="primary"?"Primary":"Alternate"} fictional administrator</dd></div><div><dt className="font-semibold">Settings revision</dt><dd>{v.lastChange.version}</dd></div></dl><p className="mt-3 text-sm">This shows the latest committed local settings change. Prepared or cancelled changes are not decisions.</p></>:<p className="mt-2 text-sm">No committed change is recorded at the current revision.</p>}</CampusCard>}
  <CampusCard><h2 className="mb-3 text-lg font-semibold">Manage permissions and term</h2><p className="mb-3 text-sm">If an assigned permission is no longer appropriate, choose its specific revoke action below. Reauthenticate and check the current grant and recorded change after applying. Revoking a permission does not delete content or ban the account.</p><LocalGovernanceCommandForm key={v.pending?.id??v.version} view={v}/></CampusCard>
 <Link className="mt-4 inline-flex min-h-11 items-center font-semibold underline" href="/select-university">Choose university</Link>
 </div></main>
}
