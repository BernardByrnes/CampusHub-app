import { describe, expect, it, vi } from "vitest";
import { StaticAuditIntegrityKeyProvider } from "@/domain/audit/audit-integrity-key-provider";
import { verifyAuditEvent } from "@/domain/audit/audit-integrity";
import { auditEvents, opportunityVettingRecords } from "@/server/db/schema";
import type { AuditEventRow } from "@/server/db/schema/audit";
import { DrizzleAuditEventRepository, type AuditEventTransactionDatabase } from "./audit-event-repository";

const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const checkedAt=new Date("2026-12-24T00:00:00Z"), key=new Uint8Array(32).fill(9);
const input={tenantId:id(1),actorMembershipId:id(2),opportunityId:id(3),checkedVersion:1,vettingRecordId:id(4)};
const history={id:input.vettingRecordId,tenantId:input.tenantId,actorMembershipId:input.actorMembershipId,
  opportunityId:input.opportunityId,checkedVersion:1,checkedAt};
function fixture(record: object | null=history, head: object | null=null, active=true, alter?: (row: AuditEventRow)=>AuditEventRow) {
  const query=(rows: object[])=>({from:()=>({where:()=>({
    limit:async()=>rows,orderBy:()=>({limit:async()=>rows})
  })})});
  const select=vi.fn().mockImplementation(()=>query([]));
  select.mockImplementation(()=>({from:(table:unknown)=>query(table===opportunityVettingRecords?(record?[record]:[]):(head?[head]:[])).from()}));
  const insert=vi.fn((table:unknown)=>{
    expect(table).toBe(auditEvents);
    return {values:(row:AuditEventRow)=>({returning:async()=>[alter?alter(row):row]})};
  });
  const transaction={select,insert} as unknown as AuditEventTransactionDatabase;
  const keyProvider=new StaticAuditIntegrityKeyProvider(1,new Map(active?[[1,key]]:[]));
  const repo=new DrizzleAuditEventRepository({database:transaction,keyProvider,eventIdFactory:()=>id(5)});
  return {repo,transaction,select,insert,keyProvider};
}
describe("Opportunity recorded-assessment audit append candidate",()=>{
  it("requires and signs the exact historical row, linking the existing tenant chain without copying facts",async()=>{
    const f=fixture(history,{sequence:4,currentHash:"a".repeat(64)});
    const event=await f.repo.appendOpportunityAssessmentInTransaction(f.transaction,input);
    expect(event).toMatchObject({tenantId:input.tenantId,actorMembershipId:input.actorMembershipId,resourceId:input.opportunityId,
      resourceVersion:1,sequence:5,previousHash:"a".repeat(64),occurredAt:checkedAt,eventType:"opportunity.assessment_recorded",
      resourceType:"opportunity",eventFacts:{vettingRecordId:input.vettingRecordId}});
    expect(verifyAuditEvent(event,f.keyProvider)).toBe(true);
    expect(f.insert).toHaveBeenCalledTimes(1);
  });
  it.each([null,{...history,tenantId:id(9)},{...history,actorMembershipId:id(9)},
    {...history,opportunityId:id(9)},{...history,checkedVersion:2},{...history,id:id(9)},{...history,checkedAt:null}])("refuses missing or mismatched persisted record %j",async(row)=>{
    const f=fixture(row);
    await expect(f.repo.appendOpportunityAssessmentInTransaction(f.transaction,input)).rejects.toThrow();
    expect(f.insert).not.toHaveBeenCalled();
  });
  it("refuses invalid scope before DB access and has no generic append",async()=>{
    const f=fixture();
    await expect(f.repo.appendOpportunityAssessmentInTransaction(f.transaction,{...input,tenantId:"invalid"})).rejects.toThrow();
    expect(f.select).not.toHaveBeenCalled();
    expect(f.insert).not.toHaveBeenCalled();
  });
  it("rejects unavailable signing key and a returned row with altered binding",async()=>{
    const absent=fixture(history,null,false);
    await expect(absent.repo.appendOpportunityAssessmentInTransaction(absent.transaction,input)).rejects.toThrow();
    expect(absent.insert).not.toHaveBeenCalled();
    const altered=fixture(history,null,true,row=>({...row,eventFacts:{vettingRecordId:id(9)}}));
    await expect(altered.repo.appendOpportunityAssessmentInTransaction(altered.transaction,input)).rejects.toThrow();
  });
});
