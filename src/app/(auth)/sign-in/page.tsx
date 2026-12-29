import "@/components/ui/profile-inbox-auth-fidelity.css";
import { Notice } from "@/components/ui/campus-print-v2/static";
import { Brand } from "@/components/ui/brand";
import type { Metadata } from "next";
import Link from "next/link";
import {localRegistrationFixture} from "@/server/auth/local-registration-fixture";
import {localGovernanceFixture} from "@/server/governance/local-governance-fixture";
import {localOpportunityFixture} from "@/server/opportunities/local-opportunity-fixture";
import { localMfaFixture } from "@/server/auth/local-mfa-fixture";

import { authContent } from "@/components/auth/auth-content";
import { SignInForm } from "@/components/auth/sign-in-form";
import {LocalRegistrationSignIn} from "@/components/auth/local-registration-sign-in";
import { getAuth } from "@/server/auth/auth";
import { readHostedStudentProofContract } from "@/server/config/hosted-read-proof-contract";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${authContent.signIn.heading} | CampusHub`,
};

function TransparencyLink() {
  return (
    <Link
      href="/transparency"
      prefetch={false}
      className="inline-flex min-h-12 w-fit max-w-full items-center rounded-sm py-2 text-sm font-medium leading-6 text-slate-700 underline underline-offset-4 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
    >
      How CampusHub handles information
    </Link>
  );
}

export default function SignInPage() {
  const hostedProof=readHostedStudentProofContract(process.env);
  const localReadOnlyProof=hostedProof!==null;
  if (getAuth() === null && !localReadOnlyProof) {
    return (
      <main className="auth-screen cp-auth-fidelity mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center gap-4 px-6 py-16">
        <p className="brand-line"><Brand /></p>
        <h1 className="cp-h1 text-slate-950">
          {authContent.signIn.unavailableHeading}
        </h1>
        <p className="text-base leading-7 text-slate-700">
          {authContent.signIn.unavailableMessage}
        </p>
        <TransparencyLink />
      </main>
    );
  }

  return (
    <main className="auth-screen cp-auth-fidelity mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-6 py-16">
      <p className="brand-line"><Brand /></p>
      <h1 className="cp-h1 mt-3 text-slate-950">
        {authContent.signIn.heading}
      </h1>
      <p className="mt-3 text-base leading-7 text-slate-700">
        {authContent.signIn.instruction}
      </p>
      {localReadOnlyProof&&<Notice tone="warning" note className="mt-4"><p className="cp-body">{hostedProof?.mode==='remote'?'Fictional hosted-test proof.':'Fictional local hosted-test proof.'} Use only the prepared fictional student accounts; no new registration or real student records.</p></Notice>}
      <div className="mt-8">
        {localRegistrationFixture()||localGovernanceFixture()||localOpportunityFixture()?<LocalRegistrationSignIn/>:<SignInForm/>}
          {localRegistrationFixture()&&<div className="mt-4 grid gap-2"><Link href="/registration" prefetch={false} className="flex min-h-12 items-center justify-center rounded-lg border border-slate-600 bg-white px-5 py-3 font-semibold">Create a fictional account</Link><Link href="/registration?mode=reset_request" prefetch={false} className="inline-flex min-h-11 items-center font-semibold underline">Recover password</Link></div>}
        {localMfaFixture() && <Link href="/account-security" prefetch={false}
          className="mt-4 flex min-h-12 items-center justify-center rounded-lg border border-slate-600 bg-white px-5 py-3 text-center font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2">
          Authenticator or recovery help
        </Link>}
      </div>
      <div className="mt-4">
        <TransparencyLink />
      </div>
    </main>
  );
}
