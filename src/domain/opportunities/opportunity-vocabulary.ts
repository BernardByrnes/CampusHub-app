// Shared persisted vocabulary; no authorization or server-only imports.
export const OPPORTUNITY_TYPES = [
  "internship", "scholarship", "fellowship", "graduate_role",
  "competition", "hackathon", "volunteering", "campus_role",
] as const;

export const OPPORTUNITY_LIFECYCLES = [
  "draft", "published", "expired", "under_review", "suspended",
] as const;

export type OpportunityType = (typeof OPPORTUNITY_TYPES)[number];
