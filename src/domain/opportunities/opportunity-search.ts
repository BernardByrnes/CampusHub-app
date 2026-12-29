import { OPPORTUNITY_TYPES, type OpportunityType } from "./opportunity-vocabulary";

export const OPPORTUNITY_BOARD_KEYWORD_LIMIT = 80;
const TERM_LIMIT = 8;

export type OpportunityBoardFilter = Readonly<{ type: OpportunityType | null; terms: readonly string[] }>;

export function opportunityBoardType(value: unknown): OpportunityType | null {
  return OPPORTUNITY_TYPES.find(type => type === value) ?? null;
}

export function parseOpportunityBoardFilter(type: unknown, keyword: unknown): OpportunityBoardFilter | null {
  if (type !== null && opportunityBoardType(type) === null) return null;
  if (typeof keyword !== "string" || keyword.length > OPPORTUNITY_BOARD_KEYWORD_LIMIT ||
      Array.from(keyword).some(char => {
        const code = char.charCodeAt(0);
        return code < 32 || code === 127 || (char.length === 1 && code >= 0xd800 && code <= 0xdfff);
      })) return null;
  const text = keyword.trim().normalize("NFC").toLowerCase();
  if (text.length > OPPORTUNITY_BOARD_KEYWORD_LIMIT) return null;
  const terms = text === "" ? [] : text.split(/\s+/u);
  if (terms.length > TERM_LIMIT) return null;
  return { type: opportunityBoardType(type), terms };
}

export function isOpportunityBoardFilter(value: OpportunityBoardFilter): boolean {
  if (!value || !Array.isArray(value.terms) || value.terms.length > TERM_LIMIT ||
      value.terms.some(term => typeof term !== "string" || term.length > OPPORTUNITY_BOARD_KEYWORD_LIMIT)) return false;
  const normalized = parseOpportunityBoardFilter(value.type, value.terms.join(" "));
  return normalized !== null && normalized.terms.length === value.terms.length &&
    normalized.terms.every((term, index) => term === value.terms[index]);
}

export function matchesOpportunityBoardFilter(
  row: Readonly<{ type: OpportunityType; title: string; providerName: string }>,
  filter: OpportunityBoardFilter,
): boolean {
  if (filter.type !== null && row.type !== filter.type) return false;
  if (filter.terms.length === 0) return true;
  const title = row.title.normalize("NFC").toLowerCase();
  const provider = row.providerName.normalize("NFC").toLowerCase();
  return filter.terms.every(term => title.includes(term) || provider.includes(term));
}
