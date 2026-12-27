import {fixtureView,type ExampleTenant,type Fixture} from "./affiliation-fixture";
/** Actor descriptions are fixed fictional test mappings, not canonical roles or grants. Never use for real authority. */
export type FixtureActor=
 |{tenant:"alpha";kind:"student";sample:"new-a"|"new-a2"|"new-a3"}
 |{tenant:"beta";kind:"student";sample:"new-b"}
 |{tenant:ExampleTenant;kind:"reviewer"|"admin"};
export type FixtureScreen="catalogue"|"request"|"queue"|"lifecycle"|"invitations";
export function fixtureActorScreens(actor:FixtureActor):readonly FixtureScreen[]{
 return actor.kind==="student"?(actor.sample==="new-a"||actor.sample==="new-b"?["request","lifecycle"]:["request"]):actor.kind==="reviewer"?["queue"]:["catalogue","queue","invitations"];
}
export function fixtureActorView(s:Fixture,actor:FixtureActor):Fixture{
 const v=fixtureView(s,actor.tenant);
 if(actor.kind==="student")return {...v,requests:v.requests.filter(r=>r.id==="sample-"+actor.sample),affiliations:actor.sample==="new-a"||actor.sample==="new-b"?v.affiliations:[],invitationPlans:[]};
 return {...v,affiliations:[],invitationPlans:actor.kind==="admin"?v.invitationPlans:[]};
}
/** Outer synthetic role scope only. Closed reducer still validates actual command shape/version/fixture data. */
export function fixtureActorMayChange(actor:FixtureActor,command:unknown):boolean{
 if(!command||typeof command!=="object"||Array.isArray(command))return false;
 const c=command as Record<string,unknown>;
 if(c.tenant!==actor.tenant||typeof c.type!=="string")return false;
 if(actor.kind==="student"){
  if(c.type==="request"||c.type==="edit-request")return c.sample===actor.sample&&(c.type==="request"||c.requestId==="sample-"+actor.sample);
  return (actor.sample==="new-a"||actor.sample==="new-b")&&(c.type==="advance-clock"||c.type==="renewal-request")&&c.affiliationId===actor.tenant+"-six-year";
 }
 if(c.type==="fixture-evidence"||c.type==="decision")return true;
 return actor.kind==="admin"&&["add","rename","retire","plan-invitations","cancel-invitation-plan"].includes(c.type);
}
