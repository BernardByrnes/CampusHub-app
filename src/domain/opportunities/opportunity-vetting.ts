import "server-only";

import { isUuid } from "@/domain/identifiers/uuid";
import { isOpportunityDeadlineOpen, parseOpportunityApplicationUrl, type OpportunityDraftInput } from "./opportunities";

/**
 * Facts must eventually be loaded from recorded vetting and fresh Platform
 * policy checks by an authorized server workflow, never accepted as a
 * browser-provided verdict. No policy store or override authority is introduced.
 */
export type OpportunityVettingFacts = Readonly<{
  tenantId: string;
  opportunityId: string;
  checkedVersion: number;
  checkedUrl: string;
  providerIdentity: "confirmed" | "weak" | "unknown";
  paymentRequirement: "none" | "required" | "unknown";
  contactDetails: "confirmed" | "unverifiable" | "unknown";
  awardingBody: "confirmed" | "unconfirmed" | "unknown";
  domainMismatch: boolean;
  redirect: boolean;
  prohibitedDomain: boolean | null;
  prohibitedCategory: boolean | null;
  prohibitedBehaviour: boolean | null;
}>;

const factKeys = [
  "tenantId", "opportunityId", "checkedVersion", "checkedUrl",
  "providerIdentity", "paymentRequirement", "contactDetails", "awardingBody",
  "domainMismatch", "redirect", "prohibitedDomain", "prohibitedCategory", "prohibitedBehaviour",
] as const;

/** Validate the shape of historical observations, not their truth or authority. */
export function parseOpportunityVettingFacts(value: unknown): OpportunityVettingFacts | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const facts = value as Record<string, unknown>;
  if (Object.keys(facts).length !== factKeys.length ||
      factKeys.some(key => !Object.prototype.hasOwnProperty.call(facts, key))) return null;
  if (!isUuid(facts.tenantId) || !isUuid(facts.opportunityId) ||
      typeof facts.checkedVersion !== "number" || !Number.isInteger(facts.checkedVersion) ||
      facts.checkedVersion < 1 || facts.checkedVersion > 2147483647 ||
      typeof facts.checkedUrl !== "string" || parseOpportunityApplicationUrl(facts.checkedUrl) !== facts.checkedUrl ||
      !["confirmed", "weak", "unknown"].includes(facts.providerIdentity as string) ||
      !["none", "required", "unknown"].includes(facts.paymentRequirement as string) ||
      !["confirmed", "unverifiable", "unknown"].includes(facts.contactDetails as string) ||
      !["confirmed", "unconfirmed", "unknown"].includes(facts.awardingBody as string) ||
      typeof facts.domainMismatch !== "boolean" || typeof facts.redirect !== "boolean" ||
      [facts.prohibitedDomain, facts.prohibitedCategory, facts.prohibitedBehaviour]
        .some(flag => flag !== null && typeof flag !== "boolean")) return null;
  return { ...facts } as OpportunityVettingFacts;
}

export type OpportunityVettingDecision =
  | Readonly<{ status: "BLOCKED"; reasons: readonly string[] }>
  | Readonly<{ status: "INCOMPLETE"; reasons: readonly string[] }>
  | Readonly<{ status: "REVIEW_REQUIRED"; reasons: readonly string[] }>
  | Readonly<{ status: "CHECKS_PASSED" }>;

type VettingScope = Readonly<{ tenantId: string; opportunityId: string; version: number }>;

/** Shape and exact current draft binding precede attribution of any fact, even a hard stop.
 * This does not prove an observation's source or give permission to complete/publish. */
function bindOpportunityVettingFacts(value: unknown, scope: VettingScope, url: string | null): OpportunityVettingFacts | null {
  const facts = parseOpportunityVettingFacts(value);
  return facts && facts.tenantId === scope.tenantId && facts.opportunityId === scope.opportunityId &&
    facts.checkedVersion === scope.version && facts.checkedUrl === url ? facts : null;
}

/** CH-OPP-002: applicable hard blocks always win; unknowns never become approval.
 * Soft-flag overrides and their durable authorization/audit are deferred.
 * CHECKS_PASSED means only that this pure decision passed, not permission to publish. */
export function evaluateOpportunityVetting(
  draft: OpportunityDraftInput,
  scope: VettingScope, observations: unknown, databaseTime: Date,
): OpportunityVettingDecision {
  const url = parseOpportunityApplicationUrl(draft.applicationUrl);
  return evaluateBoundOpportunityVetting(draft, url, bindOpportunityVettingFacts(observations, scope, url), databaseTime);
}

