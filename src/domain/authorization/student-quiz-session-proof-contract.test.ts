import { describe, expect, it, vi } from "vitest";
import { createSyntheticStudentQuizSessionContract } from "./student-quiz-session-proof-contract";

const tenantA="00000000-0000-4000-8000-000000000001",tenantB="00000000-0000-4000-8000-000000000002";
const memberA="00000000-0000-4000-8000-000000000003",memberB="00000000-0000-4000-8000-000000000004";
const scope={tenantId:tenantA,membershipId:memberA,identitySubjectId:"synthetic-account"},otherScope={tenantId:tenantB,membershipId:memberB,identitySubjectId:scope.identitySubjectId};
const sessionId="synthetic-session-id",token="synthetic-test-bearer-only";
const provider={user:{id:scope.identitySubjectId},session:{id:sessionId,userId:scope.identitySubjectId,token}};
const at=new Date("2026-12-25T09:00:00.000Z");
const basic={...scope,sessionId,credentialMatched:true,tenantStatus:"active",membershipStatus:"verified",module:"quiz",moduleEnabled:true,
  assuranceLevel:"L1",sessionCreatedAt:at,sessionExpiresAt:new Date(at.getTime()+3600000),databaseTime:new Date(at.getTime()+1),
  requiresAccountMfa:false,accountTwoFactorEnabled:false,factorVerified:false,mfaVerifiedAt:null};
const mfa={...basic,requiresAccountMfa:true,accountTwoFactorEnabled:true,factorVerified:true,mfaVerifiedAt:at};
function fixture(e:unknown=basic,p:unknown=provider){
 const readVerifiedProviderSession=vi.fn(async()=>p);
 const readLockedCurrentEvidence=vi.fn(async()=>e);
 const contract=createSyntheticStudentQuizSessionContract({readVerifiedProviderSession,readLockedCurrentEvidence});
 return {contract,readVerifiedProviderSession,readLockedCurrentEvidence};
}
describe("unexposed synthetic Quiz provider proof contract",()=>{
 it("only verified provider output captures a private opaque closure proof, not user/credential DTO",async()=>{
   const f=fixture(),headers=new Headers({cookie:"synthetic-only-signed-cookie"});
   const proof=await f.contract.capture(headers);
   expect(proof).not.toBeNull();
   expect(Object.keys(proof!)).toEqual([]);
   expect(JSON.stringify(proof)).toBe("{}");
   expect(await f.contract.verifyCurrent(proof,scope)).toBe(true);
   expect(f.readVerifiedProviderSession).toHaveBeenCalledWith(headers);
   expect(f.readLockedCurrentEvidence).toHaveBeenCalledTimes(1);
   // Do not echo/check raw token in failed-test output.
   expect(f.readLockedCurrentEvidence.mock.calls.length===1).toBe(true);
   for(const bad of [null,{},provider.session,{...provider,session:{...provider.session,userId:"foreign"}},{...provider,session:{...provider.session,token:sessionId}}]){
     expect(await fixture(basic,bad).contract.capture(headers)).toBeNull();
   }
 });
 it("forged or another issuer proof and mismatched subject fail before any evidence read",async()=>{
   const a=fixture(),b=fixture(),proof=await a.contract.capture(new Headers());
   expect(await b.contract.verifyCurrent(proof,scope)).toBe(false);
   expect(await a.contract.verifyCurrent({},scope)).toBe(false);
   expect(await a.contract.verifyCurrent(proof,{...scope,identitySubjectId:"foreign"})).toBe(false);
   expect(await a.contract.verifyCurrent(proof,{...scope,tenantId:"untrusted"})).toBe(false);
   expect(b.readLockedCurrentEvidence).not.toHaveBeenCalled();
   expect(a.readLockedCurrentEvidence).not.toHaveBeenCalled();
 });
 it("every operation requires fresh exact scope/credential, not a detached own read fact or old proof",async()=>{
   const f=fixture(),proof=await f.contract.capture(new Headers());
   expect(await f.contract.verifyCurrent(proof,scope)).toBe(true);
   for(const degraded of [null,{...basic,credentialMatched:false},{...basic,sessionId:"foreign"},{...basic,tenantId:tenantB},{...basic,membershipId:memberB},
     {...basic,identitySubjectId:"foreign"},{...basic,membershipStatus:"stale"},{...basic,tenantStatus:"suspended"},{...basic,moduleEnabled:false},{...basic,module:"event"},
     {...basic,assuranceLevel:"L0"},{...basic,requiresAccountMfa:null},{...basic,accountTwoFactorEnabled:null},
     {...basic,databaseTime:basic.sessionExpiresAt},{...basic,databaseTime:new Date(at.getTime()-1)}]){
       f.readLockedCurrentEvidence.mockResolvedValueOnce(degraded);
       expect(await f.contract.verifyCurrent(proof,scope)).toBe(false);
   }
   f.readLockedCurrentEvidence.mockResolvedValueOnce({...basic,...otherScope});
   expect(await f.contract.verifyCurrent(proof,otherScope)).toBe(true); // same account, independently resolved current B
   f.readLockedCurrentEvidence.mockRejectedValueOnce(Error("synthetic credential-bearing verifier error"));
   expect(await f.contract.verifyCurrent(proof,scope)).toBe(false);
 });
 it("ordinary nonprivileged password session allowed, dual-role in ANY university requires current whole-account MFA",async()=>{
   const f=fixture(),proof=await f.contract.capture(new Headers());
   f.readLockedCurrentEvidence.mockResolvedValueOnce({...basic,requiresAccountMfa:true});
   expect(await f.contract.verifyCurrent(proof,scope)).toBe(false);
   f.readLockedCurrentEvidence.mockResolvedValueOnce({...basic,...otherScope,requiresAccountMfa:true});
   expect(await f.contract.verifyCurrent(proof,otherScope)).toBe(false);
   f.readLockedCurrentEvidence.mockResolvedValueOnce({...mfa,...otherScope});
   expect(await f.contract.verifyCurrent(proof,otherScope)).toBe(true);
   for(const degraded of [{...mfa,factorVerified:false},{...mfa,mfaVerifiedAt:null},{...mfa,mfaVerifiedAt:new Date(at.getTime()+1)},
     {...mfa,accountTwoFactorEnabled:false},{...mfa,databaseTime:mfa.sessionExpiresAt},
     {...basic,accountTwoFactorEnabled:true,factorVerified:false}]){
     f.readLockedCurrentEvidence.mockResolvedValueOnce(degraded);
     expect(await f.contract.verifyCurrent(proof,scope)).toBe(false);
   }
   f.readLockedCurrentEvidence.mockResolvedValueOnce({...mfa,requiresAccountMfa:false});
   expect(await f.contract.verifyCurrent(proof,scope)).toBe(true); // optional student enrolled and actual current proof
 });
});
