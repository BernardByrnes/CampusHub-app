import "server-only";
import {writeFile,readFile,link,unlink} from "node:fs/promises";
import path from "node:path";
import {sql} from "drizzle-orm";
import {db} from "@/server/db/client";
import {createRequestContextResolver} from "@/server/context/create-request-context-resolver";
import {ReadEventService} from "@/application/events/read-events";
import {DrizzleEventRepository} from "@/server/repositories/event-repository";
import {DrizzleMembershipRepository} from "@/server/repositories/membership-repository";
import {localEventCancelFixture,type LocalEventCancellationPlan,type LocalCancellationStudent} from "@/server/events/local-event-cancel-fixture";
import {localCancellationMailbox} from "./local-cancellation-mailbox";
import {localCancellationRecipients} from "./local-cancellation-intent";

type Effect={id:string;membership_id:string;channel:"in_app"|"mailbox";state:"pending"|"claimed"|"delivered"|"held"|"unknown";generation:number};
type Occurrence={source_version:number;occurred_at:Date};
type Outcome="delivered"|"held"|"unknown";
const policy="event_cancelled.v1";
async function currentCancellation(plan:LocalEventCancellationPlan,student:LocalCancellationStudent,version:number){
 const context=await createRequestContextResolver().resolve({identitySubjectId:student.studentId},{slug:plan.tenantSlug});
 if(!context.resolved||context.context.tenantId!==plan.tenantId||context.context.membershipId!==student.membershipId||
    context.context.identitySubjectId!==student.studentId||context.context.tenantStatus!=="active"||context.context.membershipStatus!=="verified")return null;
 const result=await new ReadEventService({events:new DrizzleEventRepository(),memberships:new DrizzleMembershipRepository()})
  .getEventForRead({tenantId:plan.tenantId,eventId:plan.eventId,viewer:{kind:"membership",context:context.context},
   tenantFacts:{tenantId:plan.tenantId,tenantStatus:"active",publicSurfacePermitted:false,onLeaveReadEnabled:false,alumniPublicReadEnabled:false},now:new Date()});
 return result.outcome==="FOUND"&&result.event.tenantId===plan.tenantId&&result.event.id===plan.eventId&&
  result.event.version===version&&result.event.lifecycle==="cancelled"&&!result.event.past&&result.event.rsvpEnabled?result.event:null;
}
function exactEffect(plan:LocalEventCancellationPlan,version:number,effect:Effect){
 return sql`tenant_id=${plan.tenantId} AND event_id=${plan.eventId} AND source_version=${version} AND policy=${policy}
  AND membership_id=${effect.membership_id} AND id=${effect.id} AND channel=${effect.channel}`;
}
async function finish(plan:LocalEventCancellationPlan,version:number,effect:Effect,generation:number,state:Outcome){
 const changed=await db.execute(sql`UPDATE local_event_cancellation_effects SET state=${state},completed_at=clock_timestamp()
  WHERE ${exactEffect(plan,version,effect)} AND state='claimed' AND generation=${generation}
  AND (${state}='unknown' OR lease_until>clock_timestamp())`);
 return changed.rowCount===1;
}
/** Separately invoked by the exact owned local operator after source commit.
 * No application route, external provider, scheduler, generic worker or retry. */
