import {describe,expect,it,vi} from "vitest";
import {AUDIT_EVENT_TYPES,AUDIT_RESOURCE_TYPES,normalizeAuditIntegrityEnvelope,canonicalizeAuditIntegrityEnvelope} from "@/domain/audit/audit-event";
import {CAPABILITIES,CAPABILITY_VALUES,parseCapability} from "@/domain/authorization/capability-vocabulary";
import {isRoleGrant} from "@/domain/governance/role-grant";
import {PostgresPrivilegedMutationAuthority} from "@/server/authorization/postgres-privileged-mutation-authority";
import {PostgresCapabilityAuthorizer} from "@/server/authorization/postgres-capability-authorizer";
const id=(n:number)=>"10000000-0000-4000-8000-"+String(n).padStart(12,"0");
const envelope={integrityFormatVersion:1,eventContractVersion:1,tenantId:id(1),sequence:1,eventId:id(2),actorMembershipId:id(3),
 resourceId:id(4),occurredAt:"2026-12-25T12:00:00.000Z",previousHash:"0".repeat(64),keyVersion:1};
const cases=[
 {eventType:"sponsor.created",resourceType:"sponsor",resourceVersion:1,eventFacts:{action:"created",version:1}},
 {eventType:"sponsor.changed",resourceType:"sponsor",resourceVersion:2,eventFacts:{action:"changed",version:2}},
 {eventType:"placement.draft_created",resourceType:"placement",resourceVersion:1,eventFacts:{action:"draft_created",lifecycle:"draft",version:1}},
 {eventType:"placement.draft_changed",resourceType:"placement",resourceVersion:2,eventFacts:{action:"draft_changed",lifecycle:"draft",version:2}},
 {eventType:"placement.approved",resourceType:"placement",resourceVersion:2,eventFacts:{action:"approved",lifecycle:"approved",version:2,approvalDraftVersion:1,policyVersion:"local-review_1.0",complianceAffirmed:true}},
 {eventType:"placement.suspended",resourceType:"placement",resourceVersion:3,eventFacts:{action:"suspended",lifecycle:"suspended",version:3,approvedVersion:2}},
];
const capabilities=["sponsor.manage","sponsor.placement_create","sponsor.placement_approve","sponsor.placement_suspend"];
describe("inactive FG14 review overlay exact closed facts and dormant authority",()=>{
 it.each(cases)("valid exact contract $eventType",value=>{
   const full={...envelope,...value};expect(normalizeAuditIntegrityEnvelope(full)).toEqual(full);
   expect(canonicalizeAuditIntegrityEnvelope(full)).toBe(canonicalizeAuditIntegrityEnvelope({...full,eventFacts:Object.fromEntries(Object.entries(value.eventFacts).reverse())}));
   expect(AUDIT_EVENT_TYPES).toContain(value.eventType);expect(AUDIT_RESOURCE_TYPES).toContain(value.resourceType);
 });
 for(const c of cases){
   it.each([{resourceType:"event"},{resourceType:c.resourceType==="sponsor"?"placement":"sponsor"},{resourceVersion:0},{resourceVersion:null},{resourceVersion:2.5},{resourceVersion:2147483648},
      {eventFacts:{...c.eventFacts,version:String(c.resourceVersion)}},{eventFacts:{...c.eventFacts,version:c.resourceVersion+1}},
      {eventFacts:{...c.eventFacts,action:"unknown"}},{eventFacts:{...c.eventFacts,privateUrl:"canary"}},{eventFacts:null},{eventFacts:{}}])
      ("rejects "+c.eventType+" bad envelope/facts %j",patch=>expect(normalizeAuditIntegrityEnvelope({...envelope,...c,...patch})).toBeNull());
 }
 it.each([{approvalDraftVersion:0},{approvalDraftVersion:"1"},{lifecycle:"draft"},{policyVersion:""},{policyVersion:"has space"},{policyVersion:"x".repeat(129)},{policyVersion:9},{complianceAffirmed:false},{complianceAffirmed:"true"},{complianceAffirmed:null}])
   ("approval rejects policy/lineage/affirmation %j",patch=>expect(normalizeAuditIntegrityEnvelope({...envelope,...cases[4],eventFacts:{...cases[4].eventFacts,...patch}})).toBeNull());
 it("approval reserves last version, suspension allows exact final version",()=>{
   const a=cases[4],s=cases[5],m=2147483647;
   expect(normalizeAuditIntegrityEnvelope({...envelope,...a,resourceVersion:m-1,eventFacts:{...a.eventFacts,version:m-1,approvalDraftVersion:m-2}})).not.toBeNull();
   expect(normalizeAuditIntegrityEnvelope({...envelope,...a,resourceVersion:m,eventFacts:{...a.eventFacts,version:m,approvalDraftVersion:m-1}})).toBeNull();
   expect(normalizeAuditIntegrityEnvelope({...envelope,...s,resourceVersion:m,eventFacts:{...s.eventFacts,version:m,approvedVersion:m-1}})).not.toBeNull();
   expect(normalizeAuditIntegrityEnvelope({...envelope,...s,resourceVersion:2,eventFacts:{...s.eventFacts,version:2,approvedVersion:1}})).toBeNull();
 });
 it("never treats Sponsorship as a new event writer or legacy facts",()=>{
   expect(normalizeAuditIntegrityEnvelope({...envelope,...cases[0],eventType:"event.created"})).toBeNull();
   expect(normalizeAuditIntegrityEnvelope({...envelope,...cases[5],eventType:"placement.resumed"})).toBeNull();
 });
 it("four dormant capabilities appended only, scoped role and module",()=>{
   expect(CAPABILITY_VALUES.slice(-4)).toEqual(capabilities);
   for(const capability of capabilities){
     expect(parseCapability(capability)).toBe(capability);
     const grant={id:id(5),tenantId:id(1),guildTermId:id(6),membershipId:id(3),role:"guild_administrator",capability,moduleScope:"sponsorship",
       createdAt:new Date("2026-01-01"),updatedAt:new Date("2026-01-01"),expiresAt:new Date("2027-01-01"),revokedAt:null};
     expect(isRoleGrant(grant)).toBe(true);expect(isRoleGrant({...grant,role:"publisher"})).toBe(false);expect(isRoleGrant({...grant,moduleScope:"publication"})).toBe(false);
     expect(isRoleGrant({...grant,capability:CAPABILITIES.PUBLICATION_CREATE,moduleScope:"publication",role:"publisher"})).toBe(true);
   }
 });
 it.each(capabilities)("dormant request %s denied before ANY DB/authority/prepare/writer call",async capability=>{
   const touched=vi.fn(()=>{throw Error("unexpected lookup")}),db=new Proxy({}, {get:touched}),dependencies=new Proxy({}, {get:touched});
   const request={actor:{tenantId:id(1),membershipId:id(3),identitySubjectId:"synthetic"},context:{tenantStatus:"active",membershipStatus:"verified",assuranceLevel:"L2"},
     scope:{tenantId:id(1),module:"sponsorship",resource:capability==="sponsor.manage"?"sponsor":"placement"},capability};
   expect(await new PostgresCapabilityAuthorizer(dependencies as never).authorize(request as never)).toEqual({allowed:false});
   expect(await new PostgresPrivilegedMutationAuthority().run(db as never,{request,capability,moduleScope:"sponsorship",resource:request.scope.resource,
     prepareResource:touched,guardedMutation:touched} as never)).toEqual({ok:false,code:"PERMISSION_DENIED"});
   expect(touched).not.toHaveBeenCalled();
 });
});
