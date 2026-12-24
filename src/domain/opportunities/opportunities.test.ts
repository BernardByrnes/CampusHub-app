import { describe, expect, it } from "vitest";
import {
  OPPORTUNITY_TYPES, parseOpportunityDraftInput, parseOpportunityApplicationUrl,
  isOpportunityDeadlineOpen, opportunityDeadlineTreatment,
} from "./opportunities";
import { evaluateOpportunityVetting, evaluateOpportunityPublishChecks, parseOpportunityVettingFacts, type OpportunityVettingFacts } from "./opportunity-vetting";

const scope = { tenantId: "00000000-0000-4000-8000-000000000001", opportunityId: "00000000-0000-4000-8000-000000000002", version: 1 };
const now = new Date("2027-01-01T12:00:00Z");
const deadline = new Date("2027-01-08T12:00:00Z");
const form = {
  type: "internship", title: " Summer internship ", description: "Engineering placement",
  providerName: "Example Organisation", eligibility: "Final year students",
  deadline, applicationMethod: "Apply through the provider's website",
  applicationUrl: "https://example.org/apply", visibility: "MEMBERS",
  audienceMode: "entire_tenant", audienceGroups: [],
};
function draft(overrides: Record<string, unknown> = {}) {
  const parsed = parseOpportunityDraftInput({ ...form, ...overrides }, scope);
  if (!parsed) throw new Error("Invalid test draft");
  return parsed;
}
const facts: OpportunityVettingFacts = {
  tenantId: scope.tenantId, opportunityId: scope.opportunityId,
  checkedVersion: 1, checkedUrl: form.applicationUrl,
  providerIdentity: "confirmed", paymentRequirement: "none", contactDetails: "confirmed",
  awardingBody: "unknown", domainMismatch: false, redirect: false,
  prohibitedDomain: false, prohibitedCategory: false, prohibitedBehaviour: false,
};

describe("Opportunity authoring and deadline contract", () => {
  it.each(OPPORTUNITY_TYPES)("accepts the specified opportunity type %s", type => {
    expect(draft({ type }).type).toBe(type);
  });
  it("normalizes text and copies mutable date and audience input", () => {
    const input = { ...form, deadline: new Date(deadline) };
    const parsed = parseOpportunityDraftInput(input, scope)!;
    expect(parsed.title).toBe("Summer internship");
    expect(parsed.deadline).not.toBe(input.deadline);
    expect(parsed.audienceGroups).not.toBe(input.audienceGroups);
  });
  it.each(Object.keys(form))("requires %s", key => {
    const missing: Record<string, unknown> = { ...form };
    delete missing[key];
    expect(parseOpportunityDraftInput(missing, scope)).toBeNull();
  });
  it.each(["tenantId", "opportunityId", "lifecycle", "vettingApproved", "version", "imageUrl"])("rejects extra authoring key %s", key => {
    expect(parseOpportunityDraftInput({ ...form, [key]: "forged" }, scope)).toBeNull();
  });
  it.each([
    { type: "job" }, { title: " " }, { deadline: new Date(NaN) }, { deadline: null },
    { visibility: "UNKNOWN" }, { audienceMode: "targeted" }, { eligibility: "" },
    { audienceGroups: [{ dimension: "academic_year", provenancePolicy: "allow_self_declared", academicYears: [4] }] },
  ])("rejects malformed draft %j", override => {
    expect(parseOpportunityDraftInput({ ...form, ...override }, scope)).toBeNull();
  });
  it("reuses the canonical audience dimensions and rejects duplicate groups", () => {
    const group = { dimension: "academic_year", provenancePolicy: "allow_self_declared", academicYears: [4] };
    expect(draft({ audienceMode: "targeted", audienceGroups: [group] }).audienceGroups).toEqual([group]);
    expect(parseOpportunityDraftInput({ ...form, audienceMode: "targeted", audienceGroups: [group, group] }, scope)).toBeNull();
    expect(parseOpportunityDraftInput(form, { ...scope, tenantId: "invalid" })).toBeNull();
  });
  it.each(["http://example.org", "javascript:alert(1)", "//example.org", "https://", "https://user:password@example.org", "https://example.org/ a", "https://example.org\\path", " https://example.org", "https://example.org\n/path"])("rejects unsafe or malformed HTTPS syntax %j", url => {
    expect(parseOpportunityApplicationUrl(url)).toBeNull();
  });
  it("canonicalizes HTTPS without claiming the destination is legitimate", () => {
    expect(parseOpportunityApplicationUrl("HTTPS://EXAMPLE.ORG/apply")).toBe("https://example.org/apply");
  });
  it("uses a strict deadline boundary", () => {
    expect(isOpportunityDeadlineOpen(deadline, now)).toBe(true);
    expect(isOpportunityDeadlineOpen(now, now)).toBe(false);
    expect(isOpportunityDeadlineOpen(now, deadline)).toBe(false);
    expect(isOpportunityDeadlineOpen(deadline, new Date(NaN))).toBe(false);
  });
  it("expires published opportunities at the deadline without exposing hidden states", () => {
    expect(opportunityDeadlineTreatment("published", deadline, now)).toBe("active");
    expect(opportunityDeadlineTreatment("published", deadline, deadline)).toBe("expired");
    expect(opportunityDeadlineTreatment("expired", deadline, now)).toBe("expired");
    for (const state of ["draft", "under_review", "suspended", "unpublished", "unknown"]) {
      expect(opportunityDeadlineTreatment(state, now, deadline)).toBe("hidden");
    }
  });
});

