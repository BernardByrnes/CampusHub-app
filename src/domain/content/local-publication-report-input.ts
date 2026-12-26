const reasons = ["incorrect_information", "inappropriate_content", "other"] as const;
type Reason = typeof reasons[number];
export function parseLocalReportInput(form: FormData): { reason: Reason; note: string | null } | null {
  for (const key of form.keys()) {
    if (key !== "reason" && key !== "note" && !key.startsWith("$ACTION_")) return null;
  }
  if (form.getAll("reason").length!==1 || form.getAll("note").length!==1) return null;
  const reason = form.get("reason"), note = form.get("note");
  if (typeof reason !== "string" || !reasons.some(value => value === reason) || typeof note !== "string") return null;
  if (note.length > 300 || note.includes("\u0000")) return null;
  return { reason: reason as Reason, note: note.trim() || null };
}
