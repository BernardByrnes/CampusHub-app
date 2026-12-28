import { Brand } from "@/components/ui/brand";
import Link from "next/link";
import type {Metadata} from "next";
import {headers} from "next/headers";
import {connection} from "next/server";
import {notFound} from "next/navigation";
import {StudentSessionActions} from "@/components/auth/student-session-actions";
import {LocalCatalogueChangeForm} from "@/components/profile/local-catalogue-change-form";
import {LocalCatalogueBrowser,type CatalogueBrowseCard} from "@/components/profile/local-catalogue-browser";
import {readLocalCatalogueSettings} from "@/server/membership/local-catalogue-settings";
export const metadata:Metadata={title:"Academic catalogue | CampusHub",robots:{index:false,follow:false}};
const scheduleLabels={unspecified:"No schedule specified",day:"Day",evening:"Evening",day_evening:"Day and evening"} as const;
export default async function LocalCatalogueSettingsPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();const q=await searchParams;if(q&&Object.keys(q).some(k=>k!=="tenant"))notFound();
 const tenant=typeof q?.tenant==="string"?q.tenant:q?.tenant===undefined?undefined:"";
 const view=await readLocalCatalogueSettings(await headers(),tenant);if(view.status!=="ready")notFound();
 const active=view.faculties.filter(f=>f.status==="active");
 // Only the existing authorized view, with untouched versioned action forms.
 const groups:CatalogueBrowseCard[]=view.faculties.map(f=>({
   key:f.id,label:f.label,status:f.status==="active"?"active":"inactive",
   actions:f.status==="active"?<><details><summary className="cursor-pointer font-semibold">Edit faculty</summary><LocalCatalogueChangeForm key={f.version+"edit"} tenant={view.tenant} operation="edit_faculty" resourceId={f.id} version={f.version} initialLabel={f.label}/></details><details className="mt-3"><summary className="cursor-pointer font-semibold">Retire faculty</summary><LocalCatalogueChangeForm key={f.version+"retire"} tenant={view.tenant} operation="retire_faculty" resourceId={f.id} version={f.version}/></details></>:undefined,
   programmes:view.programmes.filter(p=>p.facultyId===f.id).map(p=>({
     key:p.id,label:p.label,status:p.status==="active"?"active":"inactive",
     scheduleLabel:scheduleLabels[p.schedule],
     actions:p.status==="active"&&f.status==="active"?<><details className="mt-2"><summary className="cursor-pointer font-semibold">Edit programme</summary><LocalCatalogueChangeForm key={p.version+"edit"} tenant={view.tenant} operation="edit_programme" resourceId={p.id} version={p.version} initialLabel={p.label} initialSchedule={p.schedule}/></details><details className="mt-2"><summary className="cursor-pointer font-semibold">Retire programme</summary><LocalCatalogueChangeForm key={p.version+"retire"} tenant={view.tenant} operation="retire_programme" resourceId={p.id} version={p.version}/></details></>:undefined,
   })),
 }));
 return <main className="catalogue-screen min-h-screen min-w-0 wrap-anywhere bg-slate-50 p-3 text-slate-950 sm:p-6"><div className="mx-auto min-w-0 max-w-3xl">
  <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4"><div><p className="brand-line"><Brand /></p><p className="text-sm text-slate-600">{view.label}</p></div><StudentSessionActions/></header>
  <h1 className="text-2xl font-semibold wrap-anywhere sm:text-3xl">Academic catalogue settings</h1>
  <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-950">Local test · Fictional university only. Changes apply to this university&apos;s future membership selections. No real administrator permission or student data.</p>
  <Link className="my-3 inline-flex min-h-11 items-center font-semibold underline" prefetch={false} href={"/academic-catalogue?tenant="+encodeURIComponent(view.tenant)}>Refresh catalogue</Link>
  <div className="grid min-w-0 gap-4 sm:grid-cols-2"><section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-4"><h2 className="text-xl font-semibold">Add faculty</h2><LocalCatalogueChangeForm tenant={view.tenant} operation="create_faculty"/></section><section className="min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-4"><h2 className="text-xl font-semibold">Add programme</h2>{active.length?<LocalCatalogueChangeForm tenant={view.tenant} operation="create_programme" faculties={active}/>:<p className="mt-2">Add an active faculty first.</p>}</section></div>
  <LocalCatalogueBrowser key={view.tenant} groups={groups}/>
  <Link className="mt-4 inline-flex min-h-11 items-center font-semibold underline" href="/select-university">Choose university</Link>
 </div></main>
}
