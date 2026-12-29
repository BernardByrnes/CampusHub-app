import { Brand } from "@/components/ui/brand";
import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { localSaveFixture } from "@/server/opportunities/local-save-fixture";
import { readLocalSavedOpportunities } from "@/server/opportunities/local-save";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import { CampusHomeNavigation } from "@/components/campus-home/campus-home-navigation";
import { StudentSessionActions } from "@/components/auth/student-session-actions";
import { LocalSavedList } from "@/components/opportunities/local-saved-list";
export const metadata: Metadata = { title: "Me · Saved opportunities | CampusHub", robots: {index:false,follow:false} };

export default async function StudentMeRoute({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
  await connection();
  if(!localSaveFixture())notFound();
  const value=(await searchParams)?.tenant;
  const expectedTenantSlug=typeof value==="string"||value===undefined?value:"";
  const access=await resolveStudentHomeContext({mode:"current",expectedTenantSlug});
  if(access.status==="AUTH_REQUIRED")redirect("/sign-in");
  if(access.status==="SELECTION_REQUIRED")redirect("/select-university");
  const saved=access.status==="READY"?await readLocalSavedOpportunities(access.tenantSlug):null;
  if(!saved)return <main className="mx-auto max-w-xl p-6"><h1 className="text-3xl font-bold">Saved opportunities unavailable</h1><p className="mt-4">We could not check your private list right now.</p><Link href="/" className="mt-4 inline-flex min-h-11 items-center underline">Campus Home</Link></main>;
  return <main className="cp-record cp-saved min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10">
    <div className="mx-auto max-w-3xl">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="min-w-0"><p className="brand-line"><Brand /></p><p className="mt-2 text-sm text-slate-600 wrap-anywhere">{saved.tenantDisplayName}</p></div>
        <StudentSessionActions/>
      </header>
      <CampusHomeNavigation tenantSlug={saved.tenantSlug} currentPage="me" showLocalSave/>
      <p className="text-sm font-semibold uppercase tracking-wide text-slate-600">Me</p>
      <h1 className="mt-2 text-4xl font-semibold tracking-tight wrap-anywhere">Saved opportunities</h1>
      <p className="mt-3 leading-7 text-slate-700">Your private list for this university. Changing university changes the list.</p>
      <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Local test · Fictional records only</p>
      <LocalSavedList key={saved.tenantSlug} items={saved.items} tenantSlug={saved.tenantSlug} tenantTimezone={saved.tenantTimezone}/>
    </div>
  </main>;
}
