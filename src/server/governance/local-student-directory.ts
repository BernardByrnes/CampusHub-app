import "server-only";

import { sql } from "drizzle-orm";
import {
  emptyDirectoryFilters,
  STUDENT_DIRECTORY_PAGE_SIZE,
  type DirectoryPage,
  type DirectoryRequest,
  type DirectoryRow,
} from "@/domain/governance/student-directory";
import { withLocalGovernanceRead } from "./local-governance";
import { studentDirectoryPageQuery } from "./student-directory-query";

type Choice = Readonly<{ id: string; label: string }>;
type Result = Readonly<{ tenant: string; label: string; campuses: readonly Choice[]; page: DirectoryPage }>;

export async function readLocalStudentDirectory(
  headers: Headers,
  slug: string | undefined,
  input: DirectoryRequest | null = emptyDirectoryFilters,
  fromAction = false,
): Promise<Result | null> {
  return withLocalGovernanceRead(headers, slug, fromAction, async (tx, plan, governance) => {
    // Bounded work even for rarely matched filters; never retry an expensive query.
    await tx.execute(sql`set local statement_timeout = '1200ms'`);
    const campuses = (await tx.execute<Choice>(sql`
      select id, label from campuses
      where tenant_id = ${plan.tenantId}::uuid and status = 'active'
      order by label, id limit 101
    `)).rows;
    if (campuses.length > 100) return null;
    const scope = { tenant: governance.tenant, label: governance.label, campuses };
    const empty = { filters: emptyDirectoryFilters, rows: [], previous: null, next: null } as const;
    if (!input || (input.campus && !campuses.some(campus => campus.id === input.campus))) {
      return { ...scope, page: { ...empty, message: "invalid" } };
    }
    const { cursor, ...filters } = input;
    const rowset = (await tx.execute<DirectoryRow & { id: string }>(studentDirectoryPageQuery(
      plan.tenantId, [plan.adminMembershipId, plan.alternateMembershipId], input,
    ))).rows;
    if (cursor && rowset.length === 0) {
      return { ...scope, page: { ...empty, filters, message: "page_changed" } };
    }
    const hasMore = rowset.length > STUDENT_DIRECTORY_PAGE_SIZE;
    const earlier = cursor?.direction === "previous";
    const visible = rowset.slice(0, STUDENT_DIRECTORY_PAGE_SIZE);
    if (earlier) visible.reverse();
    return { ...scope, page: {
      filters,
      rows: visible.map(({ name, campus, programme, status }) => ({ name, campus, programme, status })),
      previous: (earlier ? hasMore : !!cursor) ? visible[0]?.id ?? null : null,
      next: (earlier || hasMore) ? visible.at(-1)?.id ?? null : null,
    } };
  });
}
