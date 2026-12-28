import "server-only";

import { cookies, headers } from "next/headers";

import type { CampusHomeRequest } from "@/application/content/campus-home";
import type { RequestContextResolver } from "@/server/context/request-context";
import { isValidTenantSlug, type Tenant } from "@/domain/tenancy/tenant";
import { getAuth, getLocalHostedStudentAuth, getRemoteHostedStudentAuth } from "@/server/auth/auth";
import { readHostedStudentProofContract } from "@/server/config/hosted-read-proof-contract";
import { createRequestContextResolver } from "@/server/context/create-request-context-resolver";
import { DrizzleTenantRepository } from "@/server/repositories/tenant-repository";

const STUDENT_TENANT_COOKIE_NAME = "campushub-selected-tenant";

export type ResolveStudentHomeContextInput =
  | Readonly<{
      mode: "current";
      expectedTenantSlug?: string;
    }>
  | Readonly<{
      mode: "selection";
      tenantSlug: string;
    }>;

export type StudentHomeContextResult =
  | Readonly<{ status: "AUTH_REQUIRED" }>
  | Readonly<{ status: "SELECTION_REQUIRED" }>
  | Readonly<{ status: "DENIED"; reason?: "VERIFICATION_CLAIM_FROZEN" | "MEMBERSHIP_RENEWAL_DUE" }>
  | Readonly<{ status: "UNAVAILABLE" }>
  | Readonly<{
      status: "READY";
      tenantSlug: string;
      request: CampusHomeRequest;
    }>;

export type StudentHomeContextDependencies = Readonly<{
  readIdentity: () => Promise<Readonly<{ identitySubjectId: string }> | null>;
  readSelectedTenantSlug: () => Promise<string | null>;
  contextResolver: RequestContextResolver;
  readTenantBySlug: (slug: string) => Promise<Tenant | null>;
}>;

function createProductionDependencies(localHostedReadOnly = false): StudentHomeContextDependencies {
  return {
    async readIdentity() {
      const hosted=localHostedReadOnly?readHostedStudentProofContract(process.env):null;
      const auth=getAuth()??(hosted?(hosted.mode==="remote"?await getRemoteHostedStudentAuth(await headers()):await getLocalHostedStudentAuth(await headers())):null);
      if (auth === null) {
        return null;
      }

      const session = await auth.api.getSession({
        headers: await headers(),
        query: { disableCookieCache: true },
      });
      return session ? { identitySubjectId: session.user.id } : null;
    },
    async readSelectedTenantSlug() {
      return (
        (await cookies()).get(STUDENT_TENANT_COOKIE_NAME)?.value ?? null
      );
    },
    contextResolver: createRequestContextResolver(),
    readTenantBySlug: (slug) =>
      new DrizzleTenantRepository().findTenantBySlug(slug),
  };
}

export async function resolveStudentHomeContext(
  input: ResolveStudentHomeContextInput,
  dependencies?: StudentHomeContextDependencies,
  options?: Readonly<{ localHostedReadOnly: true }>,
): Promise<StudentHomeContextResult> {
  try {
    const readers = dependencies ?? createProductionDependencies(options?.localHostedReadOnly===true);
    const identity = await readers.readIdentity();
    if (!identity || identity.identitySubjectId.trim() === "") {
      return { status: "AUTH_REQUIRED" };
    }

    const tenantSlug =
      input.mode === "selection"
        ? input.tenantSlug
        : await readers.readSelectedTenantSlug();

    if (!tenantSlug) {
      return input.mode === "current"
        ? { status: "SELECTION_REQUIRED" }
        : { status: "DENIED" };
    }

    if (!isValidTenantSlug(tenantSlug)) {
      return { status: "DENIED" };
    }

    if (
      input.mode === "current" &&
      input.expectedTenantSlug !== undefined &&
      input.expectedTenantSlug !== tenantSlug
    ) {
      return { status: "DENIED" };
    }

    const resolution = await readers.contextResolver.resolve(identity, {
      slug: tenantSlug,
    });
    if (!resolution.resolved) {
      return resolution.code==="VERIFICATION_CLAIM_FROZEN"||resolution.code==="MEMBERSHIP_RENEWAL_DUE"?{status:"DENIED",reason:resolution.code}:{ status: "DENIED" };
    }

    const { context } = resolution;
    if (
      context.tenantStatus !== "active" ||
      context.membershipStatus !== "verified"
    ) {
      return { status: "DENIED" };
    }

    const tenant = await readers.readTenantBySlug(tenantSlug);
    if (
      tenant === null ||
      tenant.id !== context.tenantId ||
      tenant.status !== "active"
    ) {
      return { status: "DENIED" };
    }

    const request: CampusHomeRequest = {
      context,
      tenantFacts: {
        tenantId: context.tenantId,
        tenantStatus: context.tenantStatus,
        publicSurfacePermitted: false,
        onLeaveReadEnabled: false,
        alumniPublicReadEnabled: false,
      },
      tenantDisplayName: tenant.displayName,
      tenantTimezone: tenant.timezone,
    };

    return { status: "READY", tenantSlug, request };
  } catch {
    return { status: "UNAVAILABLE" };
  }
}

