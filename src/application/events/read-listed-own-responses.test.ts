import {describe,expect,it} from "vitest";
import {readListedOwnResponses} from "./manage-event-rsvp";
import type {TrustedRequestContext} from "@/domain/authorization/trusted-request-context";
import type {EventRsvpReadResult} from "@/server/repositories/event-rsvp-repository";

const id=(n:number)=>"00000000-0000-4000-8000-"+n.toString(16).padStart(12,"0");
const context:TrustedRequestContext={identitySubjectId:"fictional-student",tenantId:id(1),membershipId:id(2),tenantStatus:"active",membershipStatus:"verified",assuranceLevel:"L2"};
const events=(n:number)=>Array.from({length:n},(_,i)=>({id:id(i+20),tenantId:context.tenantId}));
describe("loaded own event responses",()=>{
  it("checks each visible item through the existing own-state reader and shows only recorded states",async()=>{
    const loaded=events(4),calls:string[]=[];
    const states:EventRsvpReadResult[]=[{ok:true,state:"going",participationVersion:1},{ok:true,state:null,participationVersion:0},{ok:true,state:"interested",participationVersion:2},{ok:true,state:"withdrawn",participationVersion:3}];
    const view=await readListedOwnResponses(loaded,context,{async getOwnParticipation(command){expect(command.trustedContext).toBe(context);calls.push(command.eventId);return states[loaded.findIndex(x=>x.id===command.eventId)]!}});
    expect(calls).toEqual(loaded.map(x=>x.id));
    expect(view).toEqual({complete:true,states:{[loaded[0]!.id]:"going",[loaded[2]!.id]:"interested",[loaded[3]!.id]:"withdrawn"}});
  });
  it("keeps confirmed states but marks failed reads incomplete, not as no response",async()=>{
    const loaded=events(3);
    const view=await readListedOwnResponses(loaded,context,{async getOwnParticipation({eventId}){if(eventId===loaded[1]!.id)throw Error("temporary");return eventId===loaded[0]!.id?{ok:true,state:"going",participationVersion:1}:{ok:false,error:"PERSISTENCE_FAILED"}}});
    expect(view).toEqual({complete:false,states:{[loaded[0]!.id]:"going"}});
  });
  it("uses zero reads for an empty loaded collection and no false incomplete state",async()=>{
    let called=0;const view=await readListedOwnResponses([],context,{async getOwnParticipation(){called++;return {ok:true,state:null,participationVersion:0}}});
    expect(view).toEqual({complete:true,states:{}});expect(called).toBe(0);
  });
  it("does not treat malformed or noncanonical state/version combinations as confirmed",async()=>{
    const loaded=events(3);
    const results=[{ok:true,state:null,participationVersion:1},{ok:true,state:"going",participationVersion:0},{ok:true,state:"interested",participationVersion:1}];
    const view=await readListedOwnResponses(loaded,context,{async getOwnParticipation({eventId}){return results[loaded.findIndex(x=>x.id===eventId)] as EventRsvpReadResult}});
    expect(view).toEqual({complete:false,states:{[loaded[2]!.id]:"interested"}});
  });
  it("honors the existing cap and keeps extra own-read work in small batches",async()=>{
    const loaded=events(51);let count=0,active=0,maximum=0;
    const view=await readListedOwnResponses(loaded,context,{async getOwnParticipation(){count++;active++;maximum=Math.max(maximum,active);await new Promise(r=>setTimeout(r,1));active--;return {ok:true,state:null,participationVersion:0}}});
    expect(count).toBe(50);expect(maximum).toBeGreaterThan(0);expect(maximum).toBeLessThanOrEqual(4);expect(view).toEqual({complete:false,states:{}});
  });
});