function evaluateBoundOpportunityVetting(
  draft: OpportunityDraftInput, url: string | null, facts: OpportunityVettingFacts | null, databaseTime: Date,
): OpportunityVettingDecision {
  const blocked: string[] = [];
  if (!isOpportunityDeadlineOpen(draft.deadline, databaseTime)) blocked.push("DEADLINE_NOT_OPEN");
  if (!url) blocked.push("INVALID_APPLICATION_URL");
  if (facts?.paymentRequirement === "required") blocked.push("PAYMENT_REQUIRED");
  if (facts?.prohibitedDomain === true) blocked.push("PROHIBITED_DOMAIN");
  if (facts?.prohibitedCategory === true) blocked.push("PROHIBITED_CATEGORY");
  if (facts?.prohibitedBehaviour === true) blocked.push("PROHIBITED_BEHAVIOUR");
  if (blocked.length) return { status: "BLOCKED", reasons: blocked };

  if (!facts) {
    return { status: "INCOMPLETE", reasons: ["CURRENT_VETTING_REQUIRED"] };
  }

  const incomplete: string[] = [];
  if (facts.paymentRequirement !== "none") incomplete.push("PAYMENT_UNCONFIRMED");
  if (facts.prohibitedDomain !== false || facts.prohibitedCategory !== false ||
      facts.prohibitedBehaviour !== false) incomplete.push("PLATFORM_POLICY_UNCONFIRMED");
  if (facts.providerIdentity !== "confirmed" && facts.providerIdentity !== "weak") incomplete.push("PROVIDER_UNCHECKED");
  if (facts.contactDetails !== "confirmed" && facts.contactDetails !== "unverifiable") incomplete.push("CONTACT_UNCHECKED");
  if (typeof facts.domainMismatch !== "boolean" || typeof facts.redirect !== "boolean") incomplete.push("DESTINATION_UNCHECKED");
  if ((draft.type === "scholarship" || draft.type === "fellowship") &&
      facts.awardingBody !== "confirmed") incomplete.push("AWARDING_BODY_UNCONFIRMED");
  if (incomplete.length) return { status: "INCOMPLETE", reasons: incomplete };

  const flags: string[] = [];
  if (facts.providerIdentity === "weak") flags.push("WEAK_PROVIDER_EVIDENCE");
  if (facts.contactDetails === "unverifiable") flags.push("UNVERIFIABLE_CONTACT");
  if (facts.domainMismatch) flags.push("DOMAIN_MISMATCH");
  if (facts.redirect) flags.push("REDIRECT");
  return flags.length ? { status: "REVIEW_REQUIRED", reasons: flags } : { status: "CHECKS_PASSED" };
}


/** A separate, server-owned publish attempt and its recheck observation.
 * These identifiers and timestamps bind evidence to the current attempt;
 * they do not attest that the evidence provider actually performed a check. */
type PublishCheckAttempt = Readonly<{
  id: string;
  startedAt: Date;
  databaseTime: Date;
}>;
type PublishRecheck = Readonly<{
  attemptId: string;
  checkedAt: Date;
  facts: unknown;
}>;

function time(value: unknown): number | null {
  return value instanceof Date && Number.isFinite(value.getTime()) ? value.getTime() : null;
}

/** CH-OPP-002: both recorded and separately rechecked facts must support
 * publication. No historical hard block or soft flag is erased by a recheck.
 * The future authorized caller must obtain evidence from trusted sources
 * within this attempt and establish freshness at its final mutation boundary.
 * No maximum age, network fetching, policy list or override is invented here.
 * CHECKS_PASSED is a domain result only; never use it as mutation authority. */
export function evaluateOpportunityPublishChecks(
  draft: OpportunityDraftInput,
  scope: VettingScope,
  recorded: unknown,
  recheck: PublishRecheck | null,
  attempt: PublishCheckAttempt,
): OpportunityVettingDecision {
  const url = parseOpportunityApplicationUrl(draft.applicationUrl);
  const start = time(attempt.startedAt);
  const end = time(attempt.databaseTime);
  const checked = time(recheck?.checkedAt);
  const historical = bindOpportunityVettingFacts(recorded, scope, url);
  const fresh = isUuid(attempt.id) && recheck?.attemptId === attempt.id &&
    start !== null && end !== null && checked !== null &&
    start <= checked && checked <= end ? bindOpportunityVettingFacts(recheck.facts, scope, url) : null;
  const decisions = [
    evaluateBoundOpportunityVetting(draft, url, historical, attempt.databaseTime),
    evaluateBoundOpportunityVetting(draft, url, fresh, attempt.databaseTime),
  ];
  const reasons = (status: "BLOCKED" | "INCOMPLETE" | "REVIEW_REQUIRED") =>
    [...new Set(decisions.flatMap(decision => decision.status === status ? decision.reasons : []))];
  const blocked = reasons("BLOCKED");
  if (blocked.length) return { status: "BLOCKED", reasons: blocked };
  const incomplete = reasons("INCOMPLETE");
  if (!historical) incomplete.push("RECORDED_VETTING_REQUIRED");
  if (!fresh) incomplete.push("CURRENT_PUBLISH_RECHECK_REQUIRED");
  if (incomplete.length) return { status: "INCOMPLETE", reasons: [...new Set(incomplete)] };
  const flags = reasons("REVIEW_REQUIRED");
  return flags.length ? { status: "REVIEW_REQUIRED", reasons: flags } : { status: "CHECKS_PASSED" };
}
