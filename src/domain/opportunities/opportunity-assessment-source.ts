import "server-only";

import { isUuid } from "@/domain/identifiers/uuid";
import { parseOpportunityApplicationUrl } from "./opportunities";
import { parseOpportunityVettingFacts, type OpportunityVettingFacts } from "./opportunity-vetting";

/** Server-minted work identity. This is a binding, never evidence or authority by itself. */
export type OpportunityAssessmentAttempt = Readonly<{
  id: string; purpose: "assessment" | "publish_recheck"; tenantId: string; opportunityId: string;
  version: number; url: string; startedAt: Date;
}>;
export type OpportunityAssessmentReceipt = Readonly<{
  attemptId: string; purpose: OpportunityAssessmentAttempt["purpose"]; policyRevision: string;
  checkedAt: Date; facts: OpportunityVettingFacts;
}>;

/** Trusted server dependency ONLY: must attest centrally-owned policy and actual destination
 * observations, not values supplied by a browser/Tenant. No live implementation is selected.
 * A future network-backed source must acquire evidence outside the lock-holding transaction;
 * this synchronous seam only reads already-verified evidence. */
export type OpportunityAssessmentSource = Readonly<{
  read(attempt: OpportunityAssessmentAttempt): unknown;
}>;

function exactKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.prototype.hasOwnProperty.call(value, key));
}
function stamp(value: unknown): number | null {
  return value instanceof Date && Number.isFinite(value.getTime()) ? value.getTime() : null;
}
function validAttempt(attempt: OpportunityAssessmentAttempt, databaseTime: Date): boolean {
  const start = stamp(attempt?.startedAt), end = stamp(databaseTime);
  return isUuid(attempt?.id) && isUuid(attempt.tenantId) && isUuid(attempt.opportunityId) &&
    (attempt.purpose === "assessment" || attempt.purpose === "publish_recheck") &&
    Number.isInteger(attempt.version) && attempt.version >= 1 && attempt.version <= 2147483647 &&
    typeof attempt.url === "string" && parseOpportunityApplicationUrl(attempt.url) === attempt.url &&
    start !== null && end !== null && start <= end;
}

/** Shape, purpose, exact scope and database-clock window only. A receipt is not self-authenticating:
 * the composition layer must select an authorized source; this never chooses one or fetches URLs. */
export function matchOpportunityAssessmentReceipt(
  receipt: unknown, attempt: OpportunityAssessmentAttempt, databaseTime: Date,
): OpportunityAssessmentReceipt | null {
  if (!validAttempt(attempt, databaseTime) ||
      !exactKeys(receipt, ["attemptId", "purpose", "policyRevision", "checkedAt", "facts"]) ||
      receipt.attemptId !== attempt.id || receipt.purpose !== attempt.purpose ||
      typeof receipt.policyRevision !== "string" || !/^[A-Za-z0-9._-]{1,128}$/.test(receipt.policyRevision)) return null;
  const checked = stamp(receipt.checkedAt);
  if (checked === null || checked < attempt.startedAt.getTime() || checked > databaseTime.getTime()) return null;
  const facts = parseOpportunityVettingFacts(receipt.facts);
  if (!facts || facts.tenantId !== attempt.tenantId || facts.opportunityId !== attempt.opportunityId ||
      facts.checkedVersion !== attempt.version || facts.checkedUrl !== attempt.url) return null;
  return { attemptId: attempt.id, purpose: attempt.purpose, policyRevision: receipt.policyRevision,
    checkedAt: new Date(checked), facts };
}

/** No default positive answers, no implicit provider. Unavailable/bad evidence fails closed. */
export function readOpportunityAssessmentReceipt(
  source: OpportunityAssessmentSource | null, attempt: OpportunityAssessmentAttempt, databaseTime: Date,
): OpportunityAssessmentReceipt | null {
  if (!source || !validAttempt(attempt, databaseTime)) return null;
  try {
    const snapshot = {...attempt, startedAt: new Date(attempt.startedAt.getTime())};
    return matchOpportunityAssessmentReceipt(source.read(snapshot), attempt, databaseTime);
  } catch { return null; }
}
