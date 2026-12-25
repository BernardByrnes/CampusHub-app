import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { publications, tenants } from "@/server/db/schema";

const state=vi.hoisted(()=>({reference:vi.fn(),resolve:vi.fn(),transaction:vi.fn(),authority:vi.fn()}));
vi.mock("@/server/auth/auth",()=>({readCurrentMfaSession:state.reference}));
vi.mock("@/server/context/create-request-context-resolver",()=>({createRequestContextResolver:()=>({resolve:state.resolve})}));
vi.mock("@/server/db/client",()=>({db:{transaction:state.transaction}}));
vi.mock("@/server/authorization/postgres-privileged-mutation-authority",()=>({PostgresPrivilegedMutationAuthority:class { run=state.authority; }}));

import { readOrdinaryPublicationDrafts } from "./read-ordinary-publication-drafts";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002",member="00000000-0000-4000-8000-000000000003",draft="00000000-0000-4000-8000-000000000004";
const proof={identitySubjectId:"synthetic-signed-subject",sessionId:"synthetic-current-mfa"};
const header=new Headers();
const context=(tenantId:string)=>({tenantId,membershipId:member,identitySubjectId:proof.identitySubjectId,tenantStatus:"active",membershipStatus:"verified",assuranceLevel:"L2"});
function harness(options:{tenantId?:string;labelId?:string;label?:string;denied?:boolean}={}){
 const tenantId=options.tenantId??a,tenantDisplayName=options.label??"Synthetic University A";
 const calls:{table:unknown;predicate:unknown;projection:unknown}[]=[];
 const tx={select:vi.fn((projection?:unknown)=>{
   const call={table:null as unknown,predicate:null as unknown,projection};
   const chain={
     from:(table:unknown)=>{call.table=table;calls.push(call);return chain;},
     where:(predicate:unknown)=>{call.predicate=predicate;return chain;},
     orderBy:()=>chain,
     limit:async()=>call.table===tenants?[{id:options.labelId??tenantId,displayName:tenantDisplayName}]:
       call.table===publications&&projection===undefined?[{id:draft,tenantId,title:"Synthetic Draft",body:"Synthetic text",type:"notice",version:1,authorOfficeLabel:"Synthetic Office",priority:"standard",visibility:"MEMBERS",audienceMode:"entire_tenant",lifecycle:"draft",publishAt:null,expiresAt:null,createdAt:new Date(),updatedAt:new Date()}]:
       call.table===publications?[{id:draft,title:"Synthetic Draft",type:"notice",authorOfficeLabel:"Synthetic Office",version:1,updatedAt:new Date()}]:[],
   };return chain;
 })};
 state.resolve.mockResolvedValue({resolved:true,context:context(tenantId)});
 state.transaction.mockImplementation(async(fn:(value:unknown)=>Promise<unknown>)=>fn(tx));
 state.authority.mockImplementation(async(_tx:unknown,opts:{guardedMutation:()=>Promise<unknown>})=>options.denied?{ok:false,code:"PERMISSION_DENIED"}:{ok:true,value:await opts.guardedMutation()});
 return {calls,tx,tenantDisplayName};
}
beforeEach(()=>{state.reference.mockReset().mockResolvedValue(proof);state.resolve.mockReset();state.transaction.mockReset();state.authority.mockReset();});
describe("authorized ordinary draft current university projection",()=>{
 it("reads exact current locked Tenant's display name only alongside authorized list/detail, not a cookie string or other memberships",async()=>{
   for(const [tenantId,slug,label] of [[a,"university-a","Synthetic University A"],[b,"university-b","Synthetic University B"]]){
     const h=harness({tenantId,label});
     const listed=await readOrdinaryPublicationDrafts(header,slug);
     expect(listed).toMatchObject({status:"LIST",tenantDisplayName:label,drafts:[{id:draft}]});
     expect(h.calls.map(c=>c.table)).toEqual([tenants,publications]);
     expect(h.calls[0]?.projection).toEqual({id:tenants.id,displayName:tenants.displayName});
     expect(new PgDialect().sqlToQuery(h.calls[0]!.predicate as never).params).toEqual([tenantId]);
     const detail=await readOrdinaryPublicationDrafts(header,slug,draft);
     expect(detail).toMatchObject({status:"FOUND",tenantDisplayName:label,draft:{id:draft}});
     expect(state.authority).toHaveBeenLastCalledWith(h.tx,expect.objectContaining({mfaSessionReference:proof,request:expect.objectContaining({actor:expect.objectContaining({tenantId,membershipId:member})})}));
   }
 });
 it("missing MFA or current capability denies before label lookup, wrong/blank label fails closed without draft query",async()=>{
   const h=harness({denied:true});
   expect(await readOrdinaryPublicationDrafts(header,"university-a")).toEqual({status:"DENIED"});expect(h.calls).toHaveLength(0);
   state.reference.mockResolvedValueOnce(null);state.transaction.mockClear();
   expect(await readOrdinaryPublicationDrafts(header,"university-a")).toEqual({status:"DENIED"});expect(state.transaction).not.toHaveBeenCalled();
   for(const opts of [{labelId:b},{label:"   "}]){
     const malformed=harness(opts);
     expect(await readOrdinaryPublicationDrafts(header,"university-a")).toEqual({status:"DENIED"});
     expect(malformed.calls.map(c=>c.table)).toEqual([tenants]);
   }
 });
});
