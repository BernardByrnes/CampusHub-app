import { expect, vi, describe, it } from "vitest";

vi.mock("@/server/db/client", () => ({ db: {} }));

import { isMembershipAudienceFacts } from "@/domain/membership/membership-audience";
import type { CampusHubDatabase } from "@/server/db/client";
import { DrizzleMembershipRepository } from "./membership-repository";

const tenantId = "11111111-1111-4111-8111-111111111111";
const membershipId = "22222222-2222-4222-8222-222222222222";
const campusId = "33333333-3333-4333-8333-333333333333";
const divisionId = "44444444-4444-4444-8444-444444444444";
const programmeId = "55555555-5555-4555-8555-555555555555";
const residenceId = "66666666-6666-4666-8666-666666666666";

function databaseReturning(row: Record<string, unknown> | null): CampusHubDatabase {
  return {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => (row ? [row] : []),
        }),
      }),
    }),
  } as unknown as CampusHubDatabase;
}

function completeRow(): Record<string, unknown> {
  return {
    id: membershipId,
    tenantId,
    campusId,
    campusProvenance: "self_declared",
    academicDivisionId: divisionId,
    academicDivisionProvenance: "roster_derived",
    programmeId,
    programmeProvenance: "self_declared",
    academicYear: 2,
    academicYearProvenance: "institution_verified",
    residenceState: "resident",
    residenceId,
    residenceProvenance: "self_declared",
  };
}

describe("DrizzleMembershipRepository audience facts", () => {
  it("maps a complete row without upgrading provenance", async () => {
    const repository = new DrizzleMembershipRepository(
      databaseReturning(completeRow()),
    );

    const result = await repository.findMembershipAudienceFactsByIdForTenant(
      tenantId,
      membershipId,
    );

    expect(isMembershipAudienceFacts(result)).toBe(true);
    expect(result).toMatchObject({
      campus: { value: campusId, provenance: "self_declared" },
      academicDivision: { value: divisionId, provenance: "roster_derived" },
      programme: { value: programmeId, provenance: "self_declared" },
      academicYear: { value: 2, provenance: "institution_verified" },
      residence: {
        state: "resident",
        residenceId,
        provenance: "self_declared",
      },
    });
  });

  it("maps optional fields and unknown Residence canonically", async () => {
    const repository = new DrizzleMembershipRepository(
      databaseReturning({
        ...completeRow(),
        academicDivisionId: null,
        academicDivisionProvenance: "optional",
        programmeId: null,
        programmeProvenance: "optional",
        academicYear: null,
        academicYearProvenance: "optional",
        residenceState: "unknown",
        residenceId: null,
        residenceProvenance: "optional",
      }),
    );

    const result = await repository.findMembershipAudienceFactsByIdForTenant(
      tenantId,
      membershipId,
    );

    expect(result).toMatchObject({
      academicDivision: { value: null, provenance: "optional" },
      programme: { value: null, provenance: "optional" },
      academicYear: { value: null, provenance: "optional" },
      residence: { state: "unknown", residenceId: null, provenance: "optional" },
    });
  });

  it("returns null for missing Campus and invalid persisted facts", async () => {
    const missingCampus = new DrizzleMembershipRepository(
      databaseReturning({
        ...completeRow(),
        campusId: null,
        campusProvenance: null,
      }),
    );
    const invalidFacts = new DrizzleMembershipRepository(
      databaseReturning({
        ...completeRow(),
        academicYear: 0,
        residenceState: "unknown",
        residenceId: null,
        residenceProvenance: "self_declared",
      }),
    );

    await expect(
      missingCampus.findMembershipAudienceFactsByIdForTenant(
        tenantId,
        membershipId,
      ),
    ).resolves.toBeNull();
    await expect(
      invalidFacts.findMembershipAudienceFactsByIdForTenant(
        tenantId,
        membershipId,
      ),
    ).resolves.toBeNull();
  });

  it("rejects malformed identifiers before querying", async () => {
    const repository = new DrizzleMembershipRepository({
      select: () => {
        throw new Error("malformed identifier reached SQL");
      },
    } as unknown as CampusHubDatabase);

    await expect(
      repository.findMembershipAudienceFactsByIdForTenant("bad", membershipId),
    ).resolves.toBeNull();
    await expect(
      repository.findMembershipAudienceFactsByIdForTenant(tenantId, "bad"),
    ).resolves.toBeNull();
  });

  it("returns null when the Tenant-scoped query finds no row", async () => {
    const repository = new DrizzleMembershipRepository(databaseReturning(null));

    await expect(
      repository.findMembershipAudienceFactsByIdForTenant(
        tenantId,
        membershipId,
      ),
    ).resolves.toBeNull();
  });
});