describe("Opportunity vetting — non-overridable blocks and review", () => {
  it("passes only current complete checks, not a publish authorization", () => {
    expect(evaluateOpportunityVetting(draft(), scope, facts, now)).toEqual({ status: "CHECKS_PASSED" });
  });
  it.each([
    [{ paymentRequirement: "required" }, "PAYMENT_REQUIRED"],
    [{ prohibitedDomain: true }, "PROHIBITED_DOMAIN"],
    [{ prohibitedCategory: true }, "PROHIBITED_CATEGORY"],
    [{ prohibitedBehaviour: true }, "PROHIBITED_BEHAVIOUR"],
  ] as const)("hard-blocks %j even with soft flags", (override, reason) => {
    expect(evaluateOpportunityVetting(draft(), scope, { ...facts, ...override, domainMismatch: true }, now))
      .toEqual({ status: "BLOCKED", reasons: [reason] });
  });
  it.each([
    [{ providerIdentity: "weak" }, "WEAK_PROVIDER_EVIDENCE"],
    [{ contactDetails: "unverifiable" }, "UNVERIFIABLE_CONTACT"],
    [{ domainMismatch: true }, "DOMAIN_MISMATCH"],
    [{ redirect: true }, "REDIRECT"],
  ] as const)("requires review for %j", (override, reason) => {
    expect(evaluateOpportunityVetting(draft(), scope, { ...facts, ...override }, now))
      .toEqual({ status: "REVIEW_REQUIRED", reasons: [reason] });
  });
  it.each([
    { paymentRequirement: "unknown" }, { prohibitedDomain: null }, { prohibitedCategory: null },
    { prohibitedBehaviour: null }, { providerIdentity: "unknown" }, { contactDetails: "unknown" },
    { checkedVersion: 2 }, { checkedUrl: "https://example.org/other" }, { tenantId: scope.opportunityId },
    { opportunityId: scope.tenantId },
  ] satisfies Partial<OpportunityVettingFacts>[])("fails closed for incomplete or stale facts %j", override => {
    expect(evaluateOpportunityVetting(draft(), scope, { ...facts, ...override }, now).status).toBe("INCOMPLETE");
  });
  it.each([
    { tenantId: scope.opportunityId }, { opportunityId: scope.tenantId },
    { checkedVersion: 2 }, { checkedUrl: "https://example.org/changed" },
  ])("does not attribute a hard-stop reason to this draft from mismatched facts %j", mismatch => {
    const unbound = { ...facts, paymentRequirement: "required", prohibitedDomain: true, ...mismatch } as const;
    expect(evaluateOpportunityVetting(draft(), scope, unbound, now))
      .toEqual({ status: "INCOMPLETE", reasons: ["CURRENT_VETTING_REQUIRED"] });
    expect(evaluateOpportunityVetting(draft(), scope, unbound, deadline))
      .toEqual({ status: "BLOCKED", reasons: ["DEADLINE_NOT_OPEN"] });
  });
  it("requires the complete closed observation shape and a representable version even in the standalone evaluator", () => {
    const partial = Object.fromEntries(Object.entries(facts).filter(([key]) => key !== "awardingBody"));
    const incomplete = { status: "INCOMPLETE", reasons: ["CURRENT_VETTING_REQUIRED"] };
    expect(evaluateOpportunityVetting(draft(), scope, { ...facts, override: true }, now)).toEqual(incomplete);
    expect(evaluateOpportunityVetting(draft(), scope, partial, now)).toEqual(incomplete);
    expect(evaluateOpportunityVetting(draft(), { ...scope, version: 2147483648 },
      { ...facts, checkedVersion: 2147483648 }, now)).toEqual(incomplete);
    expect(evaluateOpportunityVetting({ ...draft(), applicationUrl: "http://example.org" }, scope,
      { ...facts, paymentRequirement: "required" }, now)).toEqual({ status: "BLOCKED", reasons: ["INVALID_APPLICATION_URL"] });
  });
  it("requires actual checks and a positive version", () => {
    expect(evaluateOpportunityVetting(draft(), scope, null, now).status).toBe("INCOMPLETE");
    expect(evaluateOpportunityVetting(draft(), { ...scope, version: 0 }, facts, now).status).toBe("INCOMPLETE");
  });
  it.each(["scholarship", "fellowship"])("requires an identifiable awarding body for %s", type => {
    expect(evaluateOpportunityVetting(draft({ type }), scope, facts, now)).toMatchObject({ status: "INCOMPLETE", reasons: ["AWARDING_BODY_UNCONFIRMED"] });
    expect(evaluateOpportunityVetting(draft({ type }), scope, { ...facts, awardingBody: "confirmed" }, now)).toEqual({ status: "CHECKS_PASSED" });
  });
  it("rechecks URL and deadline at publish time", () => {
    expect(evaluateOpportunityVetting(draft(), scope, facts, deadline)).toMatchObject({ status: "BLOCKED", reasons: ["DEADLINE_NOT_OPEN"] });
    expect(evaluateOpportunityVetting({ ...draft(), applicationUrl: "http://example.org" }, scope, facts, now)).toMatchObject({ status: "BLOCKED", reasons: ["INVALID_APPLICATION_URL"] });
  });
});


