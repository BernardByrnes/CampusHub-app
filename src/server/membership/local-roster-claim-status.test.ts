import {afterEach,expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));const {execute,fixture}=vi.hoisted(()=>({execute:vi.fn(),fixture:vi.fn()}));
vi.mock("@/server/db/client",()=>({db:{execute}}));vi.mock("./local-pending-membership-fixture",()=>({localPendingMembershipFixture:fixture}));
import {localRosterClaimConfigured} from "./local-roster-claim-mode";
import {localRosterClaimContextCode,readLocalClaimStatus} from "./local-roster-claim-status";
const target="postgresql://fake@127.0.0.1:61234/campushub_local_roster_claim_0123456789abcdef_auth_test",id=(n:number)=>"a0000000-0000-4000-8000-"+String(n).padStart(12,"0");
const context={tenantId:id(1),membershipId:id(2),identitySubjectId:id(3),tenantStatus:"active" as const,membershipStatus:"verified" as const,assuranceLevel:"L2" as const};
const pair={tenantId:id(1),applicantSubjectId:id(3),reviewerSubjectId:id(4),reviewerMembershipId:id(5)};
afterEach(()=>{vi.unstubAllEnvs();execute.mockReset();fixture.mockReset()});
it("recognizes only exact named claim DB and does no query in normal modes",async()=>{
 expect(localRosterClaimConfigured({DATABASE_URL:target})).toBe(true);
 expect(localRosterClaimConfigured({DATABASE_URL:target.replace("claim","review")})).toBe(false);
 vi.stubEnv("DATABASE_URL",target.replace("claim","review"));expect(await localRosterClaimContextCode(context)).toBeNull();expect(execute).not.toHaveBeenCalled();
});
it("fails closed on invalid claim fixture and missing or malformed mask, exact frozen code from masked own row",async()=>{
 vi.stubEnv("DATABASE_URL",target);expect(await localRosterClaimContextCode(context)).toBe("TENANT_SCOPE_NOT_FOUND");
 fixture.mockReturnValue({claimEnabled:true,plan:{rosterReviews:[pair]}});
 execute.mockResolvedValue({rows:[]});expect(await localRosterClaimContextCode(context)).toBe("TENANT_SCOPE_NOT_FOUND");
 execute.mockResolvedValue({rows:[{state:"held",frozen:false,dispute_requested:false}]});expect(await localRosterClaimContextCode(context)).toBe("TENANT_SCOPE_NOT_FOUND");
 execute.mockResolvedValue({rows:[{state:"reserved",frozen:false,dispute_requested:false}]});expect(await localRosterClaimContextCode(context)).toBeNull();
 execute.mockResolvedValue({rows:[{state:"reserved",frozen:true,dispute_requested:false}]});expect(await localRosterClaimContextCode(context)).toBe("VERIFICATION_CLAIM_FROZEN");
 expect(await localRosterClaimContextCode({...context,tenantId:id(9)})).toBe("TENANT_SCOPE_NOT_FOUND");
 expect(await localRosterClaimContextCode({...context,identitySubjectId:id(4),membershipId:id(5)})).toBeNull();
 execute.mockResolvedValue({rows:[{state:"none",frozen:false,dispute_requested:false}]});expect(await readLocalClaimStatus({execute} as never,id(1),id(2))).toBeNull();
});
