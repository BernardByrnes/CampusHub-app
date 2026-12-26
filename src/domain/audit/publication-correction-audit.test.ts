import {describe,it,expect} from "vitest";
import {normalizePublicationRevisionAuditEventFacts,normalizeAuditIntegrityEnvelope} from "./audit-event";
const facts={previousVersion:3,newVersion:4,lifecycle:"published"};
const uuid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const envelope={integrityFormatVersion:1,eventContractVersion:1,tenantId:uuid(1),sequence:2,eventId:uuid(2),
  eventType:"publication.corrected",actorMembershipId:uuid(3),resourceType:"publication",resourceId:uuid(4),
  resourceVersion:4,occurredAt:"2026-12-26T09:00:00.000Z",eventFacts:facts,previousHash:"a".repeat(64),keyVersion:1};
describe("local closed publication correction event",()=>{
  it("normalizes only exact minimized correction facts and envelope current version",()=>{
    expect(normalizePublicationRevisionAuditEventFacts(facts,"publication.corrected",4)).toEqual(facts);
    expect(normalizeAuditIntegrityEnvelope(envelope)?.eventFacts).toEqual(facts);
    expect(normalizeAuditIntegrityEnvelope({...envelope,resourceVersion:5})).toBeNull();
    expect(normalizeAuditIntegrityEnvelope({...envelope,resourceType:"event"})).toBeNull();
  });
  it("does not accept raw content or nonconsecutive revisions",()=>{
    expect(normalizePublicationRevisionAuditEventFacts({...facts,reason:"fictional text"},"publication.corrected",4)).toBeNull();
    expect(normalizePublicationRevisionAuditEventFacts({...facts,previousVersion:2},"publication.corrected",4)).toBeNull();
    expect(normalizePublicationRevisionAuditEventFacts({...facts,lifecycle:"archived"},"publication.corrected",4)).toBeNull();
    expect(normalizeAuditIntegrityEnvelope({...envelope,eventType:"publication.published"})).toBeNull();
    expect(normalizeAuditIntegrityEnvelope({...envelope,eventType:"publication.retracted"})).toBeNull();
  });
});
