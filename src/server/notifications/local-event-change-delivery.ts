import "server-only";
import {sql} from "drizzle-orm";
import {db} from "@/server/db/client";
import {createRequestContextResolver} from "@/server/context/create-request-context-resolver";
import {ReadEventService} from "@/application/events/read-events";
import {DrizzleEventRepository} from "@/server/repositories/event-repository";
import {DrizzleMembershipRepository} from "@/server/repositories/membership-repository";
import {localEventChangeFixture,type LocalEventChangePlan,type LocalChangeStudent} from "@/server/events/local-event-change-fixture";
import {localChangeRecipients} from "./local-event-change-intent";
type Effect={id:string;membership_id:string;state:"pending"|"claimed"|"delivered"|"withheld"|"held"|"unknown";generation:number};
type Outcome="delivered"|"withheld"|"held"|"unknown";
const policy="event_changed.v1";
async function currentPostponement(plan:LocalEventChangePlan,student:LocalChangeStudent,version:number){
 const context=await createRequestContextResolver().resolve({identitySubjectId:student.studentId},{slug:plan.tenantSlug});
 if(!context.resolved||context.context.tenantId!==plan.tenantId||context.context.membershipId!==student.membershipId||
 context.context.identitySubjectId!==student.studentId||context.context.tenantStatus!=="active"||context.context.membershipStatus!=="verified")return null;
 const result=await new ReadEventService({events:new DrizzleEventRepository(),memberships:new DrizzleMembershipRepository()})
  .getEventForRead({tenantId:plan.tenantId,eventId:plan.eventId,viewer:{kind:"membership",context:context.context},
  tenantFacts:{tenantId:plan.tenantId,tenantStatus:"active",publicSurfacePermitted:false,onLeaveReadEnabled:false,alumniPublicReadEnabled:false},now:new Date()});
 return result.outcome==="FOUND"&&result.event.tenantId===plan.tenantId&&result.event.id===plan.eventId&&
  result.event.version===version&&result.event.lifecycle==="postponed"&&!result.event.past&&result.event.rsvpEnabled?result.event:null;
}
function exact(plan:LocalEventChangePlan,version:number,effect:Effect){
 return sql`tenant_id=${plan.tenantId} AND event_id=${plan.eventId} AND source_version=${version} AND policy=${policy}
  AND membership_id=${effect.membership_id} AND id=${effect.id}`;
}
async function finish(plan:LocalEventChangePlan,version:number,effect:Effect,generation:number,state:Outcome){
 const result=await db.execute(sql`UPDATE local_event_change_effects SET state=${state},completed_at=clock_timestamp()
  WHERE ${exact(plan,version,effect)} AND state='claimed' AND generation=${generation}
  AND (${state}='unknown' OR lease_until>clock_timestamp())`);
 return result.rowCount===1;
}
/** One exact, separately invoked local post-commit evaluator. No general worker, external receiver or retry. */
export async function deliverOwnedLocalChange(tenantSlug:string){
 const fixture=localEventChangeFixture(process.env,"owned_operator");
 const plan=fixture?.plans.find(p=>p.tenantSlug===tenantSlug);
 if(!fixture||!plan)return "unavailable" as const;
 const occurrences=(await db.execute<{source_version:number}>(sql`SELECT source_version FROM local_event_change_occurrences
  WHERE tenant_id=${plan.tenantId} AND event_id=${plan.eventId} AND policy=${policy}`)).rows;
 if(occurrences.length!==1)return "unavailable" as const;
 const version=occurrences[0]!.source_version;
 const list=async()=>(await db.execute<Effect>(sql`SELECT id,membership_id,state,generation FROM local_event_change_effects
  WHERE tenant_id=${plan.tenantId} AND event_id=${plan.eventId} AND source_version=${version} AND policy=${policy} ORDER BY id`)).rows;
 const effects=await list();
 if(effects.length>plan.students.length||effects.some(e=>!plan.students.some(s=>s.membershipId===e.membership_id&&s.slot!=="withdrawn_on")))return "unavailable" as const;
 for(const effect of effects){
  if(effect.state!=="pending")continue;
  const claim=await db.execute<{generation:number}>(sql`UPDATE local_event_change_effects SET state='claimed',generation=generation+1,lease_until=clock_timestamp()+interval '2 minutes'
   WHERE ${exact(plan,version,effect)} AND state='pending' RETURNING generation`);
  const generation=claim.rows[0]?.generation;if(claim.rows.length!==1||generation===undefined)continue;
  const student=plan.students.find(s=>s.membershipId===effect.membership_id)!;
  let eligible:Awaited<ReturnType<typeof localChangeRecipients>>=null,source:Awaited<ReturnType<typeof currentPostponement>>=null;
  try{eligible=await localChangeRecipients(db,plan);if(eligible?.some(s=>s.membershipId===student.membershipId))source=await currentPostponement(plan,student,version);}catch{/* unknown held */}
  if(!eligible||!source){await finish(plan,version,effect,generation,eligible&&!eligible.some(s=>s.membershipId===student.membershipId)?"withheld":"held");continue;}
  try{
   await db.transaction(async tx=>{
    // The current preference, RSVP, exact source version and active own member must still hold when the receipt is written.
    const written=await tx.execute(sql`INSERT INTO local_notification_receipts(id,tenant_id,membership_id,event_id,kind,source_version,created_at)
     SELECT ${effect.id},e.tenant_id,m.id,e.id,'event_changed',e.version,clock_timestamp()
     FROM events e JOIN tenants t ON t.id=e.tenant_id
     JOIN event_rsvps r ON r.tenant_id=e.tenant_id AND r.event_id=e.id
     JOIN memberships m ON m.tenant_id=r.tenant_id AND m.id=r.membership_id
     LEFT JOIN local_notification_preferences p ON p.tenant_id=m.tenant_id AND p.membership_id=m.id
     WHERE e.tenant_id=${plan.tenantId} AND e.id=${plan.eventId} AND e.version=${version}
     AND e.lifecycle='postponed' AND e.rsvp_enabled AND e.visibility='MEMBERS' AND e.audience_mode='entire_tenant'
     AND coalesce(e.ends_at,e.starts_at)>clock_timestamp() AND t.status='active' AND m.lifecycle='verified'
     AND m.id=${student.membershipId} AND m.identity_subject_id=${student.studentId} AND r.state IN ('going','interested')
     AND coalesce(p.change_enabled,true)`);
    if(written.rowCount!==1)throw Error("Current local receipt eligibility unavailable");
    const settled=await tx.execute(sql`UPDATE local_event_change_effects SET state='delivered',completed_at=clock_timestamp()
     WHERE ${exact(plan,version,effect)} AND state='claimed' AND generation=${generation} AND lease_until>clock_timestamp()`);
    if(settled.rowCount!==1)throw Error("Current effect claim unavailable");
   });
  }catch{await finish(plan,version,effect,generation,"unknown");}
 }
 const results=await list();
 return results.length===effects.length&&results.every(e=>e.state==="delivered"||e.state==="withheld")?"complete" as const:"unconfirmed" as const;
}
