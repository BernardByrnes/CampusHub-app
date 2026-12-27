import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const auth=vi.hoisted(()=>({lockCurrentMfaSessionInTransaction:vi.fn()}));
vi.mock("@/server/auth/auth",()=>auth);
vi.mock("@/server/db/client",()=>({db:{},pool:{}}));
import { CAPABILITIES } from "@/domain/authorization/capability";
import type { CapabilityAuthorizationRequest } from "@/domain/authorization/capability-authorization";
import { tenants,tenantModuleStates,memberships,guildTerms,roleGrants } from "@/server/db/schema";
import { PostgresCapabilityAuthorizer } from "./postgres-capability-authorizer";
import { PostgresPrivilegedMutationAuthority } from "./postgres-privileged-mutation-authority";
import { normalizePublicationRevisionAuditEventFacts,normalizeAuditIntegrityEnvelope } from "@/domain/audit/audit-event";
const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const run="0123456789abcdef",tenantId=id(1),member=id(2),subject=id(3),term=id(7);
const uri="postgresql://campushub_publication_"+run+":"+"a".repeat(64)+"@127.0.0.1:49123/campushub_publication_"+run+"_auth_test";
const env={NODE_ENV:"development",CAMPUSHUB_LOCAL_PUBLICATION:"1",CAMPUSHUB_LOCAL_PUBLICATION_CORRECTION:"1",CAMPUSHUB_LOCAL_PUBLICATION_RETRACTION:"1",CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_TEST_INTEGRATION:"1",CAMPUSHUB_AUTH_URL:"http://127.0.0.1:41234",DATABASE_URL:uri,CAMPUSHUB_AUTH_TEST_DATABASE_URL:uri,DATABASE_MIGRATION_URL:uri,CAMPUSHUB_LOCAL_PUBLICATION_AUDIT_KEY:"b".repeat(64),CAMPUSHUB_LOCAL_PUBLICATION_PLAN:JSON.stringify([{tenantSlug:"publication-alpha-"+run,tenantId,publisherId:subject,publisherMembershipId:member},{tenantSlug:"publication-beta-"+run,tenantId:id(4),publisherId:id(5),publisherMembershipId:id(6)}])};
const now=new Date("2026-12-27T04:00:00Z"),start=new Date("2026-12-26T04:00:00Z"),expiry=new Date("2026-12-28T04:00:00Z");
const actor={tenantId,membershipId:member,identitySubjectId:subject},mfa={identitySubjectId:subject,sessionId:"synthetic-retract-session"};
const request:CapabilityAuthorizationRequest={actor,context:{tenantStatus:"active",membershipStatus:"verified",assuranceLevel:"L2"},capability:CAPABILITIES.PUBLICATION_RETRACT,scope:{tenantId,module:"publication",resource:"publication"}};
const tenant={id:tenantId,status:"active"},membership={id:member,tenantId,lifecycle:"verified",identitySubjectId:subject},guild={id:term,tenantId,status:"active",startsAt:start,endsAt:expiry};
const grant={id:id(8),tenantId,guildTermId:term,membershipId:member,role:"publisher",capability:CAPABILITIES.PUBLICATION_RETRACT,moduleScope:"publication",expiresAt:expiry,revokedAt:null};
function mockPreflight(override:Partial<typeof grant>={}){
 const deps={tenants:{findTenantById:vi.fn(async()=>tenant)},memberships:{findMembershipByIdForTenant:vi.fn(async()=>membership)},guildTerms:{findActiveGuildTermForTenant:vi.fn(async()=>guild)},roleGrants:{findCapabilityGrantForTenant:vi.fn(async()=>({...grant,...override}))},clock:{now:()=>now}};
 return {deps,authorizer:new PostgresCapabilityAuthorizer(deps as never)};
}
function transaction(opts:{module?:boolean|null;grantRole?:string;finalRole?:string;duplicateGrant?:boolean;duplicateTerm?:boolean;expireAfterResource?:boolean}={}){
 let clock=now,grantCalls=0;const locks:unknown[]=[];
 const tx={select:vi.fn(()=>({from:(table:unknown)=>{
   const read=()=>{
    if(table===tenants)return [tenant];if(table===tenantModuleStates)return opts.module===null?[]:[{tenantId,module:"publication",enabled:opts.module!==false,version:1}];
    if(table===memberships)return [membership];if(table===guildTerms)return opts.duplicateTerm?[guild,{...guild,id:id(9)}]:[guild];
    if(table===roleGrants){grantCalls++;const current={...grant,role:grantCalls>1?(opts.finalRole??opts.grantRole??"publisher"):(opts.grantRole??"publisher")};return opts.duplicateGrant?[current,{...current,id:id(9)}]:[current];}
    throw Error("Unexpected authority table");
   };
   const q={where:()=>q,for:()=>{locks.push(table);return q},orderBy:()=>q,limit:async()=>read(),then:(r:(v:unknown)=>void)=>r(read())};return q;
 }})),execute:vi.fn(async()=>({rows:[{database_time:clock}]}))};
 const prepareResource=vi.fn(async()=>{if(opts.expireAfterResource)clock=expiry;return true as const}),guardedMutation=vi.fn(async()=>true);
 const input={request,capability:CAPABILITIES.PUBLICATION_RETRACT,moduleScope:"publication" as const,resource:"publication",mfaSessionReference:mfa,prepareResource,guardedMutation};
 return {tx,locks,input,prepareResource,guardedMutation};
}
beforeEach(()=>{for(const [k,v] of Object.entries(env))vi.stubEnv(k,v);auth.lockCurrentMfaSessionInTransaction.mockReset();auth.lockCurrentMfaSessionInTransaction.mockResolvedValue(true)});
afterEach(()=>vi.unstubAllEnvs());
describe("exact fictional local publication retraction canonical authority",()=>{
 it("unconfigured or production retraction denies before all reads",async()=>{
   for(const mode of ["0","1"]){vi.stubEnv("CAMPUSHUB_LOCAL_PUBLICATION_RETRACTION",mode);vi.stubEnv("NODE_ENV",mode==="0"?"development":"production");
     const h=mockPreflight(),t=transaction();expect(await h.authorizer.authorize(request)).toEqual({allowed:false});expect(h.deps.tenants.findTenantById).not.toHaveBeenCalled();
     expect(await new PostgresPrivilegedMutationAuthority().run(t.tx as never,t.input)).toEqual({ok:false,code:"PERMISSION_DENIED"});expect(t.tx.select).not.toHaveBeenCalled();expect(t.guardedMutation).not.toHaveBeenCalled();}
 });
 it("only exact configured actor with matching current publisher retraction grant passes preflight",async()=>{
   const h=mockPreflight();expect(await h.authorizer.authorize(request)).toEqual({allowed:true});
   for(const invalid of [{...request,actor:{...actor,identitySubjectId:id(99)}},{...request,scope:{...request.scope,resource:undefined}},{...request,actor:{...actor,tenantId:id(4)}}]){
     expect(await h.authorizer.authorize(invalid)).toEqual({allowed:false});}
   for(const bad of [{role:"guild_administrator"},{capability:"publication.edit"},{revokedAt:now}]){
     expect(await mockPreflight(bad as never).authorizer.authorize(request)).toEqual({allowed:false});}
 });
 it("retraction enters existing mandatory exact MFA, publication and module locks",async()=>{
   const h=transaction(),authority=new PostgresPrivilegedMutationAuthority();
   expect(await authority.run(h.tx as never,{...h.input,mfaSessionReference:undefined})).toEqual({ok:false,code:"PERMISSION_DENIED"});expect(h.tx.select).not.toHaveBeenCalled();
   expect(await authority.run(h.tx as never,h.input)).toMatchObject({ok:true,value:true});
   expect(h.locks.slice(0,5)).toEqual([tenants,tenantModuleStates,memberships,guildTerms,roleGrants]);expect(auth.lockCurrentMfaSessionInTransaction).toHaveBeenCalledTimes(3);
   expect(h.guardedMutation).toHaveBeenCalledTimes(1);
 });
 it("rejects missing/disabled module, wrong role on either locked pass, duplicate grants/terms and expired current authority",async()=>{
   for(const opts of [{module:false},{module:null},{grantRole:"guild_administrator"},{finalRole:"guild_administrator"},{duplicateGrant:true},{duplicateTerm:true},{expireAfterResource:true}]){
     const h=transaction(opts);expect(await new PostgresPrivilegedMutationAuthority().run(h.tx as never,h.input)).toEqual({ok:false,code:"PERMISSION_DENIED"});expect(h.guardedMutation).not.toHaveBeenCalled();}
   auth.lockCurrentMfaSessionInTransaction.mockReset();auth.lockCurrentMfaSessionInTransaction.mockResolvedValueOnce(true).mockResolvedValueOnce(true).mockResolvedValueOnce(false);
   const h=transaction();expect(await new PostgresPrivilegedMutationAuthority().run(h.tx as never,h.input)).toEqual({ok:false,code:"PERMISSION_DENIED"});expect(h.guardedMutation).not.toHaveBeenCalled();
 });
 it("admits only typed archived retraction A6 facts, never content or mismatched versions",()=>{
   const facts={previousVersion:4,newVersion:5,lifecycle:"archived"},type="publication.retracted" as never;
   expect(normalizePublicationRevisionAuditEventFacts(facts,type,5)).toEqual(facts);
   expect(normalizePublicationRevisionAuditEventFacts({...facts,lifecycle:"published"},type,5)).toBeNull();
   expect(normalizePublicationRevisionAuditEventFacts({...facts,reason:"fictional"},type,5)).toBeNull();
   expect(normalizePublicationRevisionAuditEventFacts({...facts,previousVersion:2},type,5)).toBeNull();
   expect(normalizeAuditIntegrityEnvelope({integrityFormatVersion:1,eventContractVersion:1,tenantId,sequence:3,eventId:id(20),eventType:type,actorMembershipId:member,resourceType:"publication",resourceId:id(21),resourceVersion:5,occurredAt:"2026-12-27T04:00:00.000Z",eventFacts:facts,previousHash:"a".repeat(64),keyVersion:1})?.eventFacts).toEqual(facts);
 });
});
