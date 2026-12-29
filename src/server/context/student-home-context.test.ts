import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  auth: null as unknown,
  selectedSlug: null as string | null,
  tenants: {} as Record<string, unknown>,
  productionResolver: null as unknown,
}));

vi.mock("@/server/db/client", () => ({ db: {} }));
vi.mock("@/server/auth/auth", () => ({
  getAuth: () => state.auth,
}));
vi.mock("@/server/context/create-request-context-resolver", () => ({
  createRequestContextResolver: () => state.productionResolver,
}));
vi.mock("@/server/repositories/tenant-repository", () => ({
  DrizzleTenantRepository: class {
    async findTenantBySlug(slug: string) {
      return state.tenants[slug] ?? null;
    }
  },
}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ cookie: "campushub-auth.session_token=test" }),
  cookies: async () => ({
    get: () =>
      state.selectedSlug === null ? undefined : { value: state.selectedSlug },
  }),
}));

import type { RequestContextResolver } from "@/server/context/request-context";
import type { Tenant } from "@/domain/tenancy/tenant";
import type { TrustedRequestContext } from "@/domain/authorization/trusted-request-context";

import {
  resolveStudentHomeContext,
  type StudentHomeContextDependencies,
} from "./student-home-context";

const tenantA: Tenant = {
  id: "00000000-0000-4000-8000-0000000000a1",
  slug: "campus-a",
  displayName: "Campus A",
  status: "active",
  timezone: "Africa/Kampala",
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
};
const contextA: TrustedRequestContext = {
  identitySubjectId: "auth-user-a",
  tenantId: tenantA.id,
  tenantStatus: "active",
  membershipId: "00000000-0000-4000-8000-0000000000b1",
  assuranceLevel: "L1",
  membershipStatus: "verified",
};

function createDependencies(
  overrides: Partial<StudentHomeContextDependencies> = {},
): StudentHomeContextDependencies {
  const resolver: RequestContextResolver = {
    resolve: async (_identity, tenantHint) =>
      tenantHint?.slug === tenantA.slug
        ? { resolved: true, context: contextA }
        : { resolved: false, code: "TENANT_SCOPE_NOT_FOUND" },
  };
  return {
    readIdentity: async () => ({ identitySubjectId: contextA.identitySubjectId }),
    readSelectedTenantSlug: async () => tenantA.slug,
    contextResolver: resolver,
    readTenantBySlug: async (slug) => (slug === tenantA.slug ? tenantA : null),
    ...overrides,
  };
}

describe("student Home Auth context", () => {
  beforeEach(() => {
    state.auth = null;
    state.selectedSlug = null;
    state.tenants = {};
    state.productionResolver = null;
  });

  it("requires a live server identity and a selected Tenant", async () => {
    const noSession = await resolveStudentHomeContext(
      { mode: "current" },
      createDependencies({ readIdentity: async () => null }),
    );
    expect(noSession).toEqual({ status: "AUTH_REQUIRED" });

    const noSelection = await resolveStudentHomeContext(
      { mode: "current" },
      createDependencies({ readSelectedTenantSlug: async () => null }),
    );
    expect(noSelection).toEqual({ status: "SELECTION_REQUIRED" });
  });

  it("uses the selected slug only as a hint and denies tampering, unowned, and unverified contexts", async () => {
    const resolver = vi.fn<RequestContextResolver["resolve"]>(async () => ({
      resolved: false,
      code: "TENANT_SCOPE_NOT_FOUND",
    }));
    const deps = createDependencies({
      contextResolver: { resolve: resolver },
    });

    await expect(
      resolveStudentHomeContext(
        { mode: "current", expectedTenantSlug: "campus-b" },
        deps,
      ),
    ).resolves.toEqual({ status: "DENIED" });
    expect(resolver).not.toHaveBeenCalled();

    await expect(
      resolveStudentHomeContext(
        { mode: "selection", tenantSlug: "not-owned" },
        deps,
      ),
    ).resolves.toEqual({ status: "DENIED" });

    await expect(
      resolveStudentHomeContext(
        { mode: "current" },
        createDependencies({
          contextResolver: {
            resolve: async () => ({
              resolved: true,
              context: { ...contextA, membershipStatus: "on_leave" },
            }),
          },
        }),
      ),
    ).resolves.toEqual({ status: "DENIED" });
  });

  it("returns one active verified context with conservative Tenant facts", async () => {
    const result = await resolveStudentHomeContext(
      { mode: "current", expectedTenantSlug: tenantA.slug },
      createDependencies(),
    );

    expect(result).toMatchObject({
      status: "READY",
      tenantSlug: tenantA.slug,
      request: {
        context: contextA,
        tenantFacts: {
          tenantId: tenantA.id,
          tenantStatus: "active",
          publicSurfacePermitted: false,
          onLeaveReadEnabled: false,
          alumniPublicReadEnabled: false,
        },
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
      },
    });
  });

  it("bypasses cached session data for production request reads", async () => {
    const getSession = vi.fn(async () => ({
      user: { id: contextA.identitySubjectId },
    }));
    const dependencies = createDependencies();
    state.auth = { api: { getSession } };
    state.selectedSlug = tenantA.slug;
    state.tenants = { [tenantA.slug]: tenantA };
    state.productionResolver = dependencies.contextResolver;

    const result = await resolveStudentHomeContext({ mode: "current" });

    expect(result).toMatchObject({ status: "READY" });
    expect(getSession).toHaveBeenCalledWith(
      expect.objectContaining({
        query: { disableCookieCache: true },
      }),
    );
  });
});



