import { parseCreatePublicationDraftInput } from "@/domain/content/publication-draft";
import { parseUpdatePublicationDraftInput } from "@/domain/content/publication-draft-edit";
import type { Publication } from "@/domain/content/publication";

/** Only the ordinary, tenant-wide members draft slice. No authority is derived from a form. */
export function isOrdinaryEditableDraft(draft: Publication): boolean {
  return draft.lifecycle === "draft" &&
    draft.publishAt === null &&
    draft.priority === "standard" &&
    draft.visibility === "MEMBERS" &&
    draft.audienceMode === "entire_tenant";
}

function readSingleText(form: FormData, name: string): string | null {
  const values = form.getAll(name);
  return values.length === 1 && typeof values[0] === "string" ? values[0] : null;
}

function readFields(form: FormData, editing: boolean) {
  const allowed = new Set(["type", "title", "body", ...(editing ? ["expectedVersion"] : [])]);
  for (const key of form.keys()) {
    // Next.js adds action transport metadata. Never forward it to the domain.
    if (!allowed.has(key) && !key.startsWith("$ACTION_")) return null;
  }
  const type = readSingleText(form, "type");
  const title = readSingleText(form, "title");
  const body = readSingleText(form, "body");
  if (type === null || title === null || body === null) return null;
  return { type, title, body };
}

/** The office label must come from the future trusted server context, not the browser. */
export function createOrdinaryPublicationInput(form: FormData, authorOfficeLabel: string) {
  const fields = readFields(form, false);
  if (!fields) return null;
  return parseCreatePublicationDraftInput({
    ...fields,
    priority: "standard",
    visibility: "MEMBERS",
    audienceMode: "entire_tenant",
    authorOfficeLabel,
    expiresAt: null,
  });
}

/** Current draft must be loaded by the authorized server from the selected tenant. */
export function editOrdinaryPublicationInput(form: FormData, current: Publication) {
  if (!isOrdinaryEditableDraft(current)) return null;
  const fields = readFields(form, true);
  const rawVersion = readSingleText(form, "expectedVersion");
  if (!fields || rawVersion === null || !/^[1-9]\d*$/.test(rawVersion)) return null;
  const expectedVersion = Number(rawVersion);
  if (!Number.isSafeInteger(expectedVersion)) return null;
  // Preserve the submitted version: the atomic service must reject stale writes.
  return parseUpdatePublicationDraftInput({
    ...fields,
    expectedVersion,
    priority: current.priority,
    visibility: current.visibility,
    authorOfficeLabel: current.authorOfficeLabel,
    expiresAt: current.expiresAt,
  });
}

export type ReusedDraftContent = Pick<Publication, "type" | "title" | "body">;

/** A reuse link names exactly one saved version; no browser supplied authority. */
export function parseReuseDraftVersion(value: string | string[] | undefined): number | null {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return null;
  const version = Number(value);
  return Number.isSafeInteger(version) ? version : null;
}

/** Only content moves to a new unsaved form; never metadata or source identity. */
export function reusableOrdinaryPublicationContent(
  draft: Publication, scope: Readonly<{ tenantId: string; officeLabel: string; version: number }>,
): ReusedDraftContent | null {
  if (!isOrdinaryEditableDraft(draft) || draft.tenantId !== scope.tenantId ||
      draft.authorOfficeLabel !== scope.officeLabel || draft.version !== scope.version) return null;
  return { type: draft.type, title: draft.title, body: draft.body };
}
