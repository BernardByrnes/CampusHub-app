import "server-only";

import { and, asc, eq } from "drizzle-orm";
import { headers } from "next/headers";

import { isValidTenantSlug } from "@/domain/tenancy/tenant";
import { getAuth, getLocalHostedStudentAuth, getRemoteHostedStudentAuth } from "@/server/auth/auth";
import { readHostedStudentProofContract } from "@/server/config/hosted-read-proof-contract";
import { db } from "@/server/db/client";
import { memberships, tenants } from "@/server/db/schema";
import {localRosterClaimConfigured} from "@/server/membership/local-roster-claim-mode";
import {localAffiliationConfigured} from "@/server/membership/local-affiliation-fixture";

const MAX_CHOICES = 20;
type UniversityChoice = Readonly<{ slug: string; displayName: string }>;
type OwnUniversityChoicesResult =
  | Readonly<{ status: "AUTH_REQUIRED" }>
  | Readonly<{ status: "UNAVAILABLE" }>
  | Readonly<{ status: "READY"; choices: readonly UniversityChoice[]; incomplete: boolean }>;

/**
 * Account-self discovery only, before selecting a Tenant. No input subject,
 * cookie Tenant, arbitrary lookup, grant or resource access. Existing selection
 * action independently authorizes each submitted slug against the live session.
 */
export async function readOwnUniversityChoices(): Promise<OwnUniversityChoicesResult> {
  try {
    const hosted=readHostedStudentProofContract(process.env);
    const auth=getAuth()??(hosted?(hosted.mode==="remote"?await getRemoteHostedStudentAuth(await headers()):await getLocalHostedStudentAuth(await headers())):null);
    if (!auth) return { status: "AUTH_REQUIRED" };

    const current = await auth.api.getSession({
      headers: await headers(),
      query: { disableCookieCache: true },
    });
    const subject = current?.user?.id;
    if (typeof subject !== "string" || subject.length === 0 || subject.trim() !== subject) {
      return { status: "AUTH_REQUIRED" };
    }

    const rows = await db
      .select({ slug: tenants.slug, displayName: tenants.displayName })
      .from(memberships)
      .innerJoin(tenants, eq(memberships.tenantId, tenants.id))
      .where(and(
        eq(memberships.identitySubjectId, subject),
        eq(memberships.lifecycle, "verified"),
        eq(tenants.status, "active"),
      ))
      .orderBy(asc(tenants.slug))
      .limit(MAX_CHOICES + 1);

    if (!Array.isArray(rows) || rows.length > MAX_CHOICES + 1) {
      return { status: "UNAVAILABLE" };
    }
    const slugs = new Set<string>();
    for (const row of rows) {
      if (!row || Object.keys(row).length !== 2 ||
          !isValidTenantSlug(row.slug) ||
          typeof row.displayName !== "string" || !row.displayName.trim() ||
          slugs.has(row.slug)) {
        return { status: "UNAVAILABLE" };
      }
      slugs.add(row.slug);
    }
    let admitted=rows;
    if(localRosterClaimConfigured()||localAffiliationConfigured()){
      const {createRequestContextResolver}=await import("@/server/context/create-request-context-resolver");
      const resolver=createRequestContextResolver();
      const checks=await Promise.all(rows.map(row=>resolver.resolve({identitySubjectId:subject},{slug:row.slug})));
      admitted=rows.filter((_row,index)=>checks[index].resolved);
    }
    return {
      status: "READY",
      choices: admitted.slice(0, MAX_CHOICES).map(({ slug, displayName }) => ({ slug, displayName })),
      incomplete: rows.length > MAX_CHOICES,
    };
  } catch {
    return { status: "UNAVAILABLE" };
  }
}
