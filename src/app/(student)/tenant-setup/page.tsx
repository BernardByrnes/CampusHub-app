import { Brand } from "@/components/ui/brand";
import Link from "next/link";
import type {Metadata} from "next";
import {headers} from "next/headers";
import {connection} from "next/server";
import {notFound} from "next/navigation";
import {StudentSessionActions} from "@/components/auth/student-session-actions";
import {LocalTenantSetupForm} from "@/components/tenancy/local-tenant-setup-form";
import {readLocalTenantSetup} from "@/server/tenancy/local-tenant-setup";
export const metadata:Metadata={title:"Fictional university setup | CampusHub",robots:{index:false,follow:false}};
export default async function LocalTenantSetupPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();const q=await searchParams;if(q&&Object.keys(q).some(k=>k!=="tenant"))notFound();
 const tenant=typeof q?.tenant==="string"?q.tenant:q?.tenant===undefined?undefined:"",v=await readLocalTenantSetup(await headers(),tenant);
 if(v.status!=="ready")notFound();
 const initial=v.version===0,catalogue=v.faculty!==null&&v.programme!==null&&v.minimumYear!==null&&v.maximumYear!==null;
 return <main className="min-h-screen bg-slate-50 p-3 text-slate-950 sm:p-6"><div className="mx-auto max-w-3xl">
 <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4"><div><p className="brand-line"><Brand /></p><p className="text-sm text-slate-600">Fictional operator workspace</p></div><StudentSessionActions/></header>
 <h1 className="text-3xl font-semibold wrap-anywhere">University setup</h1><p className="my-4 rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-950">Local fictional setup only. No real institution, student access, admin grant or activation.</p>
 <section className="my-4 rounded-xl border border-slate-200 bg-white p-4"><h2 className="text-xl font-semibold">Readiness checklist</h2><p className="mt-2 font-medium">{initial?"Not created":"Suspended · Private access disabled"}</p>
 <ul className="mt-4 space-y-3"><li>University and first campus: <strong>{initial?"Missing":"Configured"}</strong></li><li>First faculty, programme and academic years: <strong>{catalogue?"Configured":"Missing"}</strong></li><li>Module status: <strong>{v.modulesOff?"All modules off":"Not configured"}</strong></li><li>Real institutional approval and administration: <strong>Not approved</strong></li><li>Real privacy, security and launch approval: <strong>Not approved</strong></li></ul>
 <p className="mt-4 rounded bg-slate-100 p-3 font-semibold">Not ready for real activation.</p></section>
 <section className="mb-4 rounded-xl border border-slate-200 bg-white p-4"><h2 className="mb-3 text-xl font-semibold">{initial?"Create university":"Campus settings"}</h2><p className="my-2 break-all text-sm text-slate-600">Fixed fictional campus identifier: {v.tenant}</p><LocalTenantSetupForm key={"metadata-"+v.version} tenant={v.tenant} version={v.version} operation={initial?"create":"settings"} fields={v}/></section>
 {!initial&&<section className="mb-4 rounded-xl border border-slate-200 bg-white p-4"><h2 className="mb-3 text-xl font-semibold">First academic catalogue</h2><LocalTenantSetupForm key={"catalogue-"+v.version} tenant={v.tenant} version={v.version} operation="catalogue" fields={v}/></section>}
 <Link href="/select-university" className="inline-flex min-h-11 items-center font-semibold underline">Choose university</Link>
 </div></main>
}
