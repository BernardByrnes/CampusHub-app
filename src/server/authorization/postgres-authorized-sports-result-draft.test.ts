import { describe, expect, it, vi, beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const auth=vi.hoisted(()=>({lockCurrentMfaSessionInTransaction:vi.fn()}));
vi.mock("@/server/auth/auth",()=>auth);
vi.mock("@/server/db/client",()=>({db:{},pool:{}}));

import { CAPABILITIES } from "@/domain/authorization/capability";
import type { CapabilityAuthorizationRequest } from "@/domain/authorization/capability-authorization";
import { parseResultDraftCommand } from "@/domain/sports/results";
import { fixtures, guildTerms, memberships, results, roleGrants, tenants, tenantModuleStates } from "@/server/db/schema";
import { prepareResultDraftInTransaction } from "@/server/repositories/result-repository";
import { PostgresPrivilegedMutationAuthority } from "./postgres-privileged-mutation-authority";
import { PostgresAuthorizedResultDraftExecutor } from "./postgres-authorized-sports";

const uuid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const tenantId=uuid(1),membershipId=uuid(2),fixtureId=uuid(3),resultId=uuid(4),foreign=uuid(5),termId=uuid(6);
const older=new Date("2026-12-23T09:00:00Z"),now=new Date("2026-12-25T09:00:00Z"),expires=new Date("2026-12-25T09:05:00Z");
const mfa={identitySubjectId:"synthetic-member",sessionId:"synthetic-session"};
const request:CapabilityAuthorizationRequest={actor:{tenantId,membershipId,identitySubjectId:mfa.identitySubjectId},
 context:{tenantStatus:"active",membershipStatus:"verified",assuranceLevel:"L2"},capability:CAPABILITIES.SPORT_MANAGE,scope:{tenantId,module:"sports",resource:"result"}};
const create={kind:"create" as const,fixtureId,homeScore:0,awayScore:0};
const edit={kind:"edit" as const,resultId,expectedVersion:2,homeScore:3,awayScore:2};
const draft={id:resultId,tenantId,fixtureId,lifecycle:"draft" as const,draftHomeScore:3,draftAwayScore:2,currentRevisionNumber:null,version:2,createdAt:older,updatedAt:older};
const denied={outcome:"DENIED",code:"PERMISSION_DENIED"};
const compile=(expr:unknown)=>new PgDialect().sqlToQuery(expr as never);
type Options={existing?:Record<string,unknown>|null; reference?:Record<string,unknown>|null; fixture?:Record<string,unknown>|null; module?:boolean|null; roleSafe?:boolean; grantExpires?:Date; termEnds?:Date; expiryAfterFixture?:boolean; auditFail?:boolean; wrongAudit?:boolean; wrongWrite?:boolean; duplicateRows?:boolean};
function harness(options:Options={}){
 let current=Object.hasOwn(options,"existing")?options.existing:null;
 let clock=now;
 const trace:string[]=[],predicates:{table:unknown;sql:string;params:unknown[]}[]=[],locks:{table:unknown;strength:string}[]=[],queries:string[]=[];
 let pendingWrites=0,rolledBack=false;
 const state=()=>({current,pendingWrites,rolledBack});
 const tx={
  select:vi.fn((projection?:Record<string,unknown>)=>({from:(table:unknown)=>{
    const read=()=>{
      if(table===tenants)return [{id:tenantId,status:"active"}];
      if(table===tenantModuleStates)return options.module===null?[]:[{tenantId,module:"sports",enabled:options.module!==false,version:1}];
      if(table===memberships)return [{id:membershipId,tenantId,identitySubjectId:mfa.identitySubjectId,lifecycle:"verified"}];
      if(table===guildTerms)return [{id:termId,tenantId,status:"active",startsAt:older,endsAt:options.termEnds||expires}];
      if(table===roleGrants)return [{tenantId,guildTermId:termId,membershipId,capability:CAPABILITIES.SPORT_MANAGE,moduleScope:"sports",revokedAt:null,expiresAt:options.grantExpires||options.termEnds||expires}];
      if(table===fixtures){
        trace.push("fixture");if(options.expiryAfterFixture)clock=expires;
        return Object.hasOwn(options,"fixture")?(options.fixture?[options.fixture]:[]):[{id:fixtureId,tenantId,state:"completed"}];
      }
      if(table===results){
        trace.push("result");
        if(projection&&Object.keys(projection).length===1&&"fixtureId" in projection){
          const reference=Object.hasOwn(options,"reference")?options.reference:current;
          return reference?[{fixtureId:reference.fixtureId}]:[];
        }
        return current?[current]:[];
      }
      throw new Error("Unexpected table");
    };
    const q={where:(expr:unknown)=>{const c=compile(expr);predicates.push({table,...c});return q},
      for:(strength:string)=>{locks.push({table,strength});return q},orderBy:()=>q,limit:async()=>read(),
      then:(resolve:(r:unknown)=>void)=>resolve(read())};
    return q;
  }})),
  execute:vi.fn(async(expr:unknown)=>{const c=compile(expr);queries.push(c.sql);if(c.sql.includes("clock_timestamp()")){trace.push("clock");return {rows:[{database_time:clock}]}}return {rows:[{allowed:options.roleSafe!==false}]} }),
  insert:vi.fn(()=>({values:(values:Record<string,unknown>)=>({returning:async()=>{
    trace.push("write");pendingWrites++;
    current={id:resultId,...values,...(options.wrongWrite?{tenantId:foreign}:{})};
    return options.duplicateRows?[current,current]:[current];
  }})})),
  update:vi.fn(()=>({set:(values:Record<string,unknown>)=>({where:(expr:unknown)=>{
    const c=compile(expr);predicates.push({table:results,...c});return {returning:async()=>{
      trace.push("write");pendingWrites++;
      current={...current,...values,...(options.wrongWrite?{fixtureId:foreign}:{})};return [current]
    }}
  }})})),
 };
 const database={transaction:vi.fn(async(fn:(t:typeof tx)=>Promise<unknown>)=>{
   const before=current;let completed=false;try{const r=await fn(tx);completed=true;return r}finally{if(!completed){current=before;pendingWrites=0;rolledBack=true;trace.push("rollback")}}
 })};
 const audit={appendResultMutationInTransaction:vi.fn(async(_t:unknown,input:Record<string,unknown>)=>{
   trace.push("audit");if(options.auditFail)throw Error("synthetic audit failure");
   return {id:uuid(8),resourceType:"result",...input,...(options.wrongAudit?{actorMembershipId:foreign}:{})};
 })};
 return {tx,database,audit,trace,predicates,locks,queries,state,get executor(){return new PostgresAuthorizedResultDraftExecutor(database as never,audit as never)}};
}
beforeEach(()=>{auth.lockCurrentMfaSessionInTransaction.mockReset();auth.lockCurrentMfaSessionInTransaction.mockResolvedValue(true)});

describe("unexposed Sports Result draft exact authority (synthetic transactions)",()=>{
 it("closed draft command shape, integer score and version bounds, no caller authority fields",()=>{
  expect(parseResultDraftCommand(create)).toEqual(create);
  expect(parseResultDraftCommand(edit)).toEqual(edit);
  for(const input of [{...create,tenantId},{...create,homeScore:-1},{...create,awayScore:1.5},{...create,awayScore:2147483648},{...edit,expectedVersion:2147483647},{...edit,expectedVersion:0},{...edit,kind:"publish"},null])expect(parseResultDraftCommand(input)).toBeNull();
 });
 it("PMAFB hard sport.manage sports/result mandatory proof before any lock",async()=>{
  const h=harness(),authority=new PostgresPrivilegedMutationAuthority();
  const options={request,capability:CAPABILITIES.SPORT_MANAGE,moduleScope:"sports" as const,resource:"result",prepareResource:vi.fn(async()=>true as const),guardedMutation:vi.fn()};
  expect(await authority.run(h.tx as never,options)).toEqual({ok:false,code:"PERMISSION_DENIED"});
  expect(await authority.run(h.tx as never,{...options,request:{...request,scope:{...request.scope,resource:"fixture"}},resource:"fixture",mfaSessionReference:mfa})).toEqual({ok:false,code:"PERMISSION_DENIED"});
  expect(await authority.run(h.tx as never,{...options,request:{...request,scope:{...request.scope,module:"publication"}},moduleScope:"publication",mfaSessionReference:mfa})).toEqual({ok:false,code:"PERMISSION_DENIED"});
  expect(h.tx.select).not.toHaveBeenCalled();expect(options.prepareResource).not.toHaveBeenCalled();
 });
 it("rejects foreign/missing actor, wrong scope/capability, malformed or mismatched MFA before transaction",async()=>{
  const h=harness();
  expect(await h.executor.saveDraft(request,foreign,create,mfa)).toEqual(denied);
  expect(await h.executor.saveDraft({...request,actor:{...request.actor,membershipId:undefined}},tenantId,create,mfa)).toEqual(denied);
  expect(await h.executor.saveDraft({...request,scope:{...request.scope,tenantId:foreign}},tenantId,create,mfa)).toEqual(denied);
  expect(await h.executor.saveDraft({...request,scope:{...request.scope,resource:"fixture"}},tenantId,create,mfa)).toEqual(denied);
  expect(await h.executor.saveDraft({...request,capability:CAPABILITIES.OPPORTUNITY_MANAGE},tenantId,create,mfa)).toEqual(denied);
  expect(await h.executor.saveDraft(request,tenantId,create,undefined)).toEqual(denied);
  expect(await h.executor.saveDraft(request,tenantId,create,{...mfa,identitySubjectId:"other"})).toEqual(denied);
  expect(await h.executor.saveDraft(request,tenantId,{...create,actor:request.actor},mfa)).toEqual({outcome:"DENIED",code:"NOT_READY"});
  expect(h.database.transaction).not.toHaveBeenCalled();
 });
 it("create zero draw locks Tenant/module/Membership then Fixture/Result before last fresh DB clock and exact A6",async()=>{
  const h=harness();
  const saved=await h.executor.saveDraft(request,tenantId,create,mfa);expect(saved).toMatchObject({outcome:"SAVED",result:{tenantId,fixtureId,lifecycle:"draft",draftHomeScore:0,draftAwayScore:0,version:1,createdAt:now,updatedAt:now}});
  expect(h.locks.slice(0,5).map(x=>x.table)).toEqual([tenants,tenantModuleStates,memberships,guildTerms,roleGrants]);
  expect(h.locks.filter(x=>x.table===fixtures||x.table===results)).toEqual([{table:fixtures,strength:"update"},{table:results,strength:"update"}]);
  expect(h.trace.lastIndexOf("clock")).toBeGreaterThan(h.trace.lastIndexOf("result"));expect(h.trace.lastIndexOf("clock")).toBeLessThan(h.trace.indexOf("write"));
  expect(h.audit.appendResultMutationInTransaction).toHaveBeenCalledWith(h.tx,{tenantId,actorMembershipId:membershipId,resourceId:resultId,resourceVersion:1,occurredAt:now,eventType:"result.draft_created",eventFacts:{action:"draft_created",lifecycle:"draft",version:1,fixtureId,revisionNumber:null,homeScore:0,awayScore:0,correctionReason:null}});
  expect(auth.lockCurrentMfaSessionInTransaction).toHaveBeenCalledWith(h.tx,mfa);
  expect(h.queries.some(q=>q.includes("current_user = session_user")&&q.includes("has_any_column_privilege")&&q.includes("audit_events"))).toBe(true);
 });
 it.each([false,null])("missing/disabled sports module %p denies before resources",async(module)=>{
  const h=harness({module});expect(await h.executor.saveDraft(request,tenantId,create,mfa)).toEqual(denied);
  expect(h.trace).not.toContain("fixture");expect(h.tx.insert).not.toHaveBeenCalled();
 });
 it("current-session MFA denied initially or at final check, no mutation/audit",async()=>{
  for(const results of [[false],[true,true,false]]){
   auth.lockCurrentMfaSessionInTransaction.mockReset();for(const value of results)auth.lockCurrentMfaSessionInTransaction.mockResolvedValueOnce(value);
   const h=harness();expect(await h.executor.saveDraft(request,tenantId,create,mfa)).toEqual(denied);
   expect(h.tx.insert).not.toHaveBeenCalled();expect(h.audit.appendResultMutationInTransaction).not.toHaveBeenCalled();
  }
 });
 it("fresh grant/term expiry after Fixture lock denies before write",async()=>{
  for(const o of [{grantExpires:expires,termEnds:new Date(expires.getTime()+60_000)},{grantExpires:expires,termEnds:expires}]){
   const h=harness({...o,expiryAfterFixture:true});
   expect(await h.executor.saveDraft(request,tenantId,create,mfa)).toEqual(denied);expect(h.trace).toContain("fixture");expect(h.tx.insert).not.toHaveBeenCalled();expect(h.audit.appendResultMutationInTransaction).not.toHaveBeenCalled();
  }
 });
 it("real audit verifier denial is not replaced by a caller injection",async()=>{
  const h=harness({roleSafe:false});expect(await h.executor.saveDraft(request,tenantId,create,mfa)).toEqual({outcome:"DENIED",code:"PERSISTENCE_FAILED"});
  expect(h.trace).not.toContain("write");expect(h.audit.appendResultMutationInTransaction).not.toHaveBeenCalled();
 });
 it("same-score exact version increments once and existing draft_changed audit; WHERE binds tenant/result/fixture/lifecycle/version",async()=>{
  const h=harness({existing:draft});expect(await h.executor.saveDraft(request,tenantId,edit,mfa)).toMatchObject({outcome:"SAVED",result:{id:resultId,version:3,updatedAt:now,createdAt:older,draftHomeScore:3,draftAwayScore:2}});
  const pred=h.predicates.at(-1)!;expect(pred.params).toEqual([tenantId,resultId,fixtureId,"draft",2]);
  expect(h.audit.appendResultMutationInTransaction).toHaveBeenCalledWith(h.tx,expect.objectContaining({eventType:"result.draft_changed",resourceVersion:3}));
 });
 it("stale, wrong rebound fixture, published, noncompleted and duplicate draft deny without write",async()=>{
  for(const [options,command,code] of [
    [{existing:{...draft,version:3}},edit,"VERSION_CONFLICT"],
    [{existing:{...draft,fixtureId:foreign},reference:{fixtureId}},edit,"NOT_FOUND"],
    [{existing:{...draft,tenantId:foreign}},edit,"NOT_FOUND"],
    [{existing:{...draft,lifecycle:"published",draftHomeScore:null,draftAwayScore:null,currentRevisionNumber:1}},edit,"INVALID_STATE"],
    [{fixture:{id:fixtureId,tenantId,state:"scheduled"}},create,"NOT_READY"],
    [{fixture:{id:fixtureId,tenantId:foreign,state:"completed"}},create,"NOT_FOUND"],
    [{existing:draft},create,"INVALID_STATE"],
  ] as const){
   const h=harness(options);expect(await h.executor.saveDraft(request,tenantId,command,mfa)).toEqual({outcome:"DENIED",code});
   expect(h.tx.insert).not.toHaveBeenCalled();expect(h.tx.update).not.toHaveBeenCalled();expect(h.audit.appendResultMutationInTransaction).not.toHaveBeenCalled();
  }
 });
 it("prepare does not write, locked plan one-shot and transaction-bound",async()=>{
  const h=harness();const p=await prepareResultDraftInTransaction(h.tx as never,tenantId,create);
  expect(p.ok).toBe(true);expect(h.tx.insert).not.toHaveBeenCalled();if(!p.ok)throw Error("prepare failed");
  expect(await p.write(h.tx as never,now)).toMatchObject({id:resultId,version:1});
  await expect(p.write(h.tx as never,now)).rejects.toThrow();
  const second=harness(),q=await prepareResultDraftInTransaction(second.tx as never,tenantId,create);if(!q.ok)throw Error("prepare failed");
  await expect(q.write(h.tx as never,now)).rejects.toThrow();expect(second.tx.insert).not.toHaveBeenCalled();
 });
 it("malformed returned row, duplicate return and audit error or mismatched actor roll back",async()=>{
  for(const option of [{wrongWrite:true},{duplicateRows:true},{auditFail:true},{wrongAudit:true}]){
   const h=harness(option);expect(await h.executor.saveDraft(request,tenantId,create,mfa)).toEqual({outcome:"DENIED",code:"PERSISTENCE_FAILED"});
   expect(h.state()).toMatchObject({current:null,pendingWrites:0,rolledBack:true});expect(h.trace).toContain("rollback");
  }
 });
});
