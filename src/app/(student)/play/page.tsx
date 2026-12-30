import { LearnerSurfaceHeader } from "@/components/ui/learner-surface-header";
import type {Metadata} from "next";
import {connection} from "next/server";
import {cookies,headers} from "next/headers";
import {redirect} from "next/navigation";
import Link from "next/link";
import {isIsolatedPlayEngineeringWorkspace} from "@/server/play/play-engineering-workspace";
import {isValidTenantSlug} from "@/domain/tenancy/tenant";
import {StudentUniversitySwitchLink} from "@/components/auth/student-university-switch-link";
import {StudentSignOutSubmit} from "@/components/auth/student-sign-out-submit";
import {signOutAction} from "@/server/auth/actions";
import {PlayController} from "@/components/quiz/play-controller";
import type {PlayActionResult} from "@/server/play/play-workspace";

export const metadata:Metadata={title:"Play | CampusHub",robots:{index:false,follow:false}};
function unavailable(){return <main className="play-screen mx-auto max-w-2xl px-4 py-12"><h1 className="text-3xl font-semibold">Play unavailable</h1><p className="mt-3 leading-6 text-slate-700">This local workspace requires a current student session and university.</p><Link href="/" prefetch={false} className="mt-4 inline-flex min-h-11 items-center font-semibold underline">CampusHub home</Link></main>}
export default async function PlayPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();
 if(!isIsolatedPlayEngineeringWorkspace()||Object.keys(await searchParams??{}).length!==0)return unavailable();
 const slug=(await cookies()).get("campushub-selected-tenant")?.value;
 if(!slug||!isValidTenantSlug(slug))return unavailable();
 const service=await import("@/server/play/play-workspace"),result=await service.readPlayWorkspace(await headers(),slug);
 if(!result)return unavailable();
 const binding=result.binding;
 async function start(choice:"today"|"grace"):Promise<PlayActionResult>{
  "use server";
  if(!isIsolatedPlayEngineeringWorkspace()||(await cookies()).get("campushub-selected-tenant")?.value!==binding.slug)redirect("/play");
  const work=await import("@/server/play/play-workspace");
   const outcome=await work.startPlayQuiz(await headers(),binding.slug,binding,choice);
   if(outcome.outcome.kind==="DENIED")redirect("/play");
   return outcome;
 }
 async function submit(editionId:string,command:unknown):Promise<PlayActionResult>{
  "use server";
  // Reconcile a stale tab to the current university instead of retaining its old progress panel.
   if(!isIsolatedPlayEngineeringWorkspace()||(await cookies()).get("campushub-selected-tenant")?.value!==binding.slug)redirect("/play");
  const work=await import("@/server/play/play-workspace");
   const outcome=await work.finalizePlayQuiz(await headers(),binding.slug,binding,editionId,command);
   if(outcome.outcome.kind==="DENIED")redirect("/play");
   return outcome;
 }
 return <main className="play-screen mx-auto min-h-screen max-w-4xl px-4 py-6 text-slate-950 sm:px-6">
  <LearnerSurfaceHeader ariaLabel="Student university and session" campusLabel={result.view.tenantDisplayName}>
    <StudentUniversitySwitchLink/><form action={signOutAction}><StudentSignOutSubmit idleLabel="Sign out"/></form>
  </LearnerSurfaceHeader>
  <Link href="/" prefetch={false} className="inline-flex min-h-11 items-center text-sm font-semibold" aria-label="CampusHub home">← CampusHub home</Link>
  <p className="mb-5 text-sm text-slate-600">Local learning preview · Synthetic quiz content only.</p>
  <PlayController key={binding.slug} view={result.view} start={start} submit={submit}/>
 </main>
}
