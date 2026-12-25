import { describe, expect, it } from "vitest";
import { evaluatePublicationAudience, evaluatePublicationParticipationAudience } from "@/domain/authorization/publication-audience";
import { evaluateOpportunitySaveParticipation, type OpportunitySaveParticipationFacts } from "./opportunity-save-policy";
import { resolveOpportunitySavedState, type OpportunitySavedState } from "./opportunity-save-state";
const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const now=new Date("2027-01-01T12:00:00.000Z");
const scope={tenantId:id(1),membershipId:id(2),opportunityId:id(3),identitySubjectId:"synthetic"};
const binding={tenantId:scope.tenantId,membershipId:scope.membershipId,resourceId:scope.opportunityId};
const whole={tenantId:scope.tenantId,publicationId:scope.opportunityId,mode:"entire_tenant",groups:[]};
const campus={dimension:"campus",provenancePolicy:"authoritative_only",campusIds:[id(4)]};
const programme={dimension:"programme",provenancePolicy:"authoritative_only",programmeIds:[id(5)]};
const targeted={...whole,mode:"targeted",groups:[campus,programme]};
const facts={tenantId:scope.tenantId,membershipId:scope.membershipId,campus:{value:id(4),provenance:"institution_verified"},programme:{value:id(5),provenance:"roster_derived"},residence:{state:"non_resident",residenceId:null,provenance:"institution_verified"}};
const missing={...facts,programme:{value:null,provenance:"optional"}};
const mismatch={...missing,campus:{value:id(8),provenance:"institution_verified"}};
const base:OpportunitySaveParticipationFacts={
 scope,tenant:{id:scope.tenantId,status:"active"},module:{tenantId:scope.tenantId,module:"opportunity",enabled:true,version:1},
 membership:{tenantId:scope.tenantId,id:scope.membershipId,identitySubjectId:scope.identitySubjectId,lifecycle:"verified",assuranceLevel:"L1",onLeaveReadAllowed:null,onLeaveParticipation:null},
 resource:{tenantId:scope.tenantId,id:scope.opportunityId,version:1,lifecycle:"published",visibility:"MEMBERS",audienceMode:"targeted",
 applicationUrl:"https://example.org/apply",publishAt:new Date(+now-1000),deadline:new Date(+now+60000)},
 audience:targeted,membershipAudienceFacts:facts,databaseTime:now,
};
const denied=(code:string)=>({allowed:false,denial:{code}});
describe("typed audience evidence for local pure participation only",()=>{
  it("distinguishes known mismatch from missing permitted field, independent of group order, preserving old read results",()=>{
    for(const definition of [targeted,{...targeted,groups:[programme,campus]}]){
      expect(evaluatePublicationParticipationAudience(definition,facts,binding)).toEqual({kind:"ELIGIBLE"});
      expect(evaluatePublicationParticipationAudience(definition,missing,binding)).toEqual({kind:"MISSING",attribute:"programme"});
      expect(evaluatePublicationParticipationAudience(definition,mismatch,binding)).toEqual({kind:"MISMATCH"});
      expect(evaluatePublicationParticipationAudience(definition,{...facts,programme:{value:id(5),provenance:"self_declared"}},binding)).toEqual({kind:"MISSING",attribute:"programme"});
      for(const input of [facts,missing,mismatch]) {
        expect(evaluatePublicationAudience(definition,input).eligible).toBe(evaluatePublicationParticipationAudience(definition,input,binding).kind==="ELIGIBLE");
      }
    }
  });
  it("denies malformed or wrong scope without a missing-field disclosure; whole tenant needs no attribute evidence",()=>{
    expect(evaluatePublicationParticipationAudience(targeted,{...facts,membershipId:id(9)},binding)).toEqual({kind:"INVALID"});
    expect(evaluatePublicationParticipationAudience(targeted,{...facts,tenantId:id(9)},binding)).toEqual({kind:"INVALID"});
    expect(evaluatePublicationParticipationAudience({...targeted,publicationId:id(9)},facts,binding)).toEqual({kind:"INVALID"});
    expect(evaluatePublicationParticipationAudience(targeted,null,binding)).toEqual({kind:"INVALID"});
    expect(evaluatePublicationParticipationAudience(whole,null,binding)).toEqual({kind:"ELIGIBLE"});
    expect(evaluatePublicationParticipationAudience(whole,{...facts,membershipId:id(9)},binding)).toEqual({kind:"INVALID"});
  });
  it("reports canonical permitted missing dimension, not group order; read eligible parity across optional hierarchy facts",()=>{
    const division={dimension:"academic_division",provenancePolicy:"authoritative_only",academicDivisionIds:[id(6)]};
    const year={dimension:"academic_year",provenancePolicy:"authoritative_only",academicYears:[2]};
    const definition={...targeted,groups:[year,programme,division,campus]};
    const complete={...facts,academicDivision:{value:id(6),provenance:"institution_verified"},academicYear:{value:2,provenance:"roster_derived"}};
    const scenarios=[
      [complete,{kind:"ELIGIBLE"}],
      [{...complete,academicYear:{value:null,provenance:"optional"},academicDivision:{value:null,provenance:"optional"}},{kind:"MISSING",attribute:"academic_division"}],
      [{...complete,campus:{value:id(4),provenance:"self_declared"},programme:{value:null,provenance:"optional"}},{kind:"MISSING",attribute:"campus"}],
      [{...complete,academicYear:{value:3,provenance:"roster_derived"},academicDivision:{value:null,provenance:"optional"}},{kind:"MISMATCH"}],
    ] as const;
    for(const [input,expected] of scenarios){
      const result=evaluatePublicationParticipationAudience(definition,input,binding);
      expect(result).toEqual(expected);
      expect(evaluatePublicationAudience(definition,input).eligible).toBe(result.kind==="ELIGIBLE");
    }
  });
  it("keeps residence OR semantics and prevents optional or self-declared residence from authorizing authoritative targets",()=>{
    const housing={...targeted,groups:[{dimension:"residence",provenancePolicy:"authoritative_only",residenceTargets:[{kind:"specific_residence",residenceId:id(10)},{kind:"non_resident"}]}]};
    expect(evaluatePublicationParticipationAudience(housing,facts,binding)).toEqual({kind:"ELIGIBLE"});
    expect(evaluatePublicationParticipationAudience(housing,{...facts,residence:{state:"resident",residenceId:id(11),provenance:"institution_verified"}},binding)).toEqual({kind:"MISMATCH"});
    expect(evaluatePublicationParticipationAudience(housing,{...facts,residence:{state:"unknown",residenceId:null,provenance:"optional"}},binding)).toEqual({kind:"MISSING",attribute:"residence"});
    expect(evaluatePublicationParticipationAudience(housing,{...facts,residence:{state:"non_resident",residenceId:null,provenance:"self_declared"}},binding)).toEqual({kind:"MISSING",attribute:"residence"});
  });
});