describe("recorded vetting observation shape", () => {
  it("accepts and copies valid observations, preserving unknown and blocked facts", () => {
    const input = { ...facts, paymentRequirement: "required", prohibitedDomain: null, providerIdentity: "weak" };
    expect(parseOpportunityVettingFacts(input)).toEqual(input);
    expect(parseOpportunityVettingFacts(input)).not.toBe(input);
  });
  it.each(Object.keys(facts))("rejects omitted observation %s", key => {
    const input: Record<string, unknown> = { ...facts };
    delete input[key];
    expect(parseOpportunityVettingFacts(input)).toBeNull();
  });
  it.each([
    { tenantId: "invalid" }, { opportunityId: "invalid" }, { checkedVersion: 0 },
    { checkedVersion: 2147483648 }, { checkedVersion: 1.5 }, { checkedVersion: "1" },
    { checkedUrl: "http://example.org" }, { checkedUrl: "https://EXAMPLE.org/apply" },
    { providerIdentity: "approved" }, { paymentRequirement: true },
    { contactDetails: "verified" }, { awardingBody: null },
    { domainMismatch: "false" }, { redirect: null }, { prohibitedDomain: "false" },
    { prohibitedCategory: 0 }, { prohibitedBehaviour: undefined },
    { actorMembershipId: scope.tenantId }, { checkedAt: now }, { override: true },
  ])("rejects malformed or extra fields %j", fields => {
    expect(parseOpportunityVettingFacts({ ...facts, ...fields })).toBeNull();
  });
});


