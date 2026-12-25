import { describe, expect, it, vi, beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const auth = vi.hoisted(() => ({ lockCurrentMfaSessionInTransaction: vi.fn() }));
vi.mock("@/server/auth/auth", () => auth);
vi.mock("@/server/db/client", () => ({ db: {}, pool: {} }));

import { CAPABILITIES } from "@/domain/authorization/capability";
import type { CapabilityAuthorizationRequest } from "@/domain/authorization/capability-authorization";
import { tenants, tenantModuleStates, memberships, guildTerms, roleGrants } from "@/server/db/schema";
import { PostgresPrivilegedMutationAuthority } from "./postgres-privileged-mutation-authority";
import { PostgresAuthorizedEventManagementExecutor } from "./postgres-authorized-events";

const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const tenantId=id(1), membershipId=id(2), campusId=id(3), eventId=id(4), other=id(5), termId=id(6);
const now=new Date("2026-12-25T09:00:00Z"), older=new Date("2026-12-23T09:00:00Z"), expires=new Date("2026-12-25T09:05:00Z");
const mfa={identitySubjectId:"synthetic-event-owner",sessionId:"synthetic-exact-session"};
const base:CapabilityAuthorizationRequest={actor:{tenantId,membershipId,identitySubjectId:mfa.identitySubjectId},
  context:{tenantStatus:"active",membershipStatus:"verified",assuranceLevel:"L2"},capability:CAPABILITIES.EVENT_MANAGE,scope:{tenantId,module:"event",resource:"event"}};
const request={...base,mfaSessionReference:mfa};
const input={title:"Campus orientation",description:"Synthetic details",venue:"Hall",startsAt:new Date("2027-01-02T09:00:00Z"),
  endsAt:null,campusId,organiserId:null,visibility:"MEMBERS" as const,audienceMode:"entire_tenant" as const,rsvpEnabled:false,audience:{mode:"entire_tenant",groups:[]}};
const denied={ok:false,error:"PERMISSION_DENIED"};
type Options={module?:boolean|null;roleSafe?:boolean;expiryAfterResource?:boolean;noChange?:boolean;conflict?:boolean;wrongResource?:boolean;wrongAudit?:boolean;auditFail?:boolean};
function harness(options:Options={}){
  let clock=now;let pending=0,rolledBack=false;
  const trace:string[]=[],locks:unknown[]=[],queries:string[]=[];
  const tx={
    select:vi.fn(()=>({from:(table:unknown)=>{
      const read=()=>{
        if(table===tenants)return [{id:tenantId,status:"active"}];
        if(table===tenantModuleStates)return options.module===null?[]:[{tenantId,module:"event",enabled:options.module!==false,version:1}];
        if(table===memberships)return [{id:membershipId,tenantId,identitySubjectId:mfa.identitySubjectId,lifecycle:"verified",assuranceLevel:"L2"}];
        if(table===guildTerms)return [{id:termId,tenantId,status:"active",startsAt:older,endsAt:expires}];
        if(table===roleGrants)return [{tenantId,guildTermId:termId,membershipId,capability:CAPABILITIES.EVENT_MANAGE,moduleScope:"event",revokedAt:null,expiresAt:expires}];
        throw Error("Unexpected authority table");
      };
      const q={where:()=>q,for:()=>{locks.push(table);return q},orderBy:()=>q,limit:async()=>read(),then:(resolve:(r:unknown)=>void)=>resolve(read())};return q;
    }})),
    execute:vi.fn(async(expr:unknown)=>{
      const sql=new PgDialect().sqlToQuery(expr as never).sql;queries.push(sql);
      if(sql.includes("clock_timestamp()")){trace.push("clock");return {rows:[{database_time:clock}]}}
      return {rows:[{allowed:options.roleSafe!==false}]};
    }),
  };
  const database={transaction:vi.fn(async(fn:(t:typeof tx)=>Promise<unknown>)=>{
    const before=pending;let done=false;try{const result=await fn(tx);done=true;return result}finally{if(!done){pending=before;rolledBack=true;trace.push("rollback")}}
  })};
  const record=(id:string,version:number)=>({event:{id,tenantId:options.wrongResource?other:tenantId,version,lifecycle:"draft"},
    audience:{tenantId,eventId:id,mode:"entire_tenant",groups:[]},history:[],organiser:null});
  const prepare=()=>{trace.push("resource");if(options.expiryAfterResource)clock=expires;return {syntheticPrepared:true}};
  const repository={
    prepareCreateEventInTransaction:vi.fn(async()=>prepare()),
    prepareEventMutationInTransaction:vi.fn(async()=>options.conflict?"VERSION_CONFLICT":prepare()),
    createEventInTransaction:vi.fn(async(_tx:unknown,_tenant:string,id:string)=>{trace.push("write");pending++;return {ok:true,changed:true,record:record(id,1)}}),
    updateEventInTransaction:vi.fn(async(_tx:unknown,_tenant:string,id:string)=>{if(!options.noChange){trace.push("write");pending++}return {ok:true,changed:!options.noChange,record:record(id,options.noChange?1:2)}}),
  };
  const auditEvents={appendEventMutationInTransaction:vi.fn(async(_tx:unknown,input:Record<string,unknown>)=>{
    trace.push("audit");if(options.auditFail)throw Error("synthetic audit failure");
    return {...input,resourceType:"event",...(options.wrongAudit?{actorMembershipId:other}:{})};
  })};
  const authorizer={authorize:vi.fn(async()=>({allowed:true}))};
  const executor=new PostgresAuthorizedEventManagementExecutor({database,authorizer,auditEvents,eventRepository:repository} as never);
  return {tx,database,repository,auditEvents,trace,locks,queries,executor,state:()=>({pending,rolledBack})};
}
beforeEach(()=>{auth.lockCurrentMfaSessionInTransaction.mockReset();auth.lockCurrentMfaSessionInTransaction.mockResolvedValue(true)});

describe("mandatory current Event management authority (synthetic, not a runtime role or provider proof)",()=>{
  it("hard EVENT_MANAGE exact event/event with MFA before any authority row or resource access",async()=>{
    const h=harness(),authority=new PostgresPrivilegedMutationAuthority();
    const opts={request:base,capability:CAPABILITIES.EVENT_MANAGE,moduleScope:"event" as const,resource:"event",
      prepareResource:vi.fn(async()=>true as const),guardedMutation:vi.fn(async()=>true)};
    expect(await authority.run(h.tx as never,opts)).toEqual({ok:false,code:"PERMISSION_DENIED"});
    expect(await authority.run(h.tx as never,{...opts,request:{...base,scope:{...base.scope,resource:"foreign"}},resource:"foreign",mfaSessionReference:mfa})).toEqual({ok:false,code:"PERMISSION_DENIED"});
    expect(await authority.run(h.tx as never,{...opts,request:{...base,scope:{...base.scope,module:"publication"}},moduleScope:"publication",mfaSessionReference:mfa})).toEqual({ok:false,code:"PERMISSION_DENIED"});
    expect(h.tx.select).not.toHaveBeenCalled();expect(opts.prepareResource).not.toHaveBeenCalled();
  });
  it("missing, malformed, foreign or wrong-scope private reference denies before entering transaction",async()=>{
    const h=harness();
    for(const bad of [base,{...base,mfaSessionReference:{...mfa,identitySubjectId:"other"}},
      {...base,mfaSessionReference:{...mfa,client:true}},{...request,scope:{...base.scope,resource:"foreign"}},
      {...request,actor:{...base.actor,tenantId:other}}]){
      expect(await h.executor.createEvent(bad as never,tenantId,input)).toEqual(denied);
    }
    expect(h.database.transaction).not.toHaveBeenCalled();expect(h.repository.prepareCreateEventInTransaction).not.toHaveBeenCalled();
  });
  it.each([false,null])("current Event module missing/disabled %p denies before resources",async(module)=>{
    const h=harness({module});expect(await h.executor.createEvent(request,tenantId,input)).toEqual(denied);
    expect(h.repository.prepareCreateEventInTransaction).not.toHaveBeenCalled();expect(h.auditEvents.appendEventMutationInTransaction).not.toHaveBeenCalled();
  });
  it("create exact draft locks current Tenant/module/own Member/term/grant/MFA, final clock then mutation and audit",async()=>{
    const h=harness();const result=await h.executor.createEvent(request,tenantId,input);
    expect(result).toMatchObject({ok:true,changed:true,record:{event:{tenantId,version:1,lifecycle:"draft"},history:[]}});
    expect(h.locks.slice(0,5)).toEqual([tenants,tenantModuleStates,memberships,guildTerms,roleGrants]);
    expect(auth.lockCurrentMfaSessionInTransaction).toHaveBeenCalledWith(h.tx,mfa);
    expect(auth.lockCurrentMfaSessionInTransaction).toHaveBeenCalledTimes(3);
    expect(h.trace.lastIndexOf("clock")).toBeGreaterThan(h.trace.indexOf("resource"));
    expect(h.trace.lastIndexOf("clock")).toBeLessThan(h.trace.indexOf("write"));
    expect(h.auditEvents.appendEventMutationInTransaction).toHaveBeenCalledWith(h.tx,expect.objectContaining({tenantId,actorMembershipId:membershipId,resourceVersion:1,occurredAt:now,eventType:"event.created",eventFacts:{action:"created",lifecycle:"draft",version:1}}));
    expect(h.queries.some(q=>q.includes("current_user = session_user")&&q.includes("has_any_column_privilege")&&q.includes("event_lifecycle_history"))).toBe(true);
  });
  it("initial, final revoked/expired MFA and resource-wait expiry deny, no writes",async()=>{
    for(const values of [[false],[true,true,false]]){
      auth.lockCurrentMfaSessionInTransaction.mockReset();for(const v of values)auth.lockCurrentMfaSessionInTransaction.mockResolvedValueOnce(v);
      const h=harness();expect(await h.executor.createEvent(request,tenantId,input)).toEqual(denied);
      expect(h.repository.createEventInTransaction).not.toHaveBeenCalled();
    }
    auth.lockCurrentMfaSessionInTransaction.mockReset();auth.lockCurrentMfaSessionInTransaction.mockResolvedValue(true);
    const h=harness({expiryAfterResource:true});expect(await h.executor.createEvent(request,tenantId,input)).toEqual(denied);
    expect(h.trace).toContain("resource");expect(h.repository.createEventInTransaction).not.toHaveBeenCalled();
  });
  it("same-current draft no-op does not advance audit; old version conflicts; changed exact draft audited",async()=>{
    const edit={...input,expectedVersion:1};
    const same=harness({noChange:true});expect(await same.executor.updateEvent(request,tenantId,eventId,edit)).toMatchObject({ok:true,changed:false,record:{event:{id:eventId,version:1}}});expect(same.auditEvents.appendEventMutationInTransaction).not.toHaveBeenCalled();
    const conflict=harness({conflict:true});expect(await conflict.executor.updateEvent(request,tenantId,eventId,edit)).toEqual({ok:false,error:"VERSION_CONFLICT"});expect(conflict.repository.updateEventInTransaction).not.toHaveBeenCalled();
    const changed=harness();expect(await changed.executor.updateEvent(request,tenantId,eventId,edit)).toMatchObject({ok:true,changed:true,record:{event:{id:eventId,version:2}}});expect(changed.auditEvents.appendEventMutationInTransaction).toHaveBeenCalledWith(changed.tx,expect.objectContaining({resourceId:eventId,eventType:"event.changed",resourceVersion:2}));
  });
  it("actual verifier-invocation denial, wrong returned Event scope or mismatched/failed A6 never commit a write",async()=>{
    for(const option of [{roleSafe:false},{wrongResource:true},{wrongAudit:true},{auditFail:true}]){
      const h=harness(option);expect(await h.executor.createEvent(request,tenantId,input)).toEqual({ok:false,error:"PERSISTENCE_FAILED"});
      expect(h.state()).toMatchObject({pending:0,rolledBack:true});
    }
  });
});

describe("ordinary Publisher draft gateway exact locked old shape",()=>{
  it("rejects targeted, other visibility, organiser or client scope input before resource",async()=>{
    const h=harness();
    for(const patch of [{visibility:"PUBLIC"},{organiserId:other},{audience:{mode:"targeted",groups:[]}},{tenantId:other}]){
      expect(await h.executor.createOrdinaryDraft(request,tenantId,{...input,...patch})).toEqual({ok:false,error:"NOT_READY"});
    }
    expect(h.database.transaction).not.toHaveBeenCalled();
  });
  it("accepts ordinary create through the unchanged default verifier",async()=>{
    const h=harness();expect(await h.executor.createOrdinaryDraft(request,tenantId,input)).toMatchObject({ok:true,changed:true});
    expect(h.auditEvents.appendEventMutationInTransaction).toHaveBeenCalledTimes(1);
  });
  it("ordinary edit rebinds exact current locked old scope, history and proposed audience",async()=>{
    const edit={...input,expectedVersion:1},audience={tenantId,eventId,mode:"entire_tenant",groups:[]};
    const prepared={event:{...input,id:eventId,tenantId,version:1,lifecycle:"draft",cancellationRetentionUntil:null},
      currentAudience:audience,audience,history:[],organiser:null};
    const okay=harness();okay.repository.prepareEventMutationInTransaction.mockResolvedValue(prepared as never);
    expect(await okay.executor.updateOrdinaryDraft(request,tenantId,eventId,edit)).toMatchObject({ok:true,changed:true});
    for(const bad of [{event:{...prepared.event,visibility:"PUBLIC"}},{event:{...prepared.event,organiserId:other}},
      {event:{...prepared.event,tenantId:other}},{event:{...prepared.event,lifecycle:"published"}},{history:[{}]},
      {currentAudience:{...audience,groups:[{}]}},{currentAudience:{...audience,tenantId:other}},{audience:{...audience,eventId:other}}]){
      const h=harness();h.repository.prepareEventMutationInTransaction.mockResolvedValue({...prepared,...bad} as never);
      expect(await h.executor.updateOrdinaryDraft(request,tenantId,eventId,edit)).toEqual({ok:false,error:"NOT_READY"});
      expect(h.repository.updateEventInTransaction).not.toHaveBeenCalled();expect(h.auditEvents.appendEventMutationInTransaction).not.toHaveBeenCalled();
    }
  });
});
