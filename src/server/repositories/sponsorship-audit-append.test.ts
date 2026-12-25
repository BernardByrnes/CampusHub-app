import { describe, expect, it, vi } from "vitest";
import { StaticAuditIntegrityKeyProvider, type AuditIntegrityKeyProvider } from "@/domain/audit/audit-integrity-key-provider";
import { auditEventToIntegrityEnvelope, computeAuditCurrentHash } from "@/domain/audit/audit-integrity";
import type { AuditEvent } from "@/domain/audit/audit-event";
import { auditEvents, memberships, sponsors, sponsorPlacements } from "@/server/db/schema";
import { DrizzleAuditEventRepository, type SponsorshipAuditMutationAppendInput } from "./audit-event-repository";

const id=(n:number)=>"10000000-0000-4000-8000-"+String(n).padStart(12,"0");
const tenantId=id(1),actorMembershipId=id(2),resourceId=id(3),at=new Date("2026-12-25T12:00:00.000Z");
const key=new Uint8Array(32).fill(17),wrongKey=new Uint8Array(32).fill(23);
const provider=new StaticAuditIntegrityKeyProvider(1,new Map([[1,key]]));
const input:SponsorshipAuditMutationAppendInput={tenantId,actorMembershipId,resourceType:"sponsor",resourceId,resourceVersion:1,
  eventType:"sponsor.created",occurredAt:at.toISOString(),eventFacts:{action:"created",version:1}};
