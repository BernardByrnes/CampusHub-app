import {describe,expect,it} from "vitest";
import {classifyLocalRenewalDecision,parseLocalRenewalDecision} from "./local-affiliation-currentness";
const expiryVersion="2026-01-01T00:00:00.000001Z",newVersion="2026-01-01T00:00:00.000002Z";
const facts={admissionYear:2020,referenceYear:2026,expiryYear:2026,expiryVersion,renewalVersion:expiryVersion,decision:"accepted",previousVersion:expiryVersion,newVersion,reviewedYear:2026,assurance:"L2"};
const member={version:newVersion,lifecycle:"verified",assurance:"L2"};
describe("exact one-cycle fictional renewal decision",()=>{
 it("current only after accepted exact restoration, then review due again at later effective year",()=>{
  expect(classifyLocalRenewalDecision(facts,member)).toEqual({state:"current",decision:"accepted"});
  expect(classifyLocalRenewalDecision({...facts,referenceYear:2027},member)).toEqual({state:"review_due_again",decision:"accepted"});
 });
 it("fails closed on earlier effective clock, stale version, inconsistent assurance, missing request or history",()=>{
  for(const f of [{...facts,referenceYear:2025},{...facts,reviewedYear:2027},{...facts,renewalVersion:newVersion},{...facts,previousVersion:newVersion},{...facts,assurance:"L1"},{...facts,decision:"invalid"}])expect(classifyLocalRenewalDecision(f,member)).toBeNull();
  for(const m of [{...member,version:expiryVersion},{...member,lifecycle:"stale"},{...member,assurance:"L1"}])expect(classifyLocalRenewalDecision(facts,m)).toBeNull();
 });
 it("explicit decline retains stale and exact prior version",()=>{
  const declined={...facts,decision:"declined",newVersion:expiryVersion},stale={...member,version:expiryVersion,lifecycle:"stale"};
  expect(classifyLocalRenewalDecision(declined,stale)).toEqual({state:"expired",decision:"declined"});
  expect(classifyLocalRenewalDecision(declined,member)).toBeNull();
 });
 it("validates exact explicit current decision input",()=>{
  const input={tenant:"affiliation-alpha-0123456789abcdef",membershipId:"a0000000-0000-4000-8000-000000000001",version:expiryVersion,decision:"accept",confirmation:"yes"};
  expect(parseLocalRenewalDecision(input)).toEqual({tenant:input.tenant,membershipId:input.membershipId,version:input.version,decision:"accept"});
  for(const v of [{...input,confirmation:"no"},{...input,decision:"force"},{...input,actor:"fake"},{...input,version:"old"},{...input,membershipId:"foreign"}])expect(parseLocalRenewalDecision(v)).toBeNull();
 });
});