describe("Opportunity publish-time recheck contract", () => {
  const attempt = {
    id: "00000000-0000-4000-8000-000000000003",
    startedAt: new Date(now.getTime() - 1000),
    databaseTime: now,
  };
  const fresh = { attemptId: attempt.id, checkedAt: new Date(now.getTime() - 500), facts };
  it("requires separately bound recorded and publish-attempt observations", () => {
    expect(evaluateOpportunityPublishChecks(draft(), scope, facts, fresh, attempt)).toEqual({ status: "CHECKS_PASSED" });
    expect(evaluateOpportunityPublishChecks(draft(), scope, facts, null, attempt)).toMatchObject({ status: "INCOMPLETE", reasons: expect.arrayContaining(["CURRENT_PUBLISH_RECHECK_REQUIRED"]) });
    expect(evaluateOpportunityPublishChecks(draft(), scope, null, fresh, attempt)).toMatchObject({ status: "INCOMPLETE", reasons: expect.arrayContaining(["RECORDED_VETTING_REQUIRED"]) });
  });
  it.each([
    { attemptId: scope.tenantId },
    { checkedAt: new Date(attempt.startedAt.getTime() - 1) },
    { checkedAt: new Date(now.getTime() + 1) },
    { checkedAt: new Date(NaN) },
    { facts: { ...facts, checkedVersion: 2 } },
    { facts: { ...facts, tenantId: scope.opportunityId } },
    { facts: { ...facts, opportunityId: scope.tenantId } },
    { facts: { ...facts, checkedUrl: "https://example.org/changed" } },
    { facts: { ...facts, override: true } },
  ])("rejects stale or mismatched rechecks %j", override => {
    expect(evaluateOpportunityPublishChecks(draft(), scope, facts, { ...fresh, ...override }, attempt)).toMatchObject({ status: "INCOMPLETE", reasons: expect.arrayContaining(["CURRENT_PUBLISH_RECHECK_REQUIRED"]) });
  });
  it.each([
    { id: "invalid" },
    { startedAt: new Date(now.getTime() + 1) },
    { startedAt: new Date(NaN) },
  ])("rejects invalid attempts %j", fields => {
    expect(evaluateOpportunityPublishChecks(draft(), scope, facts, fresh, { ...attempt, ...fields }).status).toBe("INCOMPLETE");
  });
  it.each([
    [{ paymentRequirement: "required" }, "PAYMENT_REQUIRED"],
    [{ prohibitedDomain: true }, "PROHIBITED_DOMAIN"],
    [{ prohibitedCategory: true }, "PROHIBITED_CATEGORY"],
    [{ prohibitedBehaviour: true }, "PROHIBITED_BEHAVIOUR"],
  ] as const)("blocks %j in either observation regardless of other incomplete checks", (override, reason) => {
    expect(evaluateOpportunityPublishChecks(draft(), scope, { ...facts, ...override }, fresh, attempt)).toEqual({ status: "BLOCKED", reasons: [reason] });
    expect(evaluateOpportunityPublishChecks(draft(), scope, null, { ...fresh, facts: { ...facts, ...override } }, attempt)).toEqual({ status: "BLOCKED", reasons: [reason] });
  });
  it("unions historical and fresh soft flags without granting overrides", () => {
    expect(evaluateOpportunityPublishChecks(draft(), scope, { ...facts, domainMismatch: true }, { ...fresh, facts: { ...facts, redirect: true } }, attempt)).toEqual({ status: "REVIEW_REQUIRED", reasons: ["DOMAIN_MISMATCH", "REDIRECT"] });
  });
  it.each([
    { paymentRequirement: "unknown" }, { prohibitedDomain: null },
    { providerIdentity: "unknown" }, { contactDetails: "unknown" },
  ])("never promotes incomplete observations %j", override => {
    expect(evaluateOpportunityPublishChecks(draft(), scope, { ...facts, ...override }, fresh, attempt).status).toBe("INCOMPLETE");
    expect(evaluateOpportunityPublishChecks(draft(), scope, facts, { ...fresh, facts: { ...facts, ...override } }, attempt).status).toBe("INCOMPLETE");
  });
  it.each(["scholarship", "fellowship"])("requires awarding body in both checks for %s", type => {
    const confirmed = { ...facts, awardingBody: "confirmed" };
    expect(evaluateOpportunityPublishChecks(draft({ type }), scope, confirmed, fresh, attempt).status).toBe("INCOMPLETE");
    expect(evaluateOpportunityPublishChecks(draft({ type }), scope, confirmed, { ...fresh, facts: confirmed }, attempt).status).toBe("CHECKS_PASSED");
  });
  it("blocks expired deadline or invalid final database clock", () => {
    expect(evaluateOpportunityPublishChecks(draft({ deadline: now }), scope, facts, fresh, attempt)).toMatchObject({ status: "BLOCKED", reasons: ["DEADLINE_NOT_OPEN"] });
    expect(evaluateOpportunityPublishChecks(draft(), scope, facts, fresh, { ...attempt, databaseTime: new Date(NaN) }).status).toBe("BLOCKED");
  });
});