export async function deliverOwnedLocalCancellation(tenantSlug:string){
 const fixture=localEventCancelFixture(process.env,"owned_operator");
 const plan=fixture?.plans.find(p=>p.tenantSlug===tenantSlug);
 if(!fixture||!plan)return "unavailable" as const;
 const occurrences=(await db.execute<Occurrence>(sql`SELECT source_version,occurred_at FROM local_event_cancellation_occurrences
   WHERE tenant_id=${plan.tenantId} AND event_id=${plan.eventId} AND policy=${policy}`)).rows;
 if(occurrences.length!==1)return "unavailable" as const;
 const occurrence=occurrences[0]!,version=occurrence.source_version;
 const list=async()=>(await db.execute<Effect>(sql`SELECT id,membership_id,channel,state,generation FROM local_event_cancellation_effects
    WHERE tenant_id=${plan.tenantId} AND event_id=${plan.eventId} AND source_version=${version} AND policy=${policy} ORDER BY id`)).rows;
 const effects=await list(),recipients=plan.students.filter(s=>s.slot==="going"||s.slot==="interested");
 if(effects.length!==recipients.length*2||recipients.some(s=>["in_app","mailbox"].some(channel=>
  effects.filter(e=>e.membership_id===s.membershipId&&e.channel===channel).length!==1)))return "unavailable" as const;
 for(const effect of effects){
  if(effect.state!=="pending")continue;
  const claim=await db.execute<{generation:number}>(sql`UPDATE local_event_cancellation_effects
   SET state='claimed',generation=generation+1,lease_until=clock_timestamp()+interval '2 minutes'
   WHERE ${exactEffect(plan,version,effect)} AND state='pending' RETURNING generation`);
  const generation=claim.rows[0]?.generation;
  if(claim.rows.length!==1||generation===undefined)continue;
  const student=recipients.find(s=>s.membershipId===effect.membership_id)!;
  let source:Awaited<ReturnType<typeof currentCancellation>>=null;
  let mailbox:Awaited<ReturnType<typeof localCancellationMailbox>>=null;
  try{
   const eligible=await localCancellationRecipients(db,plan);
   if(eligible?.some(s=>s.membershipId===student.membershipId)){
    source=await currentCancellation(plan,student,version);
    mailbox=await localCancellationMailbox(plan,student);
   }
  }catch{/* unknown eligibility must be held, not sent */}
  if(!source||!mailbox){await finish(plan,version,effect,generation,"held");continue;}
  if(effect.channel==="in_app"){
   try{
    await db.transaction(async tx=>{
     const inserted=await tx.execute(sql`INSERT INTO local_notification_receipts
      (id,tenant_id,membership_id,event_id,kind,source_version,created_at)
      VALUES(${effect.id},${plan.tenantId},${student.membershipId},${plan.eventId},'event_cancelled',${version},clock_timestamp())`);
     if(inserted.rowCount!==1)throw Error("Receipt unavailable");
     const updated=await tx.execute(sql`UPDATE local_event_cancellation_effects SET state='delivered',completed_at=clock_timestamp()
      WHERE ${exactEffect(plan,version,effect)} AND state='claimed' AND generation=${generation} AND lease_until>clock_timestamp()`);
     if(updated.rowCount!==1)throw Error("Current effect claim unavailable");
    });
   }catch{await finish(plan,version,effect,generation,"unknown");}
  }else{
   // A real addressed artifact in the exact owned receiving directory, never SMTP.
   // The source title contributes plain body text only; fixed headers, no raw reason.
   const contents=Buffer.from([
    "To: "+mailbox.address,"From: campushub@example.invalid","Subject: CampusHub event cancelled",
    "Message-ID: <"+effect.id+"@example.invalid>","Date: "+new Date(occurrence.occurred_at).toUTCString(),
    "MIME-Version: 1.0","Content-Type: text/plain; charset=utf-8","","This event has been cancelled.",
    source.title,fixture.origin+"/events/"+source.id,""
   ].join("\r\n"),"utf8");
   const file=path.join(mailbox.folder,effect.id+".eml"),temporary=file+"."+generation+".tmp";
   let created=false;
   try{
     await writeFile(temporary,contents,{flag:"wx"});created=true;
     await link(temporary,file);
     const received=await readFile(file);
     if(!received.equals(contents)||!(await finish(plan,version,effect,generation,"delivered")))throw Error("Local receipt not confirmed");
   }catch{await finish(plan,version,effect,generation,"unknown");}
   finally{if(created)await unlink(temporary).catch(()=>undefined);}
  }
 }
 const results=await list();
 return results.length===effects.length&&results.every(effect=>effect.state==="delivered")?"complete" as const:"unconfirmed" as const;
}
