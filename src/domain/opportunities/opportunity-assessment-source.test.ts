import { describe, expect, it, vi } from "vitest";
import { readOpportunityAssessmentReceipt, matchOpportunityAssessmentReceipt, type OpportunityAssessmentAttempt } from "./opportunity-assessment-source";
const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const startedAt=new Date("2026-12-24T00:00:00Z"), end=new Date("2026-12-24T00:01:00Z");
const attempt: OpportunityAssessmentAttempt={ id:id(1),purpose:"assessment",tenantId:id(2),opportunityId:id(3),version:1,url:"https://example.org/apply",startedAt };
const facts={tenantId:attempt.tenantId,opportunityId:attempt.opportunityId,checkedVersion:1,checkedUrl:attempt.url,
  providerIdentity:"weak",paymentRequirement:"required",contactDetails:"unknown",awardingBody:"unknown",domainMismatch:true,
  redirect:false,prohibitedDomain:null,prohibitedCategory:false,prohibitedBehaviour:null};
const result={attemptId:attempt.id,purpose:attempt.purpose,policyRevision:"synthetic-revision-1",checkedAt:startedAt,facts};
describe("internal Opportunity assessment evidence seam (no production provider)",()=>{
  it("returns null with no approved source or unavailable source",()=>{
    expect(readOpportunityAssessmentReceipt(null,attempt,end)).toBeNull();
    expect(readOpportunityAssessmentReceipt({read:()=>null},attempt,end)).toBeNull();
    expect(readOpportunityAssessmentReceipt({read:()=>{throw Error("unavailable")}},attempt,end)).toBeNull();
  });
  it("accepts only a current server-owned source result, preserving hard and unknown facts and copying mutable input",()=>{
    const mutable={...result,facts:{...facts},checkedAt:new Date(startedAt)};
    const source={read:vi.fn(()=>mutable)};
    const receipt=readOpportunityAssessmentReceipt(source,attempt,end);
    expect(receipt?.facts).toEqual(facts);
    expect(source.read).toHaveBeenCalledWith(attempt);
    mutable.facts.paymentRequirement="none"; mutable.checkedAt.setTime(+end+1);
    expect(receipt?.facts.paymentRequirement).toBe("required");
    expect(receipt?.checkedAt).toEqual(startedAt);
    expect(matchOpportunityAssessmentReceipt(receipt,attempt,end)?.facts).toEqual(facts);
  });
  it.each([{attemptId:id(7)},{purpose:"publish_recheck"},{policyRevision:""},{policyRevision:null},
    {checkedAt:new Date(+startedAt-1)},{checkedAt:new Date(+end+1)},{checkedAt:new Date(NaN)},
    {facts:{...facts,tenantId:id(8)}},{facts:{...facts,opportunityId:id(8)}},{facts:{...facts,checkedVersion:2}},
    {facts:{...facts,checkedUrl:"https://example.org/other"}},{facts:{...facts,prohibitedDomain:"false"}},
    {facts:{...facts,override:true}},{approved:true}])("rejects malformed, mismatched or stale receipt %j", patch=>{
    expect(readOpportunityAssessmentReceipt({read:()=>({...result,...patch})},attempt,end)).toBeNull();
  });
  it("does not reuse assessment evidence for a separate publish attempt",()=>{
    const receipt=readOpportunityAssessmentReceipt({read:()=>result},attempt,end);
    expect(receipt).not.toBeNull();
    expect(matchOpportunityAssessmentReceipt(receipt,{...attempt,purpose:"publish_recheck",id:id(9)},end)).toBeNull();
    expect(matchOpportunityAssessmentReceipt(receipt,{...attempt,purpose:"publish_recheck"},end)).toBeNull();
    expect(matchOpportunityAssessmentReceipt(receipt,attempt,new Date(NaN))).toBeNull();
  });
});
