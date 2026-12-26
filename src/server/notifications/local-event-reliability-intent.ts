import "server-only";
import {randomUUID} from "node:crypto";
import {sql} from "drizzle-orm";
import type {CampusHubDatabase} from "@/server/db/client";
import type {LocalEventChangePlan,LocalChangeStudent} from "@/server/events/local-event-change-fixture";
type Reader=Pick<CampusHubDatabase,"execute">;
const policy="event_changed.v2.local-reliability";
export async function storeLocalReliabilityIntent(transaction:Reader,plan:LocalEventChangePlan,version:number,occurredAt:Date,recipients:readonly LocalChangeStudent[]){
 const occurrence=await transaction.execute(sql`INSERT INTO local_event_reliability_occurrences
 (tenant_id,event_id,source_version,policy,occurred_at) VALUES(${plan.tenantId},${plan.eventId},${version},${policy},${occurredAt.toISOString()})`);
 if(occurrence.rowCount!==1)throw Error("Postponement reliability handoff unavailable");
 for(const recipient of recipients){
  const result=await transaction.execute(sql`INSERT INTO local_event_reliability_effects
    (id,tenant_id,event_id,source_version,policy,membership_id,state)
    VALUES(${randomUUID()},${plan.tenantId},${plan.eventId},${version},${policy},${recipient.membershipId},'pending')`);
  if(result.rowCount!==1)throw Error("Local reliability obligation unavailable");
 }
}