describe("synthetic-only Opportunity Save GSC-14 adapter",()=>{
  it("accepts bound active permitted synthetic facts, not authority or a saved row",()=>expect(evaluateOpportunitySaveParticipation(base)).toEqual({allowed:true}));
  it("applies exact bound first-denial precedence for all 128 combinations across seven semantic policy stages",()=>{
    const codes=["TENANT_SUSPENDED","MODULE_DISABLED","RESOURCE_NOT_ACTIVE","MEMBERSHIP_STATE_INELIGIBLE","ASSURANCE_REQUIRED","AUDIENCE_INELIGIBLE","PREREQUISITE_MISSING"];
    for(let mask=0;mask<128;mask++){
      const bad=(i:number)=>(mask&(1<<i))!==0;
      const verdict=evaluateOpportunitySaveParticipation({...base,
        tenant:{...base.tenant!,status:bad(0)?"suspended":"active"},
        module:{...base.module!,enabled:!bad(1)},
        resource:{...base.resource!,lifecycle:bad(2)?"draft":"published"},
        membership:{...base.membership!,lifecycle:bad(3)?"stale":"verified",assuranceLevel:bad(4)?"L0":"L1"},
        membershipAudienceFacts:{...facts,campus:{value:bad(5)?id(8):id(4),provenance:"institution_verified"},programme:bad(6)?{value:null,provenance:"optional"}:facts.programme},
      });
      const first=codes.findIndex((_c,i)=>bad(i));
      const expected=first<0?{allowed:true}:first===6?{allowed:false,denial:{code:codes[first],missingAttribute:"programme"}}:denied(codes[first]);
      expect(verdict,"mask="+mask).toEqual(expected);
    }
  });
  it("rejects foreign admission before exposing any resource or missing-field reason",()=>{
    expect(evaluateOpportunitySaveParticipation({...base,membership:{...base.membership!,identitySubjectId:"foreign"},tenant:{...base.tenant!,status:"suspended"}})).toEqual(denied("TENANT_SCOPE_NOT_FOUND"));
    expect(evaluateOpportunitySaveParticipation({...base,resource:{...base.resource!,tenantId:id(8),lifecycle:"draft"}})).toEqual(denied("TENANT_SCOPE_NOT_FOUND"));
    expect(evaluateOpportunitySaveParticipation({...base,membershipAudienceFacts:{...missing,membershipId:id(8)}})).toEqual(denied("TENANT_SCOPE_NOT_FOUND"));
  });
  it("requires real current synthetic resource facts, known scope and applicable L1/L2 and on-leave policy",()=>{
    const check=(resource:Partial<NonNullable<typeof base.resource>>, membership:Partial<NonNullable<typeof base.membership>>={})=>evaluateOpportunitySaveParticipation({...base,resource:{...base.resource!,...resource},membership:{...base.membership!,...membership}});
    expect(check({visibility:"PUBLIC"},{assuranceLevel:"L0"})).toEqual(denied("ASSURANCE_REQUIRED"));
    expect(check({visibility:"VERIFIED_MEMBERS"},{assuranceLevel:"L1"})).toEqual(denied("ASSURANCE_REQUIRED"));
    expect(check({visibility:"VERIFIED_MEMBERS"},{assuranceLevel:"L2"})).toEqual({allowed:true});
    expect(check({deadline:now})).toEqual(denied("RESOURCE_NOT_ACTIVE"));
    expect(check({publishAt:new Date(+now+1)})).toEqual(denied("RESOURCE_NOT_ACTIVE"));
    expect(check({lifecycle:"under_review"})).toEqual(denied("RESOURCE_NOT_ACTIVE"));
    expect(check({applicationUrl:"http://example.org"})).toEqual(denied("RESOURCE_NOT_ACTIVE"));
    expect(check({},{lifecycle:"on_leave",onLeaveReadAllowed:true,onLeaveParticipation:"DEFAULT_PERMITTED"})).toEqual({allowed:true});
    expect(check({},{lifecycle:"on_leave",onLeaveReadAllowed:true,onLeaveParticipation:"DENIED"})).toEqual(denied("MEMBERSHIP_STATE_INELIGIBLE"));
    expect(check({},{lifecycle:"on_leave",onLeaveReadAllowed:true,onLeaveParticipation:null})).toEqual(denied("MEMBERSHIP_STATE_INELIGIBLE"));
  });
});

