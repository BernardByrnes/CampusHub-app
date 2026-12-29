import { Brand } from "@/components/ui/brand";
import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import Link from "next/link";
import { localSponsorFixture } from "@/server/sponsorship/local-sponsor-fixture";
import { readLocalSponsorAdmin } from "@/server/sponsorship/local-sponsorship";
import { LocalSponsorAdmin } from "@/components/sponsorship/local-sponsor-admin";
import styles from "@/components/sponsorship/local-sponsor-report.module.css";
import { StudentSessionActions } from "@/components/auth/student-session-actions";
export const metadata:Metadata={title:"Sponsorship | CampusHub",robots:{index:false,follow:false}};
export default async function SponsorAdminRoute({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
  await connection();if(!localSponsorFixture())notFound();
  const value=(await searchParams)?.tenant;
  const model=await readLocalSponsorAdmin(typeof value==="string"||value===undefined?value:"");
  if(!model)return <main className="mx-auto max-w-xl p-6"><h1 className="text-3xl font-bold">Sponsorship unavailable</h1><p className="mt-4">This section requires the currently authorized university account and authenticator sign-in.</p><Link href="/" className="mt-4 inline-flex min-h-11 items-center underline">Campus Home</Link></main>;
  return <main className={styles.page+" min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10"}>
    <div className={styles.shell+" mx-auto max-w-3xl"}>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5"><div className="min-w-0"><p className="brand-line"><Brand /></p><p className="mt-2 text-sm text-slate-600 wrap-anywhere">{model.tenantName}</p></div><StudentSessionActions/></header>
      <h1 className="text-4xl font-semibold tracking-tight">Sponsorship</h1><p className="my-5 leading-7 text-slate-700">Manage your university’s fictional sponsored placement. One authorized administrator can draft, review, publish and suspend it.</p>
      <LocalSponsorAdmin model={model}/>
    </div>
  </main>
}
