import "server-only";

import { isPublicationAudienceDefinition, type PublicationAudienceGroup } from "@/domain/authorization/publication-audience";
import { parseResourceVisibility, type ResourceVisibility } from "@/domain/authorization/resource-visibility";
import { parsePublicationAudienceMode, type PublicationAudienceMode } from "@/domain/content/publication";

export const OPPORTUNITY_TYPES = [
  "internship", "scholarship", "fellowship", "graduate_role",
  "competition", "hackathon", "volunteering", "campus_role",
] as const;

export type OpportunityType = (typeof OPPORTUNITY_TYPES)[number];

export type OpportunityDraftInput = Readonly<{
  type: OpportunityType;
  title: string;
  description: string;
  providerName: string;
  eligibility: string;
  deadline: Date;
  applicationMethod: string;
  applicationUrl: string;
  visibility: ResourceVisibility;
  audienceMode: PublicationAudienceMode;
  audienceGroups: readonly PublicationAudienceGroup[];
}>;

const draftKeys = [
  "type", "title", "description", "providerName", "eligibility", "deadline",
  "applicationMethod", "applicationUrl", "visibility", "audienceMode", "audienceGroups",
] as const;

export function parseOpportunityType(value: unknown): OpportunityType | null {
  return typeof value === "string" && OPPORTUNITY_TYPES.includes(value as OpportunityType)
    ? value as OpportunityType : null;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function validDate(value: unknown): value is Date {
  return value instanceof Date && Number.isFinite(value.getTime());
}

/** Syntactic validation only. No claim of provider legitimacy or URL safety. */
export function parseOpportunityApplicationUrl(value: unknown): string | null {
  if (typeof value !== "string" || value !== value.trim() || /[\s\\\u0000-\u001f\u007f]/.test(value) ||
      !/^https:\/\//i.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

/** The scope is supplied by the server, not by authoring form data.
 * Target existence and tenant ownership still require persistence checks.
 * Optional media remains outside this initial engineering slice. */
export function parseOpportunityDraftInput(
  value: unknown,
  scope: Readonly<{ tenantId: string; opportunityId: string }>,
): OpportunityDraftInput | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const fields = value as Record<string, unknown>;
  if (Object.keys(fields).length !== draftKeys.length ||
      draftKeys.some(key => !Object.prototype.hasOwnProperty.call(fields, key))) return null;
  const type = parseOpportunityType(fields.type);
  const title = text(fields.title);
  const description = text(fields.description);
  const providerName = text(fields.providerName);
  const eligibility = text(fields.eligibility);
  const applicationMethod = text(fields.applicationMethod);
  const applicationUrl = parseOpportunityApplicationUrl(fields.applicationUrl);
  const visibility = parseResourceVisibility(fields.visibility);
  const audienceMode = parsePublicationAudienceMode(fields.audienceMode);
  const audience = { publicationId: scope.opportunityId, tenantId: scope.tenantId,
    mode: audienceMode, groups: fields.audienceGroups };
  if (!type || !title || !description || !providerName || !eligibility || !applicationMethod ||
      !applicationUrl || !visibility || !audienceMode || !validDate(fields.deadline) ||
      !isPublicationAudienceDefinition(audience)) return null;
  return { type, title, description, providerName, eligibility, applicationMethod,
    applicationUrl, visibility, audienceMode, deadline: new Date(fields.deadline.getTime()),
    audienceGroups: structuredClone(audience.groups) };
}

/** A deadline must be strictly in the future at the actual publish decision. */
export function isOpportunityDeadlineOpen(deadline: unknown, now: unknown): boolean {
  return validDate(deadline) && validDate(now) && deadline.getTime() > now.getTime();
}

/** Deadline projection only, not an authorization or moderation decision.
 * Never expose a draft, suspended, or under-review item by calling it expired. */
export function opportunityDeadlineTreatment(
  lifecycle: unknown, deadline: unknown, now: unknown,
): "active" | "expired" | "hidden" {
  if (!validDate(deadline) || !validDate(now)) return "hidden";
  if (lifecycle === "expired") return "expired";
  if (lifecycle !== "published") return "hidden";
  return isOpportunityDeadlineOpen(deadline, now) ? "active" : "expired";
}
