import { Notice } from "@/components/ui/campus-print-v2/static";
import { Brand } from "@/components/ui/brand";
import type {Metadata} from "next";
import Link from "next/link";
import {headers} from "next/headers";
import {notFound} from "next/navigation";
import {connection} from "next/server";
import {LocalRegistrationForm} from "@/components/auth/local-registration-form";
import {readLocalRegistrationChoices} from "@/server/auth/local-registration";
export const metadata:Metadata={title:"Fictional registration | CampusHub",robots:{index:false,follow:false}};
const modes={signup:"Create account",verify_request:"Request verification",verify:"Verify email",reset_request:"Recover password",reset:"Set new password"} as const;
export default async function LocalRegistrationPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();const q=await searchParams;if(q&&Object.keys(q).some(k=>k!=="mode"))notFound();
 const mode=q?.mode??"signup";if(typeof mode!=="string"||!Object.hasOwn(modes,mode))notFound();const m=mode as keyof typeof modes;
 const choices=await readLocalRegistrationChoices(await headers());if(!choices)notFound();
 return <main className="auth-screen mx-auto min-h-screen w-full max-w-xl px-4 py-8 text-slate-950 sm:px-6">
 <p className="brand-line"><Brand /></p><h1 className="mt-3 text-3xl font-semibold">{modes[m]}</h1>
 <Notice tone="warning" note className="stage-mode-note"><p className="cp-caption">Local fictional account test. Use the assigned @example.invalid address only. No real emails are sent. Email verification does not verify university membership.</p></Notice>
 {m==="signup"&&<p className="mt-4 text-sm leading-6 text-slate-800"><strong>Start with an account.</strong> Choose your university now and verify your email. You can request membership later; you do not need to enter your course or admission year to create an account.</p>}
  <LocalRegistrationForm key={m} mode={m} choices={choices}/>
  <Link href="/transparency#your-data-rights" prefetch={false} className="mt-4 inline-flex min-h-11 items-center rounded font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">How CampusHub handles information and privacy help</Link>
 <nav aria-label="Account steps" className="mt-5 grid gap-2 border-t border-slate-200 pt-4">
 {Object.entries(modes).filter(([k])=>k!==m).map(([k,label])=><Link key={k} href={"/registration?mode="+k} prefetch={false} className="inline-flex min-h-11 items-center font-semibold underline">{label}</Link>)}
 <Link href="/sign-in" prefetch={false} className="inline-flex min-h-11 items-center font-semibold underline">Sign in</Link></nav>
 </main>
}
