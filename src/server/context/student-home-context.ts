import "server-only";
import { createHmac } from "node:crypto";
import { getServerEnv } from "@/server/config/env";

import { cookies, headers } from "next/headers";

import type { CampusHomeRequest } from "@/application/content/campus-home";
import type { RequestContextResolver } from "@/server/context/request-context";
import { isValidTenantSlug, type Tenant } from "@/domain/tenancy/tenant";
import { getAuth, getLocalHostedStudentAuth, getRemoteHostedStudentAuth } from "@/server/auth/auth";
import { readHostedStudentProofContract } from "@/server/config/hosted-read-proof-contract";
import { createRequestContextResolver } from "@/server/context/create-request-context-resolver";
import { DrizzleTenantRepository } from "@/server/repositories/tenant-repository";
import { DrizzleMembershipRepository } from "@/server/repositories/membership-repository";
import type { Membership } from "@/domain/membership/membership";
import {isMembershipAudienceFacts,type MembershipAudienceFacts} from "@/domain/membership/membership-audience";
import { validateRequestContext } from "@/domain/authorization/context-policy";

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
      profilePresetScope?: string;
    }>;

export type StudentHomeContextDependencies = Readonly<{
  readIdentity: () => Promise<Readonly<{ identitySubjectId: string }> | null>;
  readSelectedTenantSlug: () => Promise<string | null>;
  createProfilePresetScope?: (tenantId:string,membershipId:string)=>string|undefined;
  contextResolver: RequestContextResolver;
  readTenantBySlug: (slug: string) => Promise<Tenant | null>;
  readHostedMembershipSnapshot?: (identitySubjectId:string, slug:string)=>Promise<Readonly<{tenant:Tenant;membership:Membership;audienceFacts?:MembershipAudienceFacts|null}>|null>;
}>;

function createProductionDependencies(localHostedReadOnly = false, profileAppearance = false): StudentHomeContextDependencies {
  // Only the requesting Profile can obtain a presentation namespace. Nothing is cached across requests.
  let appearanceScope:((tenantId:string,membershipId:string)=>string)|undefined;
  const hosted=localHostedReadOnly?readHostedStudentProofContract(process.env):null;
  return {
    async readIdentity() {
      const auth=getAuth()??(hosted?(hosted.mode==="remote"?await getRemoteHostedStudentAuth(await headers()):await getLocalHostedStudentAuth(await headers())):null);
      if (auth === null) {
        return null;
      }

      const session = await auth.api.getSession({
        headers: await headers(),
        query: { disableCookieCache: true },
      });
      if(profileAppearance && session?.user.id && typeof session.session?.id==="string" && session.session.id.length>0 && session.session.id.length<=256){
        const sessionId=session.session.id;
        try{const secret=getServerEnv().CAMPUSHUB_AUTH_SECRET;if(secret)appearanceScope=(tenantId,membershipId)=>createHmac("sha256",secret).update("campushub:private-profile-preset:v1:"+JSON.stringify([tenantId,membershipId,sessionId])).digest("hex");}catch{/* optional presentation only */}
      }
      return session ? { identitySubjectId: session.user.id } : null;
    },
    ...(profileAppearance?{createProfilePresetScope:(tenantId:string,membershipId:string)=>appearanceScope?.(tenantId,membershipId)}:{}),
    async readSelectedTenantSlug() {
      return (
        (await cookies()).get(STUDENT_TENANT_COOKIE_NAME)?.value ?? null
      );
    },
    contextResolver: createRequestContextResolver(),
    readTenantBySlug: (slug) =>
      new DrizzleTenantRepository().findTenantBySlug(slug),
    // These exact fictional contracts exclude all affiliation/roster fixture
    // modes. Other deployments retain the original resolver and overlays.
    ...(hosted?{readHostedMembershipSnapshot:(subject:string,slug:string)=>new DrizzleMembershipRepository().findMembershipTenantSnapshotForIdentityAndSlug(subject,slug)}:{}),
  };
}

export async function resolveStudentHomeContext(
  input: ResolveStudentHomeContextInput,
  dependencies?: StudentHomeContextDependencies,
  options?: Readonly<{ localHostedReadOnly?: true; profileAppearance?: true }>,
): Promise<StudentHomeContextResult> {
  try {
    const readers = dependencies ?? createProductionDependencies(options?.localHostedReadOnly===true,options?.profileAppearance===true);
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

    // Never cache authentication, tenant membership or authorization across
    // requests. In the isolated hosted read-only contract, one SQL snapshot
    // avoids multiple round-trips and preserves the canonical context guard.
    const snapshot = readers.readHostedMembershipSnapshot
      ? await readers.readHostedMembershipSnapshot(identity.identitySubjectId,tenantSlug)
      : undefined;
    if(readers.readHostedMembershipSnapshot && (!snapshot || snapshot.tenant.slug!==tenantSlug)) return {status:"DENIED"};
    const resolution = snapshot
      ? validateRequestContext({identitySubjectId:identity.identitySubjectId,tenant:snapshot.tenant,membership:snapshot.membership})
      : await readers.contextResolver.resolve(identity,{slug:tenantSlug});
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

    const tenant = snapshot?.tenant ?? await readers.readTenantBySlug(tenantSlug);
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
      // Fresh facts from the same bounded joined SQL row as the current verified Membership.
      // The closure admits only this exact server-owned scope within this request.
      ...(snapshot?.audienceFacts!==undefined?{sameRequestAudienceReader:{async findMembershipAudienceFactsByIdForTenant(tenantId:string,membershipId:string){
        if(tenantId!==context.tenantId||membershipId!==context.membershipId)return null;
        const facts=snapshot.audienceFacts;
        return isMembershipAudienceFacts(facts)&&facts.tenantId===tenantId&&facts.membershipId===membershipId?facts:null;
      }}}:{}),
    };

    let profilePresetScope:string|undefined;
    if(options?.profileAppearance===true)try{
      const scope=readers.createProfilePresetScope?.(context.tenantId,context.membershipId);
      if(typeof scope==="string"&&/^[a-f0-9]{64}$/.test(scope))profilePresetScope=scope;
    }catch{/* optional appearance unavailable; never alter access */}
    return { status: "READY", tenantSlug, request,...(profilePresetScope?{profilePresetScope}:{}) };
  } catch {
    return { status: "UNAVAILABLE" };
  }
}