describe("single bounded tenant+identity membership snapshot",()=>{
 const now=new Date("2026-12-01T00:00:00Z"),tenant={id:tenantId,slug:"alpha",displayName:"Fictional Alpha",status:"active",timezone:"Africa/Kampala",createdAt:now,updatedAt:now},membership={id:membershipId,tenantId,identitySubjectId:"fictional-subject",assuranceLevel:"L2",lifecycle:"verified",createdAt:now,updatedAt:now};
 function setup(rows:unknown[]){
   const limit=vi.fn().mockResolvedValue(rows),where=vi.fn(()=>({limit})),join=vi.fn(()=>({where})),from=vi.fn(()=>({innerJoin:join})),select=vi.fn(()=>({from}));
   return {repository:new DrizzleMembershipRepository({select} as unknown as CampusHubDatabase),select,join,where,limit};
 }
 it("uses one joined bounded query and returns only canonical expected scope",async()=>{
   const x=setup([{tenant,membership}]);expect(await x.repository.findMembershipTenantSnapshotForIdentityAndSlug("fictional-subject","alpha")).toEqual({tenant,membership,audienceFacts:null});
   expect(x.select).toHaveBeenCalledTimes(1);expect(x.join).toHaveBeenCalledTimes(1);expect(x.where).toHaveBeenCalledTimes(1);expect(x.limit).toHaveBeenCalledExactlyOnceWith(2);
 });
 it.each([{rows:[]},{rows:[{tenant,membership},{tenant,membership}]},{rows:[{tenant,membership:{...membership,identitySubjectId:"foreign"}}]},{rows:[{tenant:{...tenant,slug:"beta"},membership}]},{rows:[{tenant,membership:{...membership,tenantId:"99999999-9999-4999-8999-999999999999"}}]}])("rejects no row, duplicate or inconsistent snapshot %o",async({rows})=>{
   const x=setup(rows);expect(await x.repository.findMembershipTenantSnapshotForIdentityAndSlug("fictional-subject","alpha")).toBeNull();
 });
 it("rejects malformed or empty hints before SQL",async()=>{
   const x=setup([]);expect(await x.repository.findMembershipTenantSnapshotForIdentityAndSlug("","alpha")).toBeNull();expect(await x.repository.findMembershipTenantSnapshotForIdentityAndSlug("fictional-subject","bad slug")).toBeNull();expect(x.select).not.toHaveBeenCalled();
 });
});

describe("bounded own Membership, audience facts and campus projection",()=>{
 const now=new Date("2026-12-29T00:00:00Z"),m={...completeRow(),identitySubjectId:"fictional-subject",assuranceLevel:"L2",lifecycle:"verified",createdAt:now,updatedAt:now},campus={id:campusId,tenantId,label:"Own campus",status:"active"};
 function setup(rows:unknown[]){const limit=vi.fn().mockResolvedValue(rows),where=vi.fn(()=>({limit})),join=vi.fn(()=>({where})),from=vi.fn(()=>({innerJoin:join})),select=vi.fn(()=>({from}));return {repository:new DrizzleMembershipRepository({select} as unknown as CampusHubDatabase),select,join,where,limit}}
 it("uses one joined SQL statement and canonical facts without upgrading provenance",async()=>{const x=setup([{membership:m,campus}]);expect(await x.repository.findOwnMembershipCampusProfile(tenantId,membershipId,"fictional-subject")).toMatchObject({membership:{id:membershipId,tenantId,identitySubjectId:"fictional-subject"},facts:{campus:{value:campusId,provenance:"self_declared"},academicYear:{value:2,provenance:"institution_verified"}},campusLabel:"Own campus"});expect(x.select).toHaveBeenCalledOnce();expect(x.join).toHaveBeenCalledOnce();expect(x.limit).toHaveBeenCalledExactlyOnceWith(2)});
 it.each([{rows:[]},{rows:[{membership:m,campus},{membership:m,campus}]},{rows:[{membership:{...m,identitySubjectId:"other"},campus}]},{rows:[{membership:{...m,lifecycle:"on_leave"},campus}]},{rows:[{membership:m,campus:{...campus,tenantId:"other"}}]},{rows:[{membership:m,campus:{...campus,status:"inactive"}}]},{rows:[{membership:{...m,campusProvenance:"invalid"},campus}]}])("denies missing/duplicate/mismatched current facts %o",async({rows})=>{const x=setup(rows);expect(await x.repository.findOwnMembershipCampusProfile(tenantId,membershipId,"fictional-subject")).toBeNull()});
 it("validates own identifiers before SQL",async()=>{const x=setup([]);expect(await x.repository.findOwnMembershipCampusProfile("bad",membershipId,"subject")).toBeNull();expect(await x.repository.findOwnMembershipCampusProfile(tenantId,membershipId,"")).toBeNull();expect(x.select).not.toHaveBeenCalled()});
});
