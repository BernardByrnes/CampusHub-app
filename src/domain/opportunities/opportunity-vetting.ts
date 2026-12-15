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

export type OpportunityVettingDecision =
  | Readonly<{ status: "BLOCKED"; reasons: readonly string[] }>
  | Readonly<{ status: "INCOMPLETE"; reasons: readonly string[] }>
  | Readonly<{ status: "REVIEW_REQUIRED"; reasons: readonly string[] }>
  | Readonly<{ status: "CHECKS_PASSED" }>;

/** CH-OPP-002: hard blocks always win; unknowns never become approval.
 * Soft-flag overrides and their durable authorization/audit are deferred.
 * CHECKS_PASSED means only that this pure decision passed, not permission to publish. */
export function evaluateOpportunityVetting(
  draft: OpportunityDraftInput,
  scope: Readonly<{ tenantId: string; opportunityId: string; version: number }>,
  facts: OpportunityVettingFacts | null,
  databaseTime: Date,
): OpportunityVettingDecision {
  const blocked: string[] = [];
  if (!isOpportunityDeadlineOpen(draft.deadline, databaseTime)) blocked.push("DEADLINE_NOT_OPEN");
  const url = parseOpportunityApplicationUrl(draft.applicationUrl);
  if (!url) blocked.push("INVALID_APPLICATION_URL");
  if (facts?.paymentRequirement === "required") blocked.push("PAYMENT_REQUIRED");
  if (facts?.prohibitedDomain === true) blocked.push("PROHIBITED_DOMAIN");
  if (facts?.prohibitedCategory === true) blocked.push("PROHIBITED_CATEGORY");
  if (facts?.prohibitedBehaviour === true) blocked.push("PROHIBITED_BEHAVIOUR");
  if (blocked.length) return { status: "BLOCKED", reasons: blocked };

  if (!facts || !isUuid(scope.tenantId) || !isUuid(scope.opportunityId) ||
      !Number.isSafeInteger(scope.version) || scope.version < 1 ||
      facts.tenantId !== scope.tenantId || facts.opportunityId !== scope.opportunityId ||
      facts.checkedVersion !== scope.version || facts.checkedUrl !== url) {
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
