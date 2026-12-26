import type { ProfileFieldProvenance } from "./membership-audience-vocabulary";
import { ASSURANCE_LEVEL_LABELS,type AssuranceLevel } from "@/domain/authorization/assurance-level";

const provenance:Readonly<Record<ProfileFieldProvenance,string>>={
  institution_verified:"Confirmed by your university",
  roster_derived:"From the university roster",
  self_declared:"You supplied this",
  optional:"Not provided",
};
const description:Readonly<Record<AssuranceLevel,string>>={
  L0:"Registered; no affiliation evidence established.",
  L1:"Affiliation is not proof of student identity.",
  L2:"Roster matching alone is not proof of student identity.",
  L3:"Strong institutional proof has been recorded.",
};
export function profileProvenanceText(value:ProfileFieldProvenance):string{return provenance[value]}
export function profileAssuranceText(value:AssuranceLevel){return {label:ASSURANCE_LEVEL_LABELS[value],description:description[value]}}
