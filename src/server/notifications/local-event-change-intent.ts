import "server-only";
import {randomUUID} from "node:crypto";
import {sql} from "drizzle-orm";
import type {CampusHubDatabase} from "@/server/db/client";
import {changeStudentState,type LocalEventChangePlan,type LocalChangeStudent} from "@/server/events/local-event-change-fixture";
type Reader=Pick<CampusHubDatabase,"execute">;
type RsvpRow={membership_id:string;state:string;identity_subject_id:string;lifecycle:string;tenant_status:string;change_enabled:boolean};
export type ChangeRecipient=LocalChangeStudent;
export async function localChangeRecipients(transaction:Reader,plan:LocalEventChangePlan):Promise<readonly ChangeRecipient[]|null>{
 const rows=(await transaction.execute<RsvpRow>(sql`
  SELECT r.membership_id,r.state,m.identity_subject_id,m.lifecycle,t.status AS tenant_status,coalesce(p.change_enabled,true) AS change_enabled
  FROM event_rsvps r JOIN memberships m ON m.tenant_id=r.tenant_id AND m.id=r.membership_id
  JOIN tenants t ON t.id=r.tenant_id
  LEFT JOIN local_notification_preferences p ON p.tenant_id=r.tenant_id AND p.membership_id=r.membership_id
  WHERE r.tenant_id=${plan.tenantId} AND r.event_id=${plan.eventId}
 `)).rows;
 if(rows.length!==plan.students.length)return null;
 const current:ChangeRecipient[]=[];
 for(const row of rows){
  const student=plan.students.find(s=>s.membershipId===row.membership_id&&s.studentId===row.identity_subject_id);
  if(!student||row.lifecycle!=="verified"||row.tenant_status!=="active"||row.state!==changeStudentState(student)||typeof row.change_enabled!=="boolean")return null;
  if(row.state!=="withdrawn"&&row.change_enabled)current.push(student);
 }
 return new Set(current.map(s=>s.membershipId)).size===current.length?current:null;
}
export async function storeLocalChangeIntent(transaction:Reader,plan:LocalEventChangePlan,version:number,occurredAt:Date,recipients:readonly ChangeRecipient[]){
 const occurrence=await transaction.execute(sql`INSERT INTO local_event_change_occurrences
 (tenant_id,event_id,source_version,policy,occurred_at) VALUES(${plan.tenantId},${plan.eventId},${version},'event_changed.v1',${occurredAt.toISOString()})`);
 if(occurrence.rowCount!==1)throw Error("Postponement handoff unavailable.");
 for(const recipient of recipients){
  const effect=await transaction.execute(sql`INSERT INTO local_event_change_effects
   (id,tenant_id,event_id,source_version,policy,membership_id,state)
   VALUES(${randomUUID()},${plan.tenantId},${plan.eventId},${version},'event_changed.v1',${recipient.membershipId},'pending')`);
  if(effect.rowCount!==1)throw Error("Postponement notification obligation unavailable.");
 }
}