describe("pure desired-state/version model (no persistence or authority)",()=>{
  const active:OpportunitySavedState={isSaved:true,version:1,savedAt:now};
  const inactive:OpportunitySavedState={isSaved:false,version:2};
  it("creates only from verified initial absence, removes without retaining savedAt, and re-saves with incremented DB time",()=>{
    expect(resolveOpportunitySavedState(null,{desiredSaved:true,expectedVersion:0},now)).toEqual({kind:"CREATE",next:active});
    expect(resolveOpportunitySavedState(null,{desiredSaved:false,expectedVersion:0},now)).toEqual({kind:"NOOP",current:null});
    expect(resolveOpportunitySavedState(active,{desiredSaved:false,expectedVersion:1},now)).toEqual({kind:"UPDATE",next:inactive});
    const fresh=new Date(+now+1000);
    expect(resolveOpportunitySavedState(inactive,{desiredSaved:true,expectedVersion:2},fresh)).toEqual({kind:"UPDATE",next:{isSaved:true,version:3,savedAt:fresh}});
    expect(resolveOpportunitySavedState(inactive,{desiredSaved:true,expectedVersion:0},fresh)).toEqual({kind:"VERSION_CONFLICT",current:inactive});
  });
  it("allows current/older same-desired no-change but not future version; stale opposite-state cannot write",()=>{
    expect(resolveOpportunitySavedState(active,{desiredSaved:true,expectedVersion:0},now)).toEqual({kind:"NOOP",current:active});
    expect(resolveOpportunitySavedState(active,{desiredSaved:true,expectedVersion:2},now)).toEqual({kind:"VERSION_CONFLICT",current:active});
    expect(resolveOpportunitySavedState(inactive,{desiredSaved:false,expectedVersion:3},now)).toEqual({kind:"VERSION_CONFLICT",current:inactive});
    expect(resolveOpportunitySavedState(active,{desiredSaved:false,expectedVersion:0},now)).toEqual({kind:"VERSION_CONFLICT",current:active});
    expect(resolveOpportunitySavedState(null,{desiredSaved:true,expectedVersion:1},now)).toEqual({kind:"VERSION_CONFLICT",current:null});
  });
  it("rejects malformed commands/state/time and does not overflow the stored integer",()=>{
    expect(resolveOpportunitySavedState(active,{desiredSaved:false,expectedVersion:-1},now)).toEqual({kind:"INVALID_INPUT"});
    expect(resolveOpportunitySavedState(active,{desiredSaved:"false",expectedVersion:1},now)).toEqual({kind:"INVALID_INPUT"});
    expect(resolveOpportunitySavedState({...inactive,savedAt:now},{desiredSaved:true,expectedVersion:2},now)).toEqual({kind:"INVALID_INPUT"});
    expect(resolveOpportunitySavedState(active,{desiredSaved:false,expectedVersion:1},new Date(NaN))).toEqual({kind:"INVALID_INPUT"});
    const terminal={...inactive,version:2147483647};
    expect(resolveOpportunitySavedState(terminal,{desiredSaved:true,expectedVersion:2147483647},now)).toEqual({kind:"INVALID_STATE",current:terminal});
  });
});
