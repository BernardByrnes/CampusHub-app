import { describe, expect, it, vi } from "vitest";

import type { TrustedRequestContext } from "@/domain/authorization/trusted-request-context";

import { ListFixturesService } from "./list-fixtures";

const tenantId = "00000000-0000-4000-8000-000000000001";
const context: TrustedRequestContext = {
  identitySubjectId: "identity-a",
  tenantId,
  membershipId: "00000000-0000-4000-8000-000000000002",
  tenantStatus: "active",
  membershipStatus: "verified",
  assuranceLevel: "L2",
};

describe("ListFixturesService", () => {
  it("does not call the repository for a cross-Tenant request", async () => {
    const listFixturesForTenant = vi.fn(async () => []);
    const service = new ListFixturesService({ fixtures: { listFixturesForTenant } });
    await expect(
      service.listFixtures({
        trustedContext: context,
        requestedTenantId: "00000000-0000-4000-8000-000000000003",
        filters: {},
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
    expect(listFixturesForTenant).not.toHaveBeenCalled();
  });

  it("passes only bounded name filters to the Tenant-local repository", async () => {
    const listFixturesForTenant = vi.fn(async () => []);
    const service = new ListFixturesService({ fixtures: { listFixturesForTenant } });
    await expect(
      service.listFixtures({
        trustedContext: context,
        requestedTenantId: tenantId,
        filters: { sportName: " Football ", teamName: "Campus United" },
      }),
    ).resolves.toEqual({ outcome: "READY", items: [] });
    expect(listFixturesForTenant).toHaveBeenCalledWith(tenantId, {
      sportName: "Football",
      teamName: "Campus United",
      limit: 50,
    });
  });

  it("treats blank optional filters as unset without weakening non-empty validation", async () => {
    const listFixturesForTenant = vi.fn(async () => []);
    const service = new ListFixturesService({ fixtures: { listFixturesForTenant } });
    await expect(
      service.listFixtures({
        trustedContext: context,
        requestedTenantId: tenantId,
        filters: {
          sportName: "",
          competitionName: "  \t",
          teamName: "  ",
          state: "",
          order: "",
        },
      }),
    ).resolves.toEqual({ outcome: "READY", items: [] });
    expect(listFixturesForTenant).toHaveBeenCalledWith(tenantId, {
      sportName: undefined,
      competitionName: undefined,
      teamName: undefined,
      state: undefined,
      order: undefined,
      limit: 50,
    });

    await expect(
      service.listFixtures({
        trustedContext: context,
        requestedTenantId: tenantId,
        filters: { sportName: "   Football  " },
      }),
    ).resolves.toEqual({ outcome: "READY", items: [] });
    await expect(
      service.listFixtures({
        trustedContext: context,
        requestedTenantId: tenantId,
        filters: { sportName: "x".repeat(121) },
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "INVALID_INPUT" });
  });

  it("denies suspended members and unavailable Tenants", async () => {
    const service = new ListFixturesService({
      fixtures: { listFixturesForTenant: vi.fn(async () => []) },
    });
    await expect(
      service.listFixtures({
        trustedContext: { ...context, membershipStatus: "suspended" },
        requestedTenantId: tenantId,
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "MEMBERSHIP_NOT_ELIGIBLE" });
    await expect(
      service.listFixtures({
        trustedContext: { ...context, tenantStatus: "suspended" },
        requestedTenantId: tenantId,
      }),
    ).resolves.toEqual({ outcome: "DENIED", code: "TENANT_UNAVAILABLE" });
  });

  it.each(["bad-cursor", ["00000000-0000-4000-8000-000000000010.2", "duplicate"]])(
    "rejects malformed and duplicate Student cursors before repository access",
    async (cursor) => {
      const listStudentFixturePageForTenant = vi.fn();
      const service = new ListFixturesService({
        fixtures: {
          listFixturesForTenant: vi.fn(async () => []),
          listStudentFixturePageForTenant,
        },
      });

      await expect(
        service.listStudentFixturePage({
          trustedContext: context,
          requestedTenantId: tenantId,
          cursor,
          filters: { sportName: "Football" },
        }),
      ).resolves.toEqual({ outcome: "INVALID_CURSOR" });
      expect(listStudentFixturePageForTenant).not.toHaveBeenCalled();
    },
  );

  it("passes validated filters and the versioned boundary to the Student page repository", async () => {
    const listStudentFixturePageForTenant = vi.fn(async () => ({
      ok: true as const,
      items: [],
      nextBoundary: {
        fixtureId: "00000000-0000-4000-8000-000000000010",
        version: 7,
      },
    }));
    const service = new ListFixturesService({
      fixtures: {
        listFixturesForTenant: vi.fn(async () => []),
        listStudentFixturePageForTenant,
      },
    });

    await expect(
      service.listStudentFixturePage({
        trustedContext: context,
        requestedTenantId: tenantId,
        cursor: "00000000-0000-4000-8000-000000000009.3",
        filters: {
          sportName: " Football ",
          competitionName: "Campus League",
          teamName: "North Campus",
          state: "scheduled",
        },
      }),
    ).resolves.toMatchObject({
      outcome: "READY",
      nextCursor: "00000000-0000-4000-8000-000000000010.7",
    });
    expect(listStudentFixturePageForTenant).toHaveBeenCalledWith(
      tenantId,
      {
        sportName: "Football",
        competitionName: "Campus League",
        teamName: "North Campus",
        state: "scheduled",
        limit: 50,
        order: "upcoming",
      },
      {
        fixtureId: "00000000-0000-4000-8000-000000000009",
        version: 3,
      },
    );
  });

  it("maps a missing filtered boundary to the same generic cursor recovery outcome", async () => {
    const service = new ListFixturesService({
      fixtures: {
        listFixturesForTenant: vi.fn(async () => []),
        listStudentFixturePageForTenant: vi.fn(async () => ({
          ok: false as const,
          error: "INVALID_CURSOR" as const,
        })),
      },
    });

    await expect(
      service.listStudentFixturePage({
        trustedContext: context,
        requestedTenantId: tenantId,
        cursor: "00000000-0000-4000-8000-000000000009.3",
        filters: { sportName: "Football" },
      }),
    ).resolves.toEqual({ outcome: "INVALID_CURSOR" });
  });
});
