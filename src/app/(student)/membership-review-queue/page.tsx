import { Brand } from "@/components/ui/brand";
import Link from "next/link";
import type {Metadata} from "next";
import {headers} from "next/headers";
import {connection} from "next/server";
import {notFound} from "next/navigation";
import {StudentSessionActions} from "@/components/auth/student-session-actions";
import {LocalBulkRosterQueue} from "@/components/profile/local-bulk-roster-queue";
import {readLocalBulkRosterQueue} from "@/server/membership/local-roster-review";
export const metadata:Metadata={title:"Membership review queue | CampusHub",robots:{index:false,follow:false}};
export default async function LocalBulkRosterQueuePage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();const q=await searchParams;if(q&&Object.keys(q).some(k=>k!=="tenant"))notFound();
 const tenant=typeof q?.tenant==="string"?q.tenant:q?.tenant===undefined?undefined:"";
 const view=await readLocalBulkRosterQueue(await headers(),tenant);if(view.status!=="ready")notFound();
 return <main className="min-h-screen bg-slate-50 p-3 text-slate-950 sm:p-6"><div className="mx-auto max-w-3xl">
  <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4"><div><p className="brand-line"><Brand /></p><p className="text-sm text-slate-600">{view.label}</p></div><StudentSessionActions/></header>
  <h1 className="text-3xl font-semibold wrap-anywhere">Membership review queue</h1><p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-950">Local test · Fictional requests only. Only current eligible requests can be approved. No real student records or university administrator power.</p>
  <LocalBulkRosterQueue tenant={view.tenant} rows={view.rows}/>
  <Link className="mt-5 inline-flex min-h-11 items-center font-semibold underline" href="/select-university">Choose university</Link>
 </div></main>;
}
