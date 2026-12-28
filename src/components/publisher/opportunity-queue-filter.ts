export type OpportunityQueueRow = Readonly<{ id: string; title: string; category: string }>;
export const opportunityQueueQueryLimit = 80;
const searchText = (value: string) => value.normalize("NFC").trim().toLowerCase();

/** Presentation-only filter over the already authorized current queue. */
export function filterOpportunityQueueRows<T extends OpportunityQueueRow>(
  rows: readonly T[], query: string, category: string, categories: readonly string[],
): readonly T[] {
  const needle = searchText(query.slice(0, opportunityQueueQueryLimit));
  const categoryFilter = categories.includes(category) ? category : null;
  if (!needle && !categoryFilter) return rows;
  return rows.filter(row =>
    (!categoryFilter || row.category === categoryFilter) &&
    (!needle || searchText(row.title).includes(needle)),
  );
}

const stateLabels: Record<string,string> = {
  draft:"Draft", published:"Published", expired:"Expired", under_review:"Under review", suspended:"Withheld",
};
export const opportunityReviewStateLabel = (state: string) => stateLabels[state] ?? "Current status unavailable";
