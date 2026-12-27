import {describe,it,expect} from "vitest";
import {parsePendingMembershipInput,pendingMembershipChoicesMatch,type LocalPendingCatalogue} from "./local-pending-membership-input";
const campus="a0000000-0000-4000-8000-000000000001",division="a0000000-0000-4000-8000-000000000002",programme="a0000000-0000-4000-8000-000000000003",other="a0000000-0000-4000-8000-000000000004";
const catalog:LocalPendingCatalogue={campuses:[{id:campus,label:"Example campus"}],divisions:[{id:division,label:"Example division"}],programmes:[{id:programme,divisionId:division,label:"Example programme",schedules:["day"]}],admissionYears:[2024,2025,2026]};
const input={tenant:"pending-alpha-fixture",campus,division,programme,admissionYear:"2026",schedule:"day"};
describe("strict applicant-provided academic fields, not proof or role",()=>{
 it("requires chosen tenant and campus but optional details stay optional",()=>{
  const blank=parsePendingMembershipInput({...input,division:"",programme:"",admissionYear:"",schedule:""});
  expect(blank).toEqual({tenant:input.tenant,campusId:campus,divisionId:null,programmeId:null,programmeNotListed:false,admissionYear:null,schedule:null});
  expect(pendingMembershipChoicesMatch(blank!,catalog)).toBe(true);
  const full=parsePendingMembershipInput(input);expect(pendingMembershipChoicesMatch(full!,catalog)).toBe(true);
  expect(parsePendingMembershipInput({...input,programme:"not-listed",schedule:""})?.programmeNotListed).toBe(true);
 });
 it("rejects spoofed role/evidence, malformed academic hierarchy and arbitrary schedule",()=>{
  for(const c of [{...input,tenant:""},{...input,campus:""},{...input,division:""},{...input,programme:"random"},{...input,schedule:"weekend"},{...input,programme:"not-listed",schedule:"day"},{...input,admissionYear:"26"},{...input,assurance:"L2"},{...input,evidence:"ready"}])expect(parsePendingMembershipInput(c)).toBeNull();
 });
 it("checks actual scoped active catalogue, not syntax alone; no arbitrary programme affiliation",()=>{
  for(const c of [{...input,campus:other},{...input,division:other},{...input,programme:other},{...input,schedule:"evening"},{...input,admissionYear:"2023"}]){
   const parsed=parsePendingMembershipInput(c);expect(parsed).not.toBeNull();expect(pendingMembershipChoicesMatch(parsed!,catalog)).toBe(false);
  }
 });
});
