"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { isValidTenantSlug } from "@/domain/tenancy/tenant";
import { authContent } from "@/components/auth/auth-content";
import { getAuth, getLocalHostedStudentAuth, getRemoteHostedStudentAuth } from "@/server/auth/auth";
import { readHostedStudentProofContract } from "@/server/config/hosted-read-proof-contract";
import { serializeLocalMfa } from "@/server/auth/local-mfa-fixture";
import { getServerEnv } from "@/server/config/env";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";

const STUDENT_TENANT_COOKIE_NAME = "campushub-selected-tenant";

function selectedTenantCookieOptions() {
  const authURL = getServerEnv().CAMPUSHUB_AUTH_URL;
  const secure = authURL ? new URL(authURL).protocol === "https:" : false;
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure,
    path: "/",
    maxAge: 60 * 60,
  };
}

type UniversitySelectionResult = string | null | Readonly<{localHostedSelectionConfirmed:true}>;

export async function selectUniversityAction(
  _previousState: UniversitySelectionResult,
  formData: FormData,
): Promise<UniversitySelectionResult> {
  const submittedSlug = formData.get("tenantSlug");
  if (typeof submittedSlug !== "string") {
    return authContent.universitySelection.errorMessage;
  }

  const tenantSlug = submittedSlug.trim();
  if (!isValidTenantSlug(tenantSlug)) {
    return authContent.universitySelection.errorMessage;
  }

  const input = {mode:"selection" as const,tenantSlug};
  const localProof=readHostedStudentProofContract(process.env)!==null;
  const result = await (localProof ? resolveStudentHomeContext(input,undefined,{localHostedReadOnly:true}) : resolveStudentHomeContext(input));
  if (result.status === "UNAVAILABLE") {
    return authContent.universitySelection.retryMessage;
  }
  if(result.status==="DENIED"&&result.reason==="VERIFICATION_CLAIM_FROZEN")return "Verification is temporarily paused for this university. Check your membership request status.";
  if(result.status==="DENIED"&&result.reason==="MEMBERSHIP_RENEWAL_DUE")return "Membership review is due for this university. Check your membership currentness for public access and renewal.";
  if (result.status !== "READY") {
    return authContent.universitySelection.errorMessage;
  }

  (await cookies()).set(
    STUDENT_TENANT_COOKIE_NAME,
    result.tenantSlug,
    selectedTenantCookieOptions(),
  );
  // The local production proof uses a fresh ordinary browser document so
  // the separate HTTPS session and exact host are revalidated by Home.
  // No selection authority is taken from the confirmation or client.
  if (localProof) return {localHostedSelectionConfirmed:true};
  redirect("/");
}

export async function signOutAction(): Promise<void> {
  const hosted=readHostedStudentProofContract(process.env);
    const auth=getAuth()??(hosted?(hosted.mode==="remote"?await getRemoteHostedStudentAuth(await headers()):await getLocalHostedStudentAuth(await headers())):null);
  if (auth === null) {
    redirect("/sign-in");
  }

  await serializeLocalMfa(async () => { await auth.api.signOut({ headers: await headers() }); });
  (await cookies()).delete(STUDENT_TENANT_COOKIE_NAME);
  redirect("/sign-in");
}
