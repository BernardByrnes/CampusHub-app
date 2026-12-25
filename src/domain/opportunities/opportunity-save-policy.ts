import "server-only";

import { assuranceAtLeast, parseAssuranceLevel } from "@/domain/authorization/assurance-level";
import { evaluateOrderedParticipation, type OrderedParticipationDecision } from "@/domain/authorization/participation-evaluation";
import { evaluatePublicationParticipationAudience, isPublicationAudienceDefinition, type ParticipationAudienceEvidence, type PublicationAudienceDimension } from "@/domain/authorization/publication-audience";
import { parseResourceVisibility } from "@/domain/authorization/resource-visibility";
import { isUuid } from "@/domain/identifiers/uuid";
import { membershipDefaultParticipationEligible, parseMembershipLifecycle } from "@/domain/membership/membership";
import { parseTenantLifecycle, tenantHasFullFunctionality } from "@/domain/tenancy/tenant";
import { isOpportunityDeadlineOpen, parseOpportunityApplicationUrl } from "./opportunities";

type Scope = Readonly<{ tenantId:string; membershipId:string; opportunityId:string; identitySubjectId:string }>;
type MembershipFacts = Readonly<{
  tenantId:string; id:string; identitySubjectId:string; lifecycle:unknown; assuranceLevel:unknown;
  // Synthetic representation of applicable, separately trusted outcomes; not new tenant config.
  onLeaveReadAllowed:boolean|null; onLeaveParticipation:"DEFAULT_PERMITTED"|"PERMITTED"|"DENIED"|null;
}>;
type ResourceFacts = Readonly<{
  tenantId:string; id:string; version:unknown; lifecycle:unknown; visibility:unknown; audienceMode:unknown;
  applicationUrl:unknown; publishAt:Date|null; deadline:Date;
}>;
export type OpportunitySaveParticipationFacts = Readonly<{
  scope:Scope;
  tenant:Readonly<{ id:string; status:unknown }> | null;
  module:Readonly<{ tenantId:string; module:unknown; enabled:unknown; version:unknown }> | null;
  membership:MembershipFacts | null;
  resource:ResourceFacts | null;
  audience:unknown;
  membershipAudienceFacts:unknown;
  databaseTime:Date;
}>;
type Code = "TENANT_SCOPE_NOT_FOUND"|"TENANT_SUSPENDED"|"MODULE_DISABLED"|"NOT_FOUND"|"RESOURCE_NOT_ACTIVE"|
  "MEMBERSHIP_STATE_INELIGIBLE"|"ASSURANCE_REQUIRED"|"AUDIENCE_INELIGIBLE"|"PREREQUISITE_MISSING";
type Denial = Readonly<{code:Code; missingAttribute?:PublicationAudienceDimension}>;
const missing:Denial={code:"PREREQUISITE_MISSING"};
const deny=(code:Code):OrderedParticipationDecision<Denial>=>({allowed:false,denial:{code}});
function record(value:unknown): value is Record<string,unknown> {return typeof value==="object" && value!==null;}
function positiveInteger(value:unknown):boolean {return typeof value==="number"&&Number.isInteger(value)&&value>=1&&value<=2147483647;}
function validDate(value:unknown):value is Date {return value instanceof Date&&Number.isFinite(value.getTime());}

/** Synthetic-only pure GSC-14 adapter, unconnected to transport, DB or role grants.
 * Inputs model authoritative local facts, but this function itself cannot verify a signed
 * session, actual database clock, account-wide MFA, Tenant routing or permission to act.
 * The required trusted server boundary, lock, retention and release gates remain separate. */
