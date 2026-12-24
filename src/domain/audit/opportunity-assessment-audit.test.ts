import { describe, expect, it } from "vitest";
import { AUDIT_GENESIS_HASH, normalizeAuditIntegrityEnvelope, normalizeOpportunityAssessmentAuditFacts, canonicalizeAuditIntegrityEnvelope } from "./audit-event";
import { computeAuditCurrentHash } from "./audit-integrity";

const id = (n: number) => "00000000-0000-4000-8000-" + String(n).padStart(12,"0");
const valid = { integrityFormatVersion: 1, eventContractVersion: 1, tenantId: id(1), sequence: 1, eventId: id(2),
  eventType: "opportunity.assessment_recorded", actorMembershipId: id(3), resourceType: "opportunity", resourceId: id(4),
  resourceVersion: 3, occurredAt: "2026-12-24T00:00:00.000Z", eventFacts: { vettingRecordId: id(5) }, previousHash: AUDIT_GENESIS_HASH, keyVersion: 1 };

describe("Opportunity assessment audit candidate (recorded, never approved)", () => {
  it("adds only the closed historical record link to the established envelope", () => {
    expect(normalizeOpportunityAssessmentAuditFacts(valid.eventFacts)).toEqual(valid.eventFacts);
    expect(normalizeAuditIntegrityEnvelope(valid)).toEqual(valid);
    const key = new Uint8Array(32).fill(7); // synthetic fixture, not a real key
    expect(computeAuditCurrentHash(valid, key)).toMatch(/^[0-9a-f]{64}$/);
    expect(computeAuditCurrentHash({...valid,eventFacts:{vettingRecordId:id(6)}},key)).not.toBe(computeAuditCurrentHash(valid,key));
  });
  it.each([{}, {vettingRecordId:"invalid"}, {...valid.eventFacts,approved:true},
    {...valid.eventFacts, url:"https://example.org/apply"}, {...valid.eventFacts, actorIdentity:"forbidden"},
    {...valid.eventFacts, outcome:"passed"}, {...valid.eventFacts, policy:"unknown"}])("rejects unreviewed facts %j", facts => {
    expect(normalizeOpportunityAssessmentAuditFacts(facts)).toBeNull();
    expect(normalizeAuditIntegrityEnvelope({...valid,eventFacts:facts})).toBeNull();
  });
  it.each([{resourceType:"publication"},{eventType:"opportunity.published"},{eventType:"opportunity.override"},{resourceVersion:0},
    {resourceVersion:2147483648},{eventContractVersion:2}])("rejects wrong contract/resource/version %j", fields => {
    expect(normalizeAuditIntegrityEnvelope({...valid,...fields})).toBeNull();
  });
  it("does not invent a replacement for an existing publication event", () => {
    expect(() => canonicalizeAuditIntegrityEnvelope({...valid,eventType:"publication.published",resourceType:"publication"})).toThrow();
  });
});
