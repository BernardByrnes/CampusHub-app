import "server-only";

import { sql } from "drizzle-orm";
import type { CampusHubDatabase } from "@/server/db/client";

/** The caller holds the current Event mutation lock. Reuse the existing
 * in-app receipt contract; no email, provider, requester or client address. */
export async function appendLocalProposalEventNotices(
  tx: Pick<CampusHubDatabase, "execute">,
  event: Readonly<{ tenantId:string;id:string;version:number;updatedAt:Date }>,
  kind: "event_changed" | "event_cancelled",
) {
  const q = await tx.execute(sql`
    insert into local_notification_receipts(id,tenant_id,membership_id,event_id,kind,source_version,created_at)
    select gen_random_uuid(),r.tenant_id,r.membership_id,r.event_id,${kind},${event.version},
      ${event.updatedAt.toISOString()}::timestamptz
    from event_rsvps r
    join memberships m on m.tenant_id=r.tenant_id and m.id=r.membership_id
    left join local_notification_preferences pref on pref.tenant_id=r.tenant_id and pref.membership_id=r.membership_id
    where r.tenant_id=${event.tenantId}::uuid and r.event_id=${event.id}::uuid
      and r.state in ('going','interested') and m.lifecycle='verified'
      and (${kind}='event_cancelled' or coalesce(pref.change_enabled,true))
  `);
  if (typeof q.rowCount !== "number" || q.rowCount < 0) throw new Error("Local Event receipt write unavailable");
}
