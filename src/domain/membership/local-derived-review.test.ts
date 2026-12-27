import {describe,it,expect} from "vitest";
import {parseReviewRequest,parseReviewDecision,requestEligible,reviewedTransition,type ExistingReviewMember,type FixedReviewEvidence} from "./local-derived-review";
const version="2026-12-27T08:00:00.000001Z",wrong="2026-12-27T08:00:00.000002Z";
const member:ExistingReviewMember={version,year:2,provenance:"institution_verified",lifecycle:"verified",assurance:"L2"};
const request={version,kind:"derived_year" as const,year:3},refresh={version,kind:"currentness" as const,year:null};
const evidence:FixedReviewEvidence={version,kind:"derived_year",outcome:"year_confirmed",year:3,assurance:"L2"};
const years=[1,2,3,4,5,6];
describe("fixed synthetic reviewed derived year and current membership lifecycle",()=>{
 it("strict student request and separate affirmative decision inputs only",()=>{
  expect(parseReviewRequest({tenant:"pending-alpha",version,kind:"derived_year",year:"3"})?.year).toBe(3);
  expect(parseReviewRequest({tenant:"pending-alpha",version,kind:"currentness",year:""})?.year).toBeNull();
  expect(parseReviewRequest({tenant:"pending-alpha",version,kind:"currentness",year:"3"})).toBeNull();
  expect(parseReviewRequest({tenant:"pending-alpha",version,kind:"derived_year",year:"3",assurance:"L3"})).toBeNull();
  const d={tenant:"pending-alpha",version,requestId:"a0000000-0000-4000-8000-000000000001",decision:"accept",confirm:"yes"};
  expect(parseReviewDecision(d)?.confirm).toBe(true);expect(parseReviewDecision({...d,confirm:"no"})).toBeNull();expect(parseReviewDecision({...d,evidence:"fake"})).toBeNull();
 });
 it("derived update only current locked facts and allowed year, never direct optional or unverified",()=>{
  expect(requestEligible(member,request,years)).toBe(true);
  for(const m of [{...member,version:wrong},{...member,provenance:"self_declared"},{...member,lifecycle:"stale"},{...member,assurance:"L0"},{...member,year:3}])expect(requestEligible(m,request,years)).toBe(false);
  expect(requestEligible(member,{...request,year:7},years)).toBe(false);
 });
 it("actual matched same-version evidence changes year only, decline preserves and mismatch denied",()=>{
  expect(reviewedTransition(member,request,years,evidence,"accept")).toEqual({kind:"accepted",year:3,lifecycle:"verified",reason:"year_evidence_match"});
  expect(reviewedTransition(member,request,years,null,"decline")).toEqual({kind:"declined",year:2,lifecycle:"verified",reason:"evidence_not_confirmed"});
  for(const e of [null,{...evidence,version:wrong},{...evidence,year:4},{...evidence,assurance:"L1"}])expect(reviewedTransition(member,request,years,e,"accept")).toEqual({kind:"denied"});
 });
 it("current explicit evidence can stale and renew only same existing assurance; no withdrawn or L0 restore",()=>{
  const non:FixedReviewEvidence={version,kind:"currentness",outcome:"not_current",year:null,assurance:"L2"};
  expect(reviewedTransition(member,refresh,years,non,"accept")).toEqual({kind:"accepted",year:2,lifecycle:"stale",reason:"not_current_evidence_match"});
  const stale={...member,lifecycle:"stale"};expect(reviewedTransition(stale,refresh,years,non,"accept")).toEqual({kind:"denied"});
  const current={...non,outcome:"current" as const};expect(reviewedTransition(stale,refresh,years,current,"accept")).toEqual({kind:"accepted",year:2,lifecycle:"verified",reason:"current_evidence_match"});
  expect(reviewedTransition({...stale,lifecycle:"withdrawn"},refresh,years,current,"accept")).toEqual({kind:"denied"});
  expect(reviewedTransition(stale,refresh,years,{...current,assurance:"L1"},"accept")).toEqual({kind:"denied"});
 });
});
