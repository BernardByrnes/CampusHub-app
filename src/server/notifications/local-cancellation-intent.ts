import "server-only";
import {randomUUID} from "node:crypto";
import {sql} from "drizzle-orm";
import type {CampusHubDatabase} from "@/server/db/client";
import type {LocalEventCancellationPlan,LocalCancellationStudent} from "@/server/events/local-event-cancel-fixture";
import {localCancellationMailbox} from "./local-cancellation-mailbox";
type Reader=Pick<CampusHubDatabase,"execute">;
export type LocalCancellationRecipient=LocalCancellationStudent;
type RsvpRow={membership_id:string;state:string;identity_subject_id:string;lifecycle:string;tenant_status:string};
/** Authoritative current RSVP snapshot under the canonical Event transaction. */
export async function localCancellationRecipients(transaction:Reader,plan:LocalEventCancellationPlan):Promise<readonly LocalCancellationRecipient[]|null>{
 const rows=(await transaction.execute<RsvpRow>(sql`
  SELECT r.membership_id,r.state,m.identity_subject_id,m.lifecycle,t.status AS tenant_status
  FROM event_rsvps r JOIN memberships m ON m.tenant_id=r.tenant_id AND m.id=r.membership_id
  JOIN tenants t ON t.id=r.tenant_id WHERE r.tenant_id=${plan.tenantId} AND r.event_id=${plan.eventId}
 `)).rows;
 if(rows.length!==plan.students.length)return null;
 const recipients:LocalCancellationRecipient[]=[];
 for(const row of rows){
   const student=plan.students.find(s=>s.membershipId===row.membership_id&&s.studentId===row.identity_subject_id);
   if(!student||row.lifecycle!=="verified"||row.tenant_status!=="active"||row.state!==student.slot)return null;
   if(row.state==="withdrawn")continue;
   if((row.state!=="going"&&row.state!=="interested")||!(await localCancellationMailbox(plan,student)))return null;
   recipients.push(student);
 }
 return recipients.length===2&&new Set(recipients.map(r=>r.membershipId)).size===2?recipients:null;
}
/** Called only after the canonical cancellation/history writes, inside the same source transaction. */
export async function storeLocalCancellationIntent(transaction:Reader,plan:LocalEventCancellationPlan,version:number,occurredAt:Date,recipients:readonly LocalCancellationRecipient[]){
 const occurrence=await transaction.execute(sql`INSERT INTO local_event_cancellation_occurrences
 (tenant_id,event_id,source_version,policy,occurred_at)
 VALUES (${plan.tenantId},${plan.eventId},${version},'event_cancelled.v1',${occurredAt.toISOString()})`);
 if(occurrence.rowCount!==1)throw Error("Cancellation handoff was not stored.");
 for(const recipient of recipients)for(const channel of ["in_app","mailbox"] as const){
   const effect=await transaction.execute(sql`INSERT INTO local_event_cancellation_effects
   (id,tenant_id,event_id,source_version,policy,membership_id,channel,state)
   VALUES (${randomUUID()},${plan.tenantId},${plan.eventId},${version},'event_cancelled.v1',${recipient.membershipId},${channel},'pending')`);
   if(effect.rowCount!==1)throw Error("Required cancellation delivery obligation was not stored.");
 }
}
