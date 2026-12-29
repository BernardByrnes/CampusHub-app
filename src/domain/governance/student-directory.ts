import { isUuid } from "@/domain/identifiers/uuid";

export const STUDENT_DIRECTORY_PAGE_SIZE = 20;
export const STUDENT_DIRECTORY_SEARCH_MAX = 80;
export type DirectoryStatus = "verified" | "pending_review";
export type DirectoryFilters = Readonly<{ name: string; campus: string; status: "" | DirectoryStatus }>;
export type DirectoryCursor = Readonly<{ direction: "next" | "previous"; anchor: string }>;
export type DirectoryRequest = Readonly<DirectoryFilters & { cursor?: DirectoryCursor }>;
export type DirectoryRow = Readonly<{ name: string; campus: string | null; programme: string | null; status: DirectoryStatus }>;
export type DirectoryPage = Readonly<{
  filters: DirectoryFilters;
  rows: readonly DirectoryRow[];
  previous: string | null;
  next: string | null;
  message?: "invalid" | "page_changed";
}>;

export const emptyDirectoryFilters: DirectoryFilters = { name: "", campus: "", status: "" };

export function parseStudentDirectoryForm(form: FormData): DirectoryRequest | null {
  // React adds server-action metadata. Nothing else is accepted from the form.
  const keys = ["name", "campus", "status", "direction", "anchor"];
  if ([...form.keys()].some(key => !key.startsWith("$ACTION_") && !keys.includes(key))) return null;
  if (keys.some(key => form.getAll(key).length > 1)) return null;
  const name = form.get("name"), campus = form.get("campus"), status = form.get("status");
  const direction = form.get("direction"), anchor = form.get("anchor");
  if (typeof name !== "string" || name.length > STUDENT_DIRECTORY_SEARCH_MAX ||
      [...name].some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) || !(campus === "" || isUuid(campus)) ||
      !(status === "" || status === "verified" || status === "pending_review")) return null;
  const filters = { name: name.trim(), campus, status } as const;
  if (direction === null && anchor === null) return filters;
  if (!(direction === "next" || direction === "previous") || !isUuid(anchor)) return null;
  return { ...filters, cursor: { direction, anchor } };
}
