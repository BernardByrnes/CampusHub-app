import {describe,expect,it} from "vitest";
import {localEventPublishFixture,localEventPublicationExercise} from "./local-event-publish-fixture";
const run="0123456789abcdef",uri="postgresql://campushub_event_browser_"+run+":"+"a".repeat(64)+"@127.0.0.1:52341/campushub_event_"+run+"_auth_test";
const uuid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const plans=["alpha","beta"].map((tag,i)=>({tenantSlug:"event-"+tag+"-"+run,tenantId:uuid(i*5+1),publisherId:uuid(i*5+2),publisherMembershipId:uuid(i*5+3),campusId:uuid(i*5+4),eventId:uuid(i*5+5)}));
const env={NODE_ENV:"development",CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_TEST_INTEGRATION:"1",
  DATABASE_URL:uri,CAMPUSHUB_AUTH_TEST_DATABASE_URL:uri,DATABASE_MIGRATION_URL:uri,CAMPUSHUB_AUTH_URL:"http://127.0.0.1:52342",
  CAMPUSHUB_LOCAL_EVENT_PUBLISH:"1",CAMPUSHUB_LOCAL_EVENT_PUBLISH_PLAN:JSON.stringify(plans)};
describe("designated ordinary local Event initial publication fixture",()=>{
  it("matches precisely the two dedicated fictional events",()=>{
    expect(localEventPublishFixture(env)?.plans).toEqual(plans);
  });
  it("does not enable publication in ordinary draft or production workspaces",()=>{
    expect(localEventPublishFixture({...env,CAMPUSHUB_LOCAL_EVENT_PUBLISH:"0"})).toBeNull();
    expect(localEventPublishFixture({...env,NODE_ENV:"production"})).toBeNull();
  });
  it("requires each fixture plan to designate a distinct event and campus",()=>{
    expect(localEventPublishFixture({...env,CAMPUSHUB_LOCAL_EVENT_PUBLISH_PLAN:JSON.stringify([plans[0],{...plans[1],eventId:plans[0]!.eventId}])})).toBeNull();
    expect(localEventPublishFixture({...env,CAMPUSHUB_LOCAL_EVENT_PUBLISH_PLAN:JSON.stringify([plans[0],{...plans[1],campusId:plans[0]!.campusId}])})).toBeNull();
  });
});

describe("distinct ordinary RSVP-enabled publication exercise",()=>{
 it("preserves the initial RSVP-off fixture and explicit mode",()=>{
   expect(localEventPublicationExercise(env)).toEqual({plans,rsvpEnabled:false});
 });
 it("selects RSVP-on only for the separate exact fictional fixture",()=>{
   const next={...env,CAMPUSHUB_LOCAL_EVENT_PUBLISH:"0",CAMPUSHUB_LOCAL_EVENT_RSVP_PUBLISH:"1",CAMPUSHUB_LOCAL_EVENT_RSVP_PUBLISH_PLAN:JSON.stringify(plans)};
   expect(localEventPublicationExercise(next)).toEqual({plans,rsvpEnabled:true});
   expect(localEventPublishFixture(next)).toBeNull();
   expect(localEventPublicationExercise({...next,CAMPUSHUB_LOCAL_EVENT_PUBLISH:"1"})).toBeNull();
 });
});