const actor={id:actorMembershipId,tenantId,lifecycle:"verified"};
const sponsor={id:resourceId,tenantId,version:1,createdAt:at,updatedAt:at,createdPrecise:true,updatedPrecise:true};
function oldHead(){
  const e:AuditEvent={id:id(4),tenantId,sequence:1,eventType:"event.created",actorMembershipId,resourceType:"event",resourceId:id(5),
    resourceVersion:1,occurredAt:at,eventFacts:{action:"created",lifecycle:"draft",version:1},previousHash:"0".repeat(64),
    currentHash:"",keyVersion:1,integrityFormatVersion:1,eventContractVersion:1};
  return {...e,currentHash:computeAuditCurrentHash(auditEventToIntegrityEnvelope(e),key)};
}
function fixture(options:{actor?:unknown;sponsor?:unknown;placement?:unknown;head?:unknown;keyProvider?:AuditIntegrityKeyProvider;returned?:Record<string,unknown>}={}){
  const read=vi.fn((table:unknown)=>{
    if(table===memberships)return [options.actor??actor];
    if(table===sponsors)return [options.sponsor??sponsor];
    if(table===sponsorPlacements)return [options.placement];
    if(table===auditEvents)return options.head?[options.head]:[];
    throw Error("Unexpected table");
  });
  const select=vi.fn(()=>({from:(table:unknown)=>({where:()=>({
    limit:async()=>read(table),orderBy:()=>({limit:async()=>read(table)}),
  })})}));
  const insert=vi.fn(()=>({values:(row:Record<string,unknown>)=>({returning:async()=>[{...row,...options.returned}]})}));
  const tx={select,insert} as never;
  const repo=new DrizzleAuditEventRepository({database:{select} as never,keyProvider:options.keyProvider??provider,eventIdFactory:()=>id(9)});
  return {repo,tx,select,insert,read};
}
describe("unexposed Sponsorship audit append; exact transaction facts and signed head",()=>{
  it.each([{tenantId:"bad"},{actorMembershipId:"bad"},{resourceType:"event"},{resourceVersion:0},{occurredAt:"2026-12-25"},
    {resourceVersion:2},{eventType:"sponsor.unknown"},{eventFacts:{action:"created",version:1,rawUrl:"canary"}},{identitySubjectId:"foreign"}])
    ("malformed input denied before DB %j",async patch=>{
      const f=fixture();await expect(f.repo.appendSponsorshipMutationInTransaction(f.tx,{...input,...patch} as never)).rejects.toThrow();
      expect(f.select).not.toHaveBeenCalled();expect(f.insert).not.toHaveBeenCalled();
    });
  it("exact own scope and persisted row, returns only existing minimal receipt",async()=>{
    const f=fixture();expect(await f.repo.appendSponsorshipMutationInTransaction(f.tx,input)).toEqual(input);
    expect(f.read.mock.calls.map(([t])=>t)).toEqual([memberships,sponsors,auditEvents]);expect(f.insert).toHaveBeenCalledTimes(1);
  });
  it.each([{tenantId:id(7)},{id:id(7)},{lifecycle:"suspended"}])("foreign or inactive actor denied %j",async patch=>{
    const f=fixture({actor:{...actor,...patch}});await expect(f.repo.appendSponsorshipMutationInTransaction(f.tx,input)).rejects.toThrow();
    expect(f.read.mock.calls.map(([t])=>t)).toEqual([memberships]);expect(f.insert).not.toHaveBeenCalled();
  });
  it.each([{tenantId:id(7)},{id:id(7)},{version:2},{updatedPrecise:false},{createdPrecise:false},{updatedAt:new Date(at.getTime()+1)}])
    ("wrong exact Sponsor persisted version/material time %j",async patch=>{
      const f=fixture({sponsor:{...sponsor,...patch}});await expect(f.repo.appendSponsorshipMutationInTransaction(f.tx,input)).rejects.toThrow();
      expect(f.read.mock.calls.map(([t])=>t)).toEqual([memberships,sponsors]);expect(f.insert).not.toHaveBeenCalled();
    });
  it("verify current old-type signed head before extending",async()=>{
    const head=oldHead(),f=fixture({head});expect(await f.repo.appendSponsorshipMutationInTransaction(f.tx,input)).toEqual(input);
    expect(f.insert).toHaveBeenCalledTimes(1);
    const bad=fixture({head:{...head,currentHash:"f".repeat(64)}});await expect(bad.repo.appendSponsorshipMutationInTransaction(bad.tx,input)).rejects.toThrow("invalid Tenant head");
    expect(bad.insert).not.toHaveBeenCalled();
  });
  it.each([
    new StaticAuditIntegrityKeyProvider(1,new Map([[1,wrongKey]])),
    new StaticAuditIntegrityKeyProvider(2,new Map([[2,key]])),
    new StaticAuditIntegrityKeyProvider(1,new Map([[1,new Uint8Array(7)]])),
  ])("wrong, missing old or short prior verification key cannot extend",async keyProvider=>{
    const f=fixture({head:oldHead(),keyProvider});await expect(f.repo.appendSponsorshipMutationInTransaction(f.tx,input)).rejects.toThrow("invalid Tenant head");
    expect(f.insert).not.toHaveBeenCalled();
  });
  it("rotated signing key with legitimate old verification key can extend",async()=>{
    const f=fixture({head:oldHead(),keyProvider:new StaticAuditIntegrityKeyProvider(2,new Map([[1,key],[2,wrongKey]]))});
    expect(await f.repo.appendSponsorshipMutationInTransaction(f.tx,input)).toEqual(input);
  });
  it("missing signing key, short signing key or mismatched verification key denies even genesis",async()=>{
    for(const keyProvider of [new StaticAuditIntegrityKeyProvider(1,new Map()),new StaticAuditIntegrityKeyProvider(1,new Map([[1,new Uint8Array(7)]])),
       {getActiveSigningKey:()=>({keyVersion:1,key}),getVerificationKey:()=>wrongKey}]){
      const f=fixture({keyProvider});await expect(f.repo.appendSponsorshipMutationInTransaction(f.tx,input)).rejects.toThrow();
      expect(f.insert).not.toHaveBeenCalled();
    }
  });
  it.each([{sequence:2147483647},{previousHash:"1".repeat(64)},{tenantId:id(7)}])("invalid scoped prior head %j",async patch=>{
    const changed={...oldHead(),...patch},head={...changed,currentHash:computeAuditCurrentHash(auditEventToIntegrityEnvelope(changed),key)};
    const f=fixture({head});await expect(f.repo.appendSponsorshipMutationInTransaction(f.tx,input)).rejects.toThrow("invalid Tenant head");
    expect(f.insert).not.toHaveBeenCalled();
  });
  it.each([{actorMembershipId:id(7)},{currentHash:"f".repeat(64)},{sequence:2},{resourceVersion:2}])
    ("invalid RETURNING envelope must throw and caller rolls back %j",async returned=>{
      const f=fixture({returned});await expect(f.repo.appendSponsorshipMutationInTransaction(f.tx,input)).rejects.toThrow();
      expect(f.insert).toHaveBeenCalledTimes(1);
    });
  it("approval exact persisted actor/version/policy/affirmation and transition timestamp, no material fields needed",async()=>{
    const approval:SponsorshipAuditMutationAppendInput={...input,resourceType:"placement",eventType:"placement.approved",resourceVersion:2,
      eventFacts:{action:"approved",lifecycle:"approved",version:2,approvalDraftVersion:1,policyVersion:"fictional",complianceAffirmed:true}};
    const row={id:resourceId,tenantId,version:2,lifecycle:"approved",creator:id(8),approver:actorMembershipId,suspender:null,
      draftVersion:1,approvedVersion:2,policyVersion:"fictional",affirmed:true,createdAt:at,updatedAt:at,approvedAt:at,suspendedAt:null,
      createdPrecise:true,updatedPrecise:true,approvedPrecise:true,suspendedPrecise:null};
    const f=fixture({placement:row});expect(await f.repo.appendSponsorshipMutationInTransaction(f.tx,approval)).toEqual(approval);
    for(const patch of [{approver:id(8)},{policyVersion:"other"},{affirmed:false},{approvedPrecise:false},{approvedAt:new Date(at.getTime()+1)}]){
      const bad=fixture({placement:{...row,...patch}});await expect(bad.repo.appendSponsorshipMutationInTransaction(bad.tx,approval)).rejects.toThrow();
      expect(bad.insert).not.toHaveBeenCalled();
    }
  });
});
