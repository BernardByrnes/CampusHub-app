import "server-only";

import { assuranceAtLeast, parseAssuranceLevel } from "@/domain/authorization/assurance-level";
import { evaluateOrderedParticipation, type OrderedParticipationDecision } from "@/domain/authorization/participation-evaluation";
import { isUuid } from "@/domain/identifiers/uuid";
import { membershipDefaultParticipationEligible, parseMembershipLifecycle } from "@/domain/membership/membership";
import { parseTenantLifecycle, tenantHasFullFunctionality } from "@/domain/tenancy/tenant";
import { canStartQuiz, isQuizDate, isQuizEdition, isQuizSnapshotForEdition, isQuizVersion, quizSubmissionWindow } from "./daily-quiz-catalog";

export type QuizScope = Readonly<{
  tenantId: string;
  membershipId: string;
  identitySubjectId: string;
  editionId: string;
}>;
export type QuizParticipationFacts = Readonly<{
  scope: QuizScope;
  tenant: Readonly<{id:string;status:unknown;timezone:unknown}> | null;
  module: Readonly<{tenantId:string;module:string;enabled:unknown;version:unknown}> | null;
  membership: Readonly<{
    tenantId:string;id:string;identitySubjectId:string;lifecycle:unknown;assuranceLevel:unknown;
    onLeaveReadAllowed?:boolean;
    onLeaveParticipation?: "DEFAULT_PERMITTED"|"PERMITTED"|"DENIED";
  }> | null;
  edition: unknown;
  snapshot: unknown;
  resourceState: unknown;
  databaseTime: Date;
  // These are synthetic trusted outcomes of the later scoped resolver, not
  // request flags. MVP tenant-wide only; campus targeting remains separate.
  audience: unknown;
  verifiedAttributesReady: unknown;
  prerequisitesReady: unknown;
}>;
export type QuizDenialCode = "TENANT_SCOPE_NOT_FOUND"|"TENANT_SUSPENDED"|"MODULE_DISABLED"|
  "NOT_FOUND"|"RESOURCE_NOT_ACTIVE"|"MEMBERSHIP_STATE_INELIGIBLE"|"ASSURANCE_REQUIRED"|"AUDIENCE_INELIGIBLE"|"PREREQUISITE_MISSING";
type Denial=Readonly<{code:QuizDenialCode}>;
const missing:Denial={code:"PREREQUISITE_MISSING"};
function record(value:unknown):value is Record<string,unknown>{return typeof value==="object"&&value!==null;}

/** Binding check comes before foreign details. These are pure synthetic contract
 * facts only; no method here can authenticate, establish actual role authority
 * or authorize an enabled Quiz runtime. */
export function quizScopeBound(facts:QuizParticipationFacts):boolean {
  const s=facts?.scope;
  const m=facts?.membership;
  if(!s||!m||!isUuid(s.tenantId)||!isUuid(s.membershipId)||!isUuid(s.editionId)||
    typeof s.identitySubjectId!=="string"||!s.identitySubjectId.trim()||
    m.tenantId!==s.tenantId||m.id!==s.membershipId||m.identitySubjectId!==s.identitySubjectId||
    (facts.tenant!==null&&facts.tenant?.id!==s.tenantId)||
    (facts.module!==null&&facts.module?.tenantId!==s.tenantId))return false;
  if(record(facts.edition)&&(facts.edition.tenantId!==s.tenantId||facts.edition.id!==s.editionId))return false;
  if(record(facts.snapshot)&&(facts.snapshot.tenantId!==s.tenantId||facts.snapshot.editionId!==s.editionId))return false;
  return true;
}
export function evaluateQuizParticipation(
  facts:QuizParticipationFacts, mode:"start"|"submit", startedAt?:Date,
):OrderedParticipationDecision<Denial>{
  if(!quizScopeBound(facts))return {allowed:false,denial:{code:"TENANT_SCOPE_NOT_FOUND"}};
  const {tenant,module,membership,edition,snapshot,databaseTime,resourceState}=facts;
  return evaluateOrderedParticipation<Denial>({
    tenant:()=>{
      const status=parseTenantLifecycle(tenant?.status);
      return status!==null&&tenantHasFullFunctionality(status)?null:{code:"TENANT_SUSPENDED"};
    },
    module:()=>module?.module==="quiz"&&module.enabled===true&&isQuizVersion(module.version)?null:{code:"MODULE_DISABLED"},
    resource:()=>{
      if(!edition||!snapshot)return {code:"NOT_FOUND"};
      if(!isQuizEdition(edition)||!isQuizSnapshotForEdition(snapshot,edition)||
        tenant?.timezone!==edition.timezone||resourceState!=="ACTIVE"||!isQuizDate(databaseTime))return {code:"RESOURCE_NOT_ACTIVE"};
      const open=mode==="start"?canStartQuiz(edition,databaseTime):
        mode==="submit"&&quizSubmissionWindow(edition,startedAt,databaseTime)==="OPEN";
      return open?null:{code:"RESOURCE_NOT_ACTIVE"};
    },
    membership:()=>{
      const lifecycle=parseMembershipLifecycle(membership?.lifecycle);
      if(!lifecycle||!membershipDefaultParticipationEligible(lifecycle))return {code:"MEMBERSHIP_STATE_INELIGIBLE"};
      if(lifecycle==="on_leave"&&(membership?.onLeaveReadAllowed!==true||
        (membership.onLeaveParticipation!=="DEFAULT_PERMITTED"&&membership.onLeaveParticipation!=="PERMITTED")))return {code:"MEMBERSHIP_STATE_INELIGIBLE"};
      return null;
    },
    assurance:()=>assuranceAtLeast(parseAssuranceLevel(membership?.assuranceLevel),"L1")?null:{code:"ASSURANCE_REQUIRED"},
    audience:()=>facts.audience==="TENANT_WIDE_ELIGIBLE"?null:facts.audience==="MISMATCH"?{code:"AUDIENCE_INELIGIBLE"}:missing,
    verifiedAttributes:()=>facts.verifiedAttributesReady===true?null:missing,
    prerequisites:()=>facts.prerequisitesReady===true?null:missing,
  },missing);
}
