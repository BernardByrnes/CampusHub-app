import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {PgDialect} from "drizzle-orm/pg-core";
import type {Publication} from "@/domain/content/publication";
const state=vi.hoisted(()=>({execute:vi.fn(),exposure:null as unknown}));
vi.mock("@/server/db/client",()=>({db:{execute:state.execute},pool:{}}));
vi.mock("@/application/content/list-publications",()=>({ListPublicationsService:class {constructor(args:{exposureResolver:unknown}){state.exposure=args.exposureResolver}}}));
vi.mock("@/application/content/read-publication",()=>({ReadPublicationService:class {constructor(args:{exposureResolver:unknown}){if(args.exposureResolver!==state.exposure)throw Error("Student list/detail exposure differs")}}}));
vi.mock("@/server/events/create-event-services",()=>({createEventServices:()=>({reads:{}})}));
import {createCampusHomeService} from "./create-campus-home-service";
const uid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const run="0123456789abcdef",tenant=uid(1),member=uid(2),actor=uid(3),other=uid(4),id=uid(10);
const uri="postgresql://campushub_publication_"+run+":"+"a".repeat(64)+"@127.0.0.1:49123/campushub_publication_"+run+"_auth_test";
const env={NODE_ENV:"development",CAMPUSHUB_LOCAL_PUBLICATION:"1",CAMPUSHUB_LOCAL_PUBLICATION_CORRECTION:"1",CAMPUSHUB_LOCAL_PUBLICATION_RETRACTION:"0",CAMPUSHUB_AUTH_ENGINEERING_MODE:"true",CAMPUSHUB_AUTH_TEST_INTEGRATION:"1",CAMPUSHUB_AUTH_URL:"http://127.0.0.1:41234",DATABASE_URL:uri,CAMPUSHUB_AUTH_TEST_DATABASE_URL:uri,CAMPUSHUB_LOCAL_PUBLICATION_AUDIT_KEY:"b".repeat(64),CAMPUSHUB_LOCAL_PUBLICATION_PLAN:JSON.stringify([{tenantSlug:"publication-alpha-"+run,tenantId:tenant,publisherId:actor,publisherMembershipId:member},{tenantSlug:"publication-beta-"+run,tenantId:other,publisherId:uid(5),publisherMembershipId:uid(6)}])};
const pub:Publication={id,tenantId:tenant,version:5,type:"notice",title:"Fictional",body:"Only visible if ordinary history",priority:"standard",visibility:"MEMBERS",lifecycle:"archived",audienceMode:"entire_tenant",authorOfficeLabel:"Fictional Alpha university communications",publishAt:new Date("2026-12-26T00:00:00Z"),expiresAt:null,createdAt:new Date(),updatedAt:new Date()};
const resolve=async(items:Publication[])=>{createCampusHomeService();return await (state.exposure as {resolveExposure(v:Publication[]):Promise<ReadonlyMap<string,string>>|ReadonlyMap<string,string>}).resolveExposure(items)};
beforeEach(()=>{for(const [key,value] of Object.entries(env))vi.stubEnv(key,value);state.execute.mockReset();state.execute.mockResolvedValue({rows:[]});state.exposure=null});
afterEach(()=>vi.unstubAllEnvs());
describe("local exact persisted retraction exposure on both canonical student readers",()=>{
 it("ordinary/nonfixture, published, and unconfigured-tenant archives remain unchanged; no new lookup",async()=>{
  const published={...pub,lifecycle:"published" as const,id:uid(11)},outside={...pub,tenantId:uid(99),id:uid(12)};
  expect(await resolve([published,outside])).toEqual(new Map([[published.id,"READABLE"],[outside.id,"READABLE"]]));
  vi.stubEnv("NODE_ENV","production");expect(await resolve([pub])).toEqual(new Map([[id,"READABLE"]]));
  expect(state.execute).not.toHaveBeenCalled();
 });
 it("historical archive without a retract marker stays readable, exact current retract marker is suppressed even with write flag off",async()=>{
  expect((await resolve([pub])).get(id)).toBe("READABLE");
  expect(state.execute).toHaveBeenCalledTimes(1);
  const query=new PgDialect().sqlToQuery(state.execute.mock.calls[0]![0]);expect(query.params).toContain(tenant);expect(query.params).toContain(id);
  expect(query.sql).toContain("local_publication_revisions");expect(query.sql).toContain("mutation");expect(query.sql).not.toMatch(/previous_title|previous_body|reason/);
  state.execute.mockResolvedValue({rows:[{previous_version:4,new_version:5,actor_membership_id:member,mutation:"retract"}]});
  expect((await resolve([pub])).get(id)).toBe("SUPPRESSED");
 });
 it.each([{previous_version:3,new_version:4,actor_membership_id:member,mutation:"retract"},{previous_version:4,new_version:5,actor_membership_id:uid(88),mutation:"retract"},{new_version:"bad"}])("inconsistent local marker fails closed without being filtered away",async(marker)=>{
  state.execute.mockResolvedValue({rows:[marker]});expect((await resolve([pub])).get(id)).toBe("SUPPRESSED");
 });
 it("failure and malformed results fail closed only for the selected local archived candidate",async()=>{
  const published={...pub,lifecycle:"published" as const,id:uid(11)},outside={...pub,tenantId:uid(99),id:uid(12)};
  for(const outcome of [async()=>{throw Error("fixture unavailable")},async()=>({rows:null})]){
   state.execute.mockImplementation(outcome);expect(await resolve([published,pub,outside])).toEqual(new Map([[published.id,"READABLE"],[pub.id,"SUPPRESSED"],[outside.id,"READABLE"]]));
  }
 });

 it("canonical ARCHIVE collection leaves ordinary history visible and excludes the local retracted candidate",async()=>{
  const actual=await vi.importActual<typeof import("@/application/content/list-publications")>("@/application/content/list-publications");
  const ordinary={...pub,id:uid(13),version:1,title:"Ordinary fictional archive"};
  const candidates=vi.fn(async()=>({items:[pub,ordinary],hasMoreCandidateRows:false}));
  state.execute.mockImplementation(async(query)=>{
   const params=new PgDialect().sqlToQuery(query).params;
   return {rows:params.includes(id)?[{previous_version:4,new_version:5,actor_membership_id:member,mutation:"retract"}]:[]};
  });
  createCampusHomeService();
  const service=new actual.ListPublicationsService({
   publications:{listPublicationCandidatesForTenant:candidates},
   exposureResolver:state.exposure as import("@/application/content/publication-read-resolvers").PublicationExposureResolver,
  });
  const result=await service.listPublications({tenantId:tenant,surface:"ARCHIVE",viewer:{kind:"membership",context:{tenantId:tenant,tenantStatus:"active",identitySubjectId:"fictional-student",membershipId:uid(91),membershipStatus:"verified",assuranceLevel:"L1"}},tenantFacts:{tenantId:tenant,tenantStatus:"active",publicSurfacePermitted:true,onLeaveReadEnabled:true,alumniPublicReadEnabled:true},now:new Date("2026-12-27T00:00:00Z")});
  expect(result).toEqual({outcome:"OK",items:[ordinary],nextCursor:null});
  expect(candidates).toHaveBeenCalledWith(expect.objectContaining({tenantId:tenant,surface:"ARCHIVE"}));
  expect(state.execute).toHaveBeenCalledTimes(2);
 });
 it("mutually exclusive report fixture has no revision exposure lookup",async()=>{
  vi.stubEnv("CAMPUSHUB_LOCAL_PUBLICATION_REPORT","1");
  expect((await resolve([pub])).get(id)).toBe("READABLE");
  expect(state.execute).not.toHaveBeenCalled();
 });
});
