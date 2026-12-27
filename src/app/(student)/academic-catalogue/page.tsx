import Link from "next/link";
import type {Metadata} from "next";
import {headers} from "next/headers";
import {connection} from "next/server";
import {notFound} from "next/navigation";
import {StudentSessionActions} from "@/components/auth/student-session-actions";
import {LocalCatalogueChangeForm} from "@/components/profile/local-catalogue-change-form";
import {readLocalCatalogueSettings} from "@/server/membership/local-catalogue-settings";
export const metadata:Metadata={title:"Academic catalogue | CampusHub",robots:{index:false,follow:false}};
const scheduleLabels={unspecified:"No schedule specified",day:"Day",evening:"Evening",day_evening:"Day and evening"} as const;
export default async function LocalCatalogueSettingsPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();const q=await searchParams;if(q&&Object.keys(q).some(k=>k!=="tenant"))notFound();
 const tenant=typeof q?.tenant==="string"?q.tenant:q?.tenant===undefined?undefined:"";
 const view=await readLocalCatalogueSettings(await headers(),tenant);if(view.status!=="ready")notFound();
 const active=view.faculties.filter(f=>f.status==="active");
 return <main className="min-h-screen bg-slate-50 p-3 text-slate-950 sm:p-6"><div className="mx-auto max-w-3xl">
  <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4"><div><p className="font-semibold uppercase tracking-widest text-slate-700">CampusHub</p><p className="text-sm text-slate-600">{view.label}</p></div><StudentSessionActions/></header>
  <h1 className="text-3xl font-semibold wrap-anywhere">Academic catalogue settings</h1>
  <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-950">Local test · Fictional university only. Changes apply to this university&apos;s future membership selections. No real administrator permission or student data.</p>
  <Link className="my-3 inline-flex min-h-11 items-center font-semibold underline" prefetch={false} href={"/academic-catalogue?tenant="+encodeURIComponent(view.tenant)}>Refresh catalogue</Link>
  <div className="grid gap-4 sm:grid-cols-2"><section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4"><h2 className="text-xl font-semibold">Add faculty</h2><LocalCatalogueChangeForm tenant={view.tenant} operation="create_faculty"/></section><section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4"><h2 className="text-xl font-semibold">Add programme</h2>{active.length?<LocalCatalogueChangeForm tenant={view.tenant} operation="create_programme" faculties={active}/>:<p className="mt-2">Add an active faculty first.</p>}</section></div>
  <h2 className="mt-6 text-2xl font-semibold">Faculties and programmes</h2>
  <p className="mt-1 text-sm text-slate-700">Retired choices stay in existing records, but are no longer offered to new applicants.</p>
  {view.faculties.map(f=><section key={f.id} aria-label={f.label} className="mt-4 min-w-0 rounded-xl border border-slate-200 bg-white p-4"><h3 className="text-lg font-semibold wrap-anywhere">{f.label}</h3><p className="text-sm font-medium">{f.status==="active"?"Active faculty":"Retired faculty"}</p>
   {f.status==="active"&&<div className="mt-3 rounded-lg border border-slate-200 p-3"><details><summary className="cursor-pointer font-semibold">Edit faculty</summary><LocalCatalogueChangeForm key={f.version+"edit"} tenant={view.tenant} operation="edit_faculty" resourceId={f.id} version={f.version} initialLabel={f.label}/></details><details className="mt-3"><summary className="cursor-pointer font-semibold">Retire faculty</summary><LocalCatalogueChangeForm key={f.version+"retire"} tenant={view.tenant} operation="retire_faculty" resourceId={f.id} version={f.version}/></details></div>}
   <h4 className="mt-4 font-semibold">Programmes</h4>{view.programmes.filter(p=>p.facultyId===f.id).length===0&&<p className="text-sm text-slate-600">No programmes yet.</p>}
   <div className="mt-2 grid gap-3">{view.programmes.filter(p=>p.facultyId===f.id).map(p=><article key={p.id} aria-label={p.label} className="min-w-0 rounded-lg border border-slate-200 p-3"><h5 className="font-semibold wrap-anywhere">{p.label}</h5><p className="text-sm">{p.status==="active"?"Active programme":"Retired programme"} · {scheduleLabels[p.schedule]}</p>{p.status==="active"&&f.status==="active"&&<><details className="mt-2"><summary className="cursor-pointer font-semibold">Edit programme</summary><LocalCatalogueChangeForm key={p.version+"edit"} tenant={view.tenant} operation="edit_programme" resourceId={p.id} version={p.version} initialLabel={p.label} initialSchedule={p.schedule}/></details><details className="mt-2"><summary className="cursor-pointer font-semibold">Retire programme</summary><LocalCatalogueChangeForm key={p.version+"retire"} tenant={view.tenant} operation="retire_programme" resourceId={p.id} version={p.version}/></details></>}</article>)}</div></section>)}
  <Link className="mt-4 inline-flex min-h-11 items-center font-semibold underline" href="/select-university">Choose university</Link>
 </div></main>
}