describe("fresh single-statement hosted student membership snapshot",()=>{
 const member={id:contextA.membershipId,tenantId:tenantA.id,identitySubjectId:contextA.identitySubjectId,assuranceLevel:"L1" as const,lifecycle:"verified" as const,createdAt:tenantA.createdAt,updatedAt:tenantA.updatedAt};
 type SnapshotReader=NonNullable<StudentHomeContextDependencies["readHostedMembershipSnapshot"]>;
 function deps(snapshot:SnapshotReader){
   const legacy=vi.fn<RequestContextResolver["resolve"]>().mockResolvedValue({resolved:true,context:contextA});
   const reread=vi.fn().mockResolvedValue(tenantA);
   return {input:{...createDependencies({contextResolver:{resolve:legacy},readTenantBySlug:reread}),readHostedMembershipSnapshot:snapshot},legacy,reread};
 }
 it("fresh joined snapshot avoids both separate tenant/membership read and duplicate tenant lookup",async()=>{
   const snapshot=vi.fn<SnapshotReader>().mockResolvedValue({tenant:tenantA,membership:member});const d=deps(snapshot);
   expect(await resolveStudentHomeContext({mode:"current",expectedTenantSlug:tenantA.slug},d.input)).toMatchObject({status:"READY",request:{context:contextA,tenantDisplayName:tenantA.displayName}});
   expect(snapshot).toHaveBeenCalledExactlyOnceWith(contextA.identitySubjectId,tenantA.slug);expect(d.legacy).not.toHaveBeenCalled();expect(d.reread).not.toHaveBeenCalled();
 });
 it("re-resolves each request; revoked, wrong identity and wrong tenant never reuse an old ready snapshot",async()=>{
   const snapshot=vi.fn<SnapshotReader>().mockResolvedValueOnce({tenant:tenantA,membership:member}).mockResolvedValueOnce({tenant:tenantA,membership:{...member,lifecycle:"on_leave"}}).mockResolvedValueOnce({tenant:tenantA,membership:{...member,identitySubjectId:"other"}}).mockResolvedValueOnce({tenant:{...tenantA,slug:"campus-b"},membership:member}).mockResolvedValueOnce(null);
   const d=deps(snapshot);expect(await resolveStudentHomeContext({mode:"current"},d.input)).toMatchObject({status:"READY"});
   for(let i=0;i<4;i++)expect(await resolveStudentHomeContext({mode:"current"},d.input)).toEqual({status:"DENIED"});
   expect(snapshot).toHaveBeenCalledTimes(5);expect(d.legacy).not.toHaveBeenCalled();
 });
 it("absent live identity and mismatched URL tenant hint do not call the snapshot",async()=>{
   const snapshot=vi.fn<SnapshotReader>().mockResolvedValue({tenant:tenantA,membership:member});const d=deps(snapshot);
   expect(await resolveStudentHomeContext({mode:"current"},{...d.input,readIdentity:async()=>null})).toEqual({status:"AUTH_REQUIRED"});
   expect(await resolveStudentHomeContext({mode:"current",expectedTenantSlug:"campus-b"},d.input)).toEqual({status:"DENIED"});
   expect(snapshot).not.toHaveBeenCalled();
 });
});
