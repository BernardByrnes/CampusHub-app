import "server-only";
import {sql} from "drizzle-orm";
import {db} from "@/server/db/client";
import {createRequestContextResolver} from "@/server/context/create-request-context-resolver";
import {ReadEventService} from "@/application/events/read-events";
import {DrizzleEventRepository} from "@/server/repositories/event-repository";
import {DrizzleMembershipRepository} from "@/server/repositories/membership-repository";
import {localEventChangeReliabilityFixture} from "@/server/events/local-event-change-reliability-fixture";
import type {LocalEventChangePlan,LocalChangeStudent} from "@/server/events/local-event-change-fixture";
import {nextReliabilityAttempt,type LocalReliabilityState,type LocalReliabilityOperation} from "@/domain/notifications/local-notification-reliability";
import {localChangeRecipients} from "./local-event-change-intent";
type Effect={id:string;membership_id:string;state:LocalReliabilityState;attempt_count:number};
type Outcome="known_refused"|"delivered"|"withheld"|"held"|"unknown";
type Reader=Pick<typeof db,"execute">;
const policy="event_changed.v2.local-reliability";
async function currentPostponement(plan:LocalEventChangePlan,student:LocalChangeStudent,version:number){
 const context=await createRequestContextResolver().resolve({identitySubjectId:student.studentId},{slug:plan.tenantSlug});
 if(!context.resolved||context.context.tenantId!==plan.tenantId||context.context.membershipId!==student.membershipId||
 context.context.identitySubjectId!==student.studentId||context.context.tenantStatus!=="active"||context.context.membershipStatus!=="verified")return null;
 const result=await new ReadEventService({events:new DrizzleEventRepository(),memberships:new DrizzleMembershipRepository()})
  .getEventForRead({tenantId:plan.tenantId,eventId:plan.eventId,viewer:{kind:"membership",context:context.context},
  tenantFacts:{tenantId:plan.tenantId,tenantStatus:"active",publicSurfacePermitted:false,onLeaveReadEnabled:false,alumniPublicReadEnabled:false},now:new Date()});
 return result.outcome==="FOUND"&&result.event.tenantId===plan.tenantId&&result.event.id===plan.eventId&&result.event.version===version&&
 result.event.lifecycle==="postponed"&&!result.event.past&&result.event.rsvpEnabled?result.event:null;
}
function exact(plan:LocalEventChangePlan,version:number,effect:Effect){
 return sql`tenant_id=${plan.tenantId} AND event_id=${plan.eventId} AND source_version=${version} AND policy=${policy}
  AND membership_id=${effect.membership_id} AND id=${effect.id}`;
}
async function readiness(reader:Reader,plan:LocalEventChangePlan,student:LocalChangeStudent){
 const result=(await reader.execute<{ready:boolean}>(sql`SELECT ready FROM local_event_reliability_receivers
  WHERE tenant_id=${plan.tenantId} AND event_id=${plan.eventId} AND membership_id=${student.membershipId}`)).rows;
 return result.length===1&&typeof result[0]?.ready==="boolean"?result[0].ready:null;
}
async function recordOutcome(tx:Reader,plan:LocalEventChangePlan,version:number,effect:Effect,attempt:1|2,outcome:Outcome,ready:boolean|null){
 const row=await tx.execute(sql`INSERT INTO local_event_reliability_attempts
  (tenant_id,event_id,effect_id,attempt_no,result,receiver_ready,recorded_at)
  VALUES(${plan.tenantId},${plan.eventId},${effect.id},${attempt},${outcome},${ready},clock_timestamp())`);
 if(row.rowCount!==1)throw Error("Local outcome unavailable");
 const updated=await tx.execute(sql`UPDATE local_event_reliability_effects SET state=${outcome}
  WHERE ${exact(plan,version,effect)} AND state='attempting' AND attempt_count=${attempt}`);
 if(updated.rowCount!==1)throw Error("Current attempt unavailable");
}
async function evaluate(plan:LocalEventChangePlan,version:number,effect:Effect,operation:LocalReliabilityOperation){
 const student=plan.students.find(s=>s.membershipId===effect.membership_id);
 if(!student||student.slot==="withdrawn_on"||(operation==="recover"&&student.slot!=="going_on"))return;
 const ready=await readiness(db,plan,student);
 const prior=(await db.execute<{result:string;receiver_ready:boolean|null}>(sql`SELECT result,receiver_ready FROM local_event_reliability_attempts
  WHERE tenant_id=${plan.tenantId} AND event_id=${plan.eventId} AND effect_id=${effect.id} AND attempt_no=1`)).rows;
 const definitive=prior.length===1&&prior[0]?.result==="known_refused"&&prior[0].receiver_ready===false;
 const number=nextReliabilityAttempt(effect.state,effect.attempt_count,operation,ready===true,definitive);
 if(number===null)return;
 // Durable one-time claim. A crash/unconfirmed attempt is never eligible for another recovery.
 const claim=await db.execute(sql`UPDATE local_event_reliability_effects SET state='attempting',attempt_count=${number}
  WHERE ${exact(plan,version,effect)} AND state=${effect.state} AND attempt_count=${effect.attempt_count}`);
 if(claim.rowCount!==1)return;
 try{
  const canonical=await currentPostponement(plan,student,version);
  await db.transaction(async tx=>{
   const rows=(await tx.execute<Effect>(sql`SELECT id,membership_id,state,attempt_count FROM local_event_reliability_effects
    WHERE ${exact(plan,version,effect)} FOR UPDATE`)).rows;
   if(rows.length!==1||rows[0]?.state!=="attempting"||rows[0].attempt_count!==number)throw Error("Current attempt unavailable");
   const eligible=await localChangeRecipients(tx,plan),accepting=await readiness(tx,plan,student);
   if(!eligible||!canonical||accepting===null){await recordOutcome(tx,plan,version,effect,number,"held",accepting);return;}
   if(!eligible.some(s=>s.membershipId===student.membershipId)){await recordOutcome(tx,plan,version,effect,number,"withheld",accepting);return;}
   // The owned local receiving endpoint definitively refuses before creating any receipt.
   if(!accepting){
    await recordOutcome(tx,plan,version,effect,number,number===1&&student.slot==="going_on"?"known_refused":"held",false);
    return;
   }
   // Actual receipt persistence and terminal outcome in one transaction, with current eligibility still true.
   const delivered=await tx.execute(sql`INSERT INTO local_notification_receipts(id,tenant_id,membership_id,event_id,kind,source_version,created_at)
    SELECT ${effect.id},e.tenant_id,m.id,e.id,'event_changed',e.version,clock_timestamp()
    FROM events e JOIN tenants t ON t.id=e.tenant_id
    JOIN event_rsvps r ON r.tenant_id=e.tenant_id AND r.event_id=e.id
    JOIN memberships m ON m.tenant_id=r.tenant_id AND m.id=r.membership_id
    JOIN local_event_reliability_receivers receiver ON receiver.tenant_id=e.tenant_id AND receiver.event_id=e.id AND receiver.membership_id=m.id
    LEFT JOIN local_notification_preferences p ON p.tenant_id=m.tenant_id AND p.membership_id=m.id
    WHERE e.tenant_id=${plan.tenantId} AND e.id=${plan.eventId} AND e.version=${version}
    AND e.lifecycle='postponed' AND e.rsvp_enabled AND e.visibility='MEMBERS' AND e.audience_mode='entire_tenant'
    AND coalesce(e.ends_at,e.starts_at)>clock_timestamp() AND t.status='active' AND m.lifecycle='verified'
    AND m.id=${student.membershipId} AND m.identity_subject_id=${student.studentId} AND r.state IN ('going','interested')
    AND coalesce(p.change_enabled,true) AND receiver.ready`);
   if(delivered.rowCount!==1)throw Error("Current receipt unavailable");
   await recordOutcome(tx,plan,version,effect,number,"delivered",true);
  });
 }catch{
  // An error is ambiguous, never evidence of a definitive refusal.
  try{await db.transaction(async tx=>{
   const current=(await tx.execute<Effect>(sql`SELECT id,membership_id,state,attempt_count FROM local_event_reliability_effects
    WHERE ${exact(plan,version,effect)} FOR UPDATE`)).rows;
   if(current.length===1&&current[0]?.state==="attempting"&&current[0].attempt_count===number)await recordOutcome(tx,plan,version,effect,number,"unknown",null);
  });}catch{/* Durable attempting remains unconfirmed and nonretryable. */}
 }
}
async function load(tenantSlug:string){
 const fixture=localEventChangeReliabilityFixture(process.env,"owned_operator"),plan=fixture?.plans.find(p=>p.tenantSlug===tenantSlug);
 if(!plan)return null;
 const occurrences=(await db.execute<{source_version:number}>(sql`SELECT source_version FROM local_event_reliability_occurrences
 WHERE tenant_id=${plan.tenantId} AND event_id=${plan.eventId} AND policy=${policy}`)).rows;
 if(occurrences.length!==1)return null;
 const version=occurrences[0]!.source_version;
 const list=async()=>(await db.execute<Effect>(sql`SELECT id,membership_id,state,attempt_count FROM local_event_reliability_effects
 WHERE tenant_id=${plan.tenantId} AND event_id=${plan.eventId} AND source_version=${version} AND policy=${policy} ORDER BY id`)).rows;
 const effects=await list();
 if(effects.length>plan.students.length||effects.some(e=>!plan.students.some(s=>s.membershipId===e.membership_id&&s.slot!=="withdrawn_on")))return null;
 return {plan,version,list,effects};
}
function status(effects:readonly Effect[]){
 if(effects.some(e=>e.state==="known_refused"))return effects.every(e=>e.state==="known_refused"||e.state==="delivered"||e.state==="withheld")?"awaiting_recovery" as const:"unconfirmed" as const;
 return effects.every(e=>e.state==="delivered"||e.state==="withheld")?"complete" as const:"unconfirmed" as const;
}
/** Owned operator only: one initial evaluation; no automatic retries. */
export async function initialOwnedLocalReliability(tenantSlug:string){
 const scope=await load(tenantSlug);if(!scope)return "unavailable" as const;
 for(const effect of scope.effects)if(effect.state==="pending")await evaluate(scope.plan,scope.version,effect,"initial");
 return status(await scope.list());
}
/** One exact designated known-no-effect recovery; no other state or member is retryable. */
export async function recoverOwnedLocalReliability(tenantSlug:string){
 const scope=await load(tenantSlug);if(!scope)return "unavailable" as const;
 const student=scope.plan.students.find(s=>s.slot==="going_on"),effect=scope.effects.find(e=>e.membership_id===student?.membershipId);
 if(effect?.state==="known_refused"&&effect.attempt_count===1)await evaluate(scope.plan,scope.version,effect,"recover");
 return status(await scope.list());
}
/** Completed outcome observation only; no delivery operation. */
export async function observeOwnedLocalReliability(tenantSlug:string){
 const scope=await load(tenantSlug);return scope?status(scope.effects):"unavailable" as const;
}
