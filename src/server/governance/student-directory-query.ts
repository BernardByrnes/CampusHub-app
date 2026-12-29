import "server-only";

import { sql } from "drizzle-orm";
import { STUDENT_DIRECTORY_PAGE_SIZE, type DirectoryRequest } from "@/domain/governance/student-directory";

/** Read model for a previously authorized local governance scope. No contact, evidence, or account ids are projected. */
export function studentDirectoryPageQuery(
  tenantId: string,
  adminMemberships: readonly [string, string],
  input: DirectoryRequest,
) {
  const sortName = sql`lower(btrim(u.name)) collate "C"`;
  const visible = sql`
    m.tenant_id = ${tenantId}::uuid
    and m.id not in (${adminMemberships[0]}::uuid, ${adminMemberships[1]}::uuid)
    and m.lifecycle in ('verified', 'pending_review')
    and char_length(btrim(u.name)) between 1 and 160
    ${input.campus ? sql`and m.campus_id = ${input.campus}::uuid` : sql``}
    ${input.status ? sql`and m.lifecycle = ${input.status}::membership_lifecycle` : sql``}
    ${input.name ? sql`and ${sortName} like lower(${input.name.replace(/[\\%_]/g, "\\$&") + "%"})` : sql``}
  `;
  const previous = input.cursor?.direction === "previous";
  const cursor = input.cursor ? sql`
    and (${sortName}, m.id) ${previous ? sql`<` : sql`>`} (
      select ${sortName}, m.id
      from memberships m
      join auth_users u on u.id = m.identity_subject_id
      where ${visible} and m.id = ${input.cursor.anchor}::uuid
    )
  ` : sql``;

  return sql`
    select m.id, btrim(u.name) name, c.label campus, p.label programme, m.lifecycle status
    from memberships m
    join auth_users u on u.id = m.identity_subject_id
    left join campuses c on c.tenant_id = m.tenant_id and c.id = m.campus_id
    left join programmes p on p.tenant_id = m.tenant_id and p.id = m.programme_id
      and p.academic_division_id = m.academic_division_id
    where ${visible} ${cursor}
    order by ${sortName} ${previous ? sql`desc` : sql`asc`}, m.id ${previous ? sql`desc` : sql`asc`}
    limit ${STUDENT_DIRECTORY_PAGE_SIZE + 1}
  `;
}
