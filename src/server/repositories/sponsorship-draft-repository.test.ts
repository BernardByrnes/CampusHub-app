import {describe,expect,it,vi} from "vitest";
import type { CampusHubDatabase } from "@/server/db/client";
import type { TrustedRequestContext } from "@/domain/authorization/trusted-request-context";
import {
  createSponsor,changeSponsor,createSponsorPlacementDraft,changeSponsorPlacementDraft,
  approveSponsorPlacementDraft,suspendSponsorPlacement,type SyntheticSponsorshipPorts,type SyntheticSponsorshipApprovalPorts,
} from "./sponsorship-draft-repository";
const tenant="10000000-0000-4000-8000-000000000001",member="20000000-0000-4000-8000-000000000001";
const id="30000000-0000-4000-8000-000000000001";
const context:TrustedRequestContext={tenantId:tenant,membershipId:member,identitySubjectId:"synthetic-subject",
  tenantStatus:"active",membershipStatus:"verified",assuranceLevel:"L2"};
const material={title:"Fictional placement",creativeRef:id,ctaLabel:"See offer",destinationUrl:"https://example.invalid",
  audience:{kind:"university"},startsAt:"2026-12-25T09:00:00.000Z",endsAt:"2026-12-26T09:00:00.000Z"};
function dependencies(){
 const transaction=vi.fn(async()=>{throw Error("unexpected transaction")});
 const db={transaction} as unknown as Pick<CampusHubDatabase,"transaction">;
 const ports:SyntheticSponsorshipPorts={readAuthority:vi.fn(),readSavePolicy:vi.fn(),appendAudit:vi.fn()};
 return {transaction,db,ports};
}
describe("unexposed Sponsorship draft commands, no browser authority",()=>{
 it.each([
   {name:" ",category:"cinema"},{name:"Example",category:"bad category"},
   {name:"Example",category:"cinema",tenantId:tenant},{name:"Example",category:"cinema",actorMembershipId:member},
   {name:"Example",category:"cinema",grant:true},{name:"Example",category:"cinema",id},
 ])("invalid Sponsor create rejects before transaction %j",async command=>{
   const d=dependencies();expect(await createSponsor(d.db,context,command,d.ports)).toEqual({kind:"INVALID_INPUT"});
   expect(d.transaction).not.toHaveBeenCalled();
 });
 it("rejects stale-shape, extra scope or unsafe Sponsor change command before transaction",async()=>{
  const d=dependencies();
  for(const command of [{sponsorId:id,expectedVersion:0,name:"Example",category:"cinema"},
   {sponsorId:id,expectedVersion:1,name:"Example",category:"cinema",identitySubjectId:"other"}]){
   expect(await changeSponsor(d.db,context,command,d.ports)).toEqual({kind:"INVALID_INPUT"});
  }
  expect(d.transaction).not.toHaveBeenCalled();
 });
 it.each([{audience:{kind:"verified_students"}},{audience:{kind:"university",assurance:"L2"}},
  {destinationUrl:"http://example.invalid"},{startsAt:"2026-12-25"},{endsAt:material.startsAt},{creativeRef:"bad"},
  {policyApproved:true},{tenantId:tenant},{version:1},{actorMembershipId:member}])
  ("invalid placement material rejects before resource/transaction %j",async patch=>{
   const d=dependencies();expect(await createSponsorPlacementDraft(d.db,context,{sponsorId:id,...material,...patch},d.ports)).toEqual({kind:"INVALID_INPUT"});
   expect(d.transaction).not.toHaveBeenCalled();
  });
 it("edit cannot provide Sponsor reassignment or authority flags",async()=>{
  const d=dependencies();expect(await changeSponsorPlacementDraft(d.db,context,{placementId:id,expectedVersion:1,sponsorId:id,...material},d.ports)).toEqual({kind:"INVALID_INPUT"});
  expect(d.transaction).not.toHaveBeenCalled();
 });
 it("missing mandatory ports and malformed trusted scope fail closed without transaction",async()=>{
  const d=dependencies();const valid={name:"Example",category:"cinema"};
  for(const ports of [undefined,{readAuthority:d.ports.readAuthority,readSavePolicy:d.ports.readSavePolicy},{...d.ports,readSavePolicy:null},{...d.ports,readAuthority:null}]){
   expect(await createSponsor(d.db,context,valid,ports as SyntheticSponsorshipPorts)).toEqual({kind:"DENIED"});
  }
  expect(await createSponsor(d.db,{...context,identitySubjectId:""},valid,d.ports)).toEqual({kind:"DENIED"});
  expect(d.transaction).not.toHaveBeenCalled();
 });
});

describe("unexposed exact approval/suspension command intent",()=>{
 const approval={placementId:id,expectedVersion:1,affirmed:true,confirmedPolicyVersion:"fictional-policy"};
 const deps=()=>{const d=dependencies();return {...d,approvalPorts:{...d.ports,readApprovePolicy:vi.fn()} as SyntheticSponsorshipApprovalPorts}};
 it.each([{affirmed:false},{expectedVersion:0},{confirmedPolicyVersion:""},{policyApproved:true},{tenantId:tenant},{material},{actorMembershipId:member},{sensitiveReauthCurrent:true}])("approval rejects extra or invalid intent before transaction %j",async patch=>{
  const d=deps();expect(await approveSponsorPlacementDraft(d.db,context,{...approval,...patch},d.approvalPorts)).toEqual({kind:"INVALID_INPUT"});expect(d.transaction).not.toHaveBeenCalled();
 });
 it.each([{expectedVersion:0},{lifecycle:"approved"},{policyApproved:true},{tenantId:tenant},{suspendedAt:"2026-12-25"}])("suspend rejects extra or invalid intent before transaction %j",async patch=>{
  const d=deps();expect(await suspendSponsorPlacement(d.db,context,{placementId:id,expectedVersion:2,...patch},d.ports)).toEqual({kind:"INVALID_INPUT"});expect(d.transaction).not.toHaveBeenCalled();
 });
 it("approval requires a combined policy/eligibility port and suspend requires only authority+audit",async()=>{
  const d=deps();expect(await approveSponsorPlacementDraft(d.db,context,approval,d.ports as unknown as SyntheticSponsorshipApprovalPorts)).toEqual({kind:"DENIED"});
  expect(await suspendSponsorPlacement(d.db,context,{placementId:id,expectedVersion:2},{readAuthority:d.ports.readAuthority,appendAudit:null} as unknown as SyntheticSponsorshipPorts)).toEqual({kind:"DENIED"});
  expect(d.transaction).not.toHaveBeenCalled();
 });
});
