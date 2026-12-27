import {describe,it,expect} from "vitest";
import {executeFixture,initialFixture} from "./affiliation-fixture";
import {fixtureActorView,fixtureActorMayChange,fixtureActorScreens,type FixtureActor} from "./signed-affiliation-fixture";
const student:FixtureActor={tenant:"alpha",kind:"student",sample:"new-a"};
const reviewer:FixtureActor={tenant:"alpha",kind:"reviewer"};
const admin:FixtureActor={tenant:"alpha",kind:"admin"};
const other:FixtureActor={tenant:"beta",kind:"student",sample:"new-b"};
const request={type:"request",tenant:"alpha",sample:"new-a",academic:{division:"science",programme:"computing",year:"2026",schedule:"Day"}};
const seed=()=>executeFixture(initialFixture(),0,request).state;
describe("signed fixture's closed illustrative capability projection, never real account authority",()=>{
 it("student own sample and same tenant catalogue only, staff views partitioned",()=>{
  const s=seed(),v=fixtureActorView(s,student);
  expect(v.requests.map(r=>r.id)).toEqual(["sample-new-a"]);expect(v.invitationPlans).toEqual([]);expect(v.programmes.every(p=>p.tenant==="alpha")).toBe(true);
  expect(fixtureActorView(s,other).requests).toEqual([]);expect(fixtureActorView(s,reviewer).requests).toHaveLength(5);
  expect(fixtureActorView(s,reviewer).affiliations).toEqual([]);expect(fixtureActorView(s,admin).affiliations).toEqual([]);
  expect(fixtureActorScreens(student)).toEqual(["request","lifecycle"]);expect(fixtureActorScreens(reviewer)).toEqual(["queue"]);expect(fixtureActorScreens(admin)).toEqual(["catalogue","queue","invitations"]);
 });
 it("exact student-only sample changes; no reset, catalogue, plan, admin decision or other tenant",()=>{
  expect(fixtureActorMayChange(student,request)).toBe(true);
  expect(fixtureActorMayChange(student,{type:"edit-request",tenant:"alpha",sample:"new-a",requestId:"sample-new-a",requestVersion:1,academic:request.academic})).toBe(true);
  for(const c of [{...request,sample:"new-a2"},{...request,tenant:"beta"},{type:"decision",tenant:"alpha"},{type:"add",tenant:"alpha"},{type:"reset"},{type:"plan-invitations",tenant:"alpha"},{type:"renewal-request",tenant:"alpha",affiliationId:"beta-six-year"}])expect(fixtureActorMayChange(student,c)).toBe(false);
 });
 it("reviewer queue only, admin catalogue + scoped queue/planning, never student request or foreign/reset",()=>{
  for(const c of [{type:"fixture-evidence",tenant:"alpha"},{type:"decision",tenant:"alpha"}]){expect(fixtureActorMayChange(reviewer,c)).toBe(true);expect(fixtureActorMayChange(admin,c)).toBe(true)}
  expect(fixtureActorMayChange(reviewer,{type:"add",tenant:"alpha"})).toBe(false);
  expect(fixtureActorMayChange(reviewer,{type:"plan-invitations",tenant:"alpha"})).toBe(false);
  expect(fixtureActorMayChange(admin,{type:"plan-invitations",tenant:"alpha"})).toBe(true);
  expect(fixtureActorMayChange(admin,{type:"add",tenant:"alpha"})).toBe(true);
  for(const a of [reviewer,admin])for(const c of [request,{type:"reset"},{type:"decision",tenant:"beta"},{type:"renewal-request",tenant:"alpha",affiliationId:"alpha-six-year"}])expect(fixtureActorMayChange(a,c)).toBe(false);
 });
});