export function evaluateOpportunitySaveParticipation(input:OpportunitySaveParticipationFacts):OrderedParticipationDecision<Denial> {
  if (!input || !input.scope) return deny("TENANT_SCOPE_NOT_FOUND");
  const {scope,tenant,module,membership,resource,audience,membershipAudienceFacts,databaseTime}=input;
  // Bind the exact subject/resource before interpreting any foreign or untrusted details.
  if (!isUuid(scope.tenantId)||!isUuid(scope.membershipId)||!isUuid(scope.opportunityId)||
      typeof scope.identitySubjectId!=="string"||!scope.identitySubjectId.trim()||
      !membership||membership.id!==scope.membershipId||membership.tenantId!==scope.tenantId||
      membership.identitySubjectId!==scope.identitySubjectId||
      (tenant!=null&&tenant.id!==scope.tenantId)||
      (resource!=null&&(resource.tenantId!==scope.tenantId||resource.id!==scope.opportunityId))||
      (record(membershipAudienceFacts)&&
       (("tenantId" in membershipAudienceFacts&&membershipAudienceFacts.tenantId!==scope.tenantId)||
        ("membershipId" in membershipAudienceFacts&&membershipAudienceFacts.membershipId!==scope.membershipId)))||
      (record(audience)&&(("tenantId" in audience&&audience.tenantId!==scope.tenantId)||
        ("publicationId" in audience&&audience.publicationId!==scope.opportunityId)))) {
    return deny("TENANT_SCOPE_NOT_FOUND");
  }
  let evidence:ParticipationAudienceEvidence={kind:"INVALID"};
  return evaluateOrderedParticipation<Denial>({
    tenant:()=>{
      const status=parseTenantLifecycle(tenant?.status);
      return status!==null&&tenantHasFullFunctionality(status)?null:{code:"TENANT_SUSPENDED"};
    },
    module:()=>module?.tenantId===scope.tenantId&&module.module==="opportunity"&&module.enabled===true&&positiveInteger(module.version)
      ? null : {code:"MODULE_DISABLED"},
    resource:()=>{
      if (!resource) return {code:"NOT_FOUND"};
      if (resource.lifecycle!=="published"||!positiveInteger(resource.version)||
          parseResourceVisibility(resource.visibility)===null||
          !validDate(resource.publishAt)||!validDate(databaseTime)||
          resource.publishAt>databaseTime||!isOpportunityDeadlineOpen(resource.deadline,databaseTime)||
          resource.publishAt>=resource.deadline||
          typeof resource.applicationUrl!=="string"||parseOpportunityApplicationUrl(resource.applicationUrl)!==resource.applicationUrl) {
        return {code:"RESOURCE_NOT_ACTIVE"};
      }
      return null;
    },
    membership:()=>{
      const lifecycle=parseMembershipLifecycle(membership.lifecycle);
      if(lifecycle===null||!membershipDefaultParticipationEligible(lifecycle))return {code:"MEMBERSHIP_STATE_INELIGIBLE"};
      if(lifecycle==="on_leave"&&(membership.onLeaveReadAllowed!==true||
        (membership.onLeaveParticipation!=="DEFAULT_PERMITTED"&&membership.onLeaveParticipation!=="PERMITTED"))) {
        return {code:"MEMBERSHIP_STATE_INELIGIBLE"};
      }
      return null;
    },
    assurance:()=>assuranceAtLeast(parseAssuranceLevel(membership.assuranceLevel),
      resource?.visibility==="VERIFIED_MEMBERS"?"L2":"L1")?null:{code:"ASSURANCE_REQUIRED"},
    audience:()=>{
      if(!isPublicationAudienceDefinition(audience)||audience.mode!==resource?.audienceMode)return missing;
      evidence=evaluatePublicationParticipationAudience(audience,membershipAudienceFacts,{
        tenantId:scope.tenantId,membershipId:scope.membershipId,resourceId:scope.opportunityId,
      });
      return evidence.kind==="MISMATCH"?{code:"AUDIENCE_INELIGIBLE"}:evidence.kind==="INVALID"?missing:null;
    },
    verifiedAttributes:()=>evidence.kind==="MISSING"?{code:"PREREQUISITE_MISSING",missingAttribute:evidence.attribute}:
      evidence.kind==="ELIGIBLE"?null:missing,
    // A later authorized persistence transaction must evaluate the separate pure
    // desired-state/version model here, after locking current relation + resource.
    prerequisites:()=>null,
  },missing);
}
