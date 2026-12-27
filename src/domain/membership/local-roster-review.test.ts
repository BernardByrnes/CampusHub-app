import {describe,expect,it} from "vitest";
import {parseLocalRosterDecision,localRosterTransition} from "./local-roster-review";
const input={tenant:"roster-alpha-0123456789abcdef",membershipId:"a0000000-0000-4000-8000-000000000001",version:"2026-12-27T10:20:30.123456Z",decision:"accept",confirmation:"yes"};
describe("strict isolated fictional roster review input and transition",()=>{
 it("requires exact current version and explicit decision intent",()=>{
  expect(parseLocalRosterDecision(input)).toMatchObject({decision:"accept",version:input.version});
  expect(parseLocalRosterDecision({...input,decision:"decline"})).toMatchObject({decision:"decline"});
  for(const x of [{...input,confirmation:"no"},{...input,decision:"role"},{...input,version:"2026-12-27"},{...input,membershipId:"other"},{...input,tenant:"unknown/tenant"},{...input,assurance:"L3"},null,[]])expect(parseLocalRosterDecision(x)).toBeNull();
 });
 it("requires matching evidence for exact pending L0; never accepts other current state or elevates to L3",()=>{
  const pending={assurance:"L0",lifecycle:"pending_review"};
  expect(localRosterTransition(pending,"accept",true)).toEqual({assurance:"L2",lifecycle:"verified",reason:"fictional_roster_match",decision:"accepted"});
  expect(localRosterTransition(pending,"accept",false)).toBeNull();
  expect(localRosterTransition(pending,"decline",false)).toMatchObject({assurance:"L0",lifecycle:"pending_review",decision:"declined"});
  for(const m of [{assurance:"L1",lifecycle:"pending_review"},{assurance:"L0",lifecycle:"stale"},{assurance:"L2",lifecycle:"verified"},{assurance:"L3",lifecycle:"verified"}])expect(localRosterTransition(m,"accept",true)).toBeNull();
 });
});
