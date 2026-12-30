import {describe,it,expect,vi} from "vitest";
import {PgDialect} from "drizzle-orm/pg-core";
import type {SQL} from "drizzle-orm";
vi.mock("@/server/db/client",()=>({db:{}}));
import {DrizzleEventRepository} from "./event-repository";
import {events,eventLifecycleHistory,eventAudienceCriteria,type EventRow,type EventLifecycleHistoryRow,type EventAudienceCriteriaRow} from "@/server/db/schema/events";
import {organisers} from "@/server/db/schema/organisers";
const uuid=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const t=uuid(1),other=uuid(2),campus=uuid(3),org=uuid(4),foreignOrg=uuid(5);
const now=new Date("2040-01-01T00:00:00Z"),start=new Date("2040-01-03T10:00:00Z"),end=new Date("2040-01-03T12:00:00Z");
function row(n:number,partial:Partial<EventRow>={}):EventRow{return {id:uuid(n),tenantId:t,version:1,title:"Event "+n,description:"Fictional details",venue:"Fictional hall",startsAt:start,endsAt:end,campusId:campus,organiserId:org,visibility:"MEMBERS",audienceMode:"entire_tenant",rsvpEnabled:false,lifecycle:"published",cancellationRetentionUntil:null,createdAt:now,updatedAt:now,...partial}}
function history(event:EventRow,partial:Partial<EventLifecycleHistoryRow>={}):EventLifecycleHistoryRow{return {id:uuid(Number(event.id.slice(-3))+100),tenantId:t,eventId:event.id,sequence:1,eventVersion:event.version,fromLifecycle:"draft",toLifecycle:"published",startsAt:event.startsAt,endsAt:event.endsAt,postponedFromStartsAt:null,reason:null,cancellationRetentionUntil:null,occurredAt:now,...partial}}
function criterion(event:EventRow,partial:Partial<EventAudienceCriteriaRow>={}):EventAudienceCriteriaRow{return {id:uuid(Number(event.id.slice(-3))+200),tenantId:t,eventId:event.id,dimension:"campus",provenancePolicy:"allow_self_declared",campusId:campus,academicDivisionId:null,programmeId:null,academicYear:null,residenceTarget:null,residenceId:null,createdAt:now,updatedAt:now,...partial}}
const organiser=(id:string,tenantId:string)=>({id,tenantId,version:1,name:"Fictional organiser",createdAt:now,updatedAt:now});
function setup(eventRows:EventRow[],histories:EventLifecycleHistoryRow[],criteria:EventAudienceCriteriaRow[],organiserRows:ReturnType<typeof organiser>[],injectUnexpected=false){
 const records:Array<{table:unknown;params:unknown[];sql:string}>=[];
 const dialect=new PgDialect();
 const database={select:()=>({from:(table:unknown)=>({where:(where:SQL)=>{
  const q=dialect.sqlToQuery(where);records.push({table,params:q.params,sql:q.sql});
  const includes=(id:string)=>q.params.includes(id);
  const data=(table===events?eventRows:table===eventLifecycleHistory?histories.filter(r=>includes(r.eventId)&&(r.tenantId===t||injectUnexpected)):table===eventAudienceCriteria?criteria.filter(r=>includes(r.eventId)&&(r.tenantId===t||injectUnexpected)):table===organisers?organiserRows.filter(r=>includes(r.id)&&(r.tenantId===t||injectUnexpected)):[]);
  const query={orderBy:()=>query,limit:(n:number)=>Promise.resolve(data.slice(0,n)),then:Promise.resolve(data).then.bind(Promise.resolve(data))};
  return query;
  }})}),execute:async(statement:SQL)=>{
    const q=dialect.sqlToQuery(statement);records.push({table:"scoped metadata",params:q.params,sql:q.sql});
    const includes=(id:string)=>q.params.includes(id);
    return {rows:[{history:JSON.parse(JSON.stringify(histories.filter(r=>includes(r.eventId)&&(r.tenantId===t||injectUnexpected)))),audience:JSON.parse(JSON.stringify(criteria.filter(r=>includes(r.eventId)&&(r.tenantId===t||injectUnexpected))))}]};
   }};

 return {repo:new DrizzleEventRepository(database as never),records};
}
const options={now,surface:"home" as const,limit:50,includePast:false};
describe("bounded tenant event list hydration",()=>{
 it("returns ordered exact valid records including targeted criteria and shared organiser with at most three fresh statements",async()=>{
  const a=row(10),b=row(11,{audienceMode:"targeted"}),c=row(12,{organiserId:null});
  const {repo,records}=setup([a,b,c],[history(a),history(b),history(c)],[criterion(b)],[organiser(org,t)]);
  const result=await repo.listEventsForTenant(t,options);
  expect(result.map(r=>r.event.id)).toEqual([a.id,b.id,c.id]);
  expect(result[0].audience.mode).toBe("entire_tenant");expect(result[1].audience.groups).toEqual([{dimension:"campus",provenancePolicy:"allow_self_declared",campusIds:[campus]}]);
  expect(result[2].organiser).toBeNull();expect(result[0].organiser?.id).toBe(org);expect(result[1].organiser?.id).toBe(org);
  expect(records.length).toBeLessThanOrEqual(3);
  expect(records.map(r=>r.table)).toEqual([events,"scoped metadata",organisers]);
  expect(records.every(r=>r.params.includes(t)&&r.sql.includes("tenant_id"))).toBe(true);
    const metadata=records.find(r=>r.table==="scoped metadata")!;
    for(const candidate of [t,a.id,b.id,c.id])expect(metadata.params.filter(v=>v===candidate)).toHaveLength(2);
    expect(metadata.sql).toContain("event_lifecycle_history");expect(metadata.sql).toContain("event_audience_criteria");
  expect(records.at(-1)?.params).toEqual([t,org]);
 });
 it("retains fail-closed missing/invalid history, audience and organiser checks and excludes foreign event",async()=>{
  const a=row(20),missingHistory=row(21),badHistory=row(22),missingCriteria=row(23,{audienceMode:"targeted"}),badCriteria=row(24),badOrg=row(25,{organiserId:foreignOrg}),foreign=row(26,{tenantId:other}),goodTarget=row(27,{audienceMode:"targeted",organiserId:null});
  const es=[a,missingHistory,badHistory,missingCriteria,badCriteria,badOrg,foreign,goodTarget];
  const hs=[history(a),history(badHistory,{eventVersion:2}),history(missingCriteria),history(badCriteria),history(badOrg),history(foreign,{tenantId:other}),history(goodTarget)];
  const {repo,records}=setup(es,hs,[criterion(badCriteria),criterion(goodTarget)],[organiser(org,t),organiser(foreignOrg,other)]);
  const result=await repo.listEventsForTenant(t,options);
  expect(result.map(r=>r.event.id)).toEqual([a.id,goodTarget.id]);
  expect(result.every(r=>r.event.tenantId===t&&r.history.every(h=>h.tenantId===t))).toBe(true);
  expect(records.length).toBeLessThanOrEqual(3);
  expect(records.every(r=>r.params.includes(t)&&r.sql.includes("tenant_id"))).toBe(true);
 });
 it("no dependent reads for empty candidates and no query for invalid tenant",async()=>{
  const {repo,records}=setup([],[],[],[]);
  expect(await repo.listEventsForTenant("invalid",options)).toEqual([]);expect(records.length).toBe(0);
  expect(await repo.listEventsForTenant(t,options)).toEqual([]);expect(records.length).toBe(1);
 });
 it("rejects unexpected foreign history or audience rows even if query adapter misbehaves",async()=>{
  const a=row(30,{audienceMode:"targeted",organiserId:null}),b=row(31,{audienceMode:"targeted",organiserId:null});
  const f=setup([a,b],[history(a,{tenantId:other}),history(b)],[criterion(a),criterion(b,{tenantId:other})],[],true);
  expect(await f.repo.listEventsForTenant(t,options)).toEqual([]);
 });
});

describe("notification source candidate batch", () => {
 it("binds one tenant and exact IDs, hydrates at most three statements, and keeps past detail candidates", async()=>{
   const a=row(10,{startsAt:new Date("2039-12-30T10:00:00Z"),endsAt:null}),b=row(11,{audienceMode:"targeted"}),c=row(12,{organiserId:null});
   const {repo,records}=setup([a,b,c],[history(a),history(b),history(c)],[criterion(b)],[organiser(org,t)]);
   const ids=[a.id,b.id,c.id];
   expect((await repo.findNotificationEventSourcesForTenant(t,ids,now)).map(r=>r.event.id)).toEqual(ids);
   expect(records).toHaveLength(3);
   expect(records[0].params).toEqual([t,...ids,"published","postponed","cancelled"]);
   expect(records[1].params.filter(value=>typeof value==="string"&&/^[0-9a-f-]{36}$/i.test(value))).toEqual([t,...ids,t,...ids]);
   expect(records[2].params).toEqual([t,org]);
 });
 it("does not run over-limit or duplicate requests or hydrate unexpected rows", async()=>{
   const a=row(10),b=row(11,{tenantId:other});
   const {repo,records}=setup([a,b],[history(a),history(b)],[],[organiser(org,t)]);
   expect(await repo.findNotificationEventSourcesForTenant(t,[a.id,a.id],now)).toEqual([]);
   expect(await repo.findNotificationEventSourcesForTenant(t,Array.from({length:21},(_,i)=>uuid(i+1)),now)).toEqual([]);
   expect(records).toHaveLength(0);
   expect(await repo.findNotificationEventSourcesForTenant(t,[a.id,b.id],now)).toEqual([]);
   expect(records).toHaveLength(1);
 });
});


describe("Discover search query before bounded hydration",()=>{
  const filters={now,pastOnly:false,visibilities:["MEMBERS"] as const,audienceFacts:null};
  it("binds the literal search and same-tenant organiser lookup within the candidate WHERE",async()=>{
    const {repo,records}=setup([],[],[],[]);
    await repo.listDiscoverEventCandidatesForTenant(t,{...filters,searchQuery:"  50%_ Café  "} as typeof filters & {searchQuery:string});
    expect(records).toHaveLength(1);
    const q=records[0];
    expect(q.table).toBe(events);
    expect(q.params.filter(x=>x==="50%_ café")).toHaveLength(3);
    expect(q.sql).not.toContain("50%_");
    expect(q.sql).toContain('normalize("events"."title", NFC)');
    expect(q.sql).toContain('normalize("events"."venue", NFC)');
    expect(q.sql).toContain('normalize("organisers"."name", NFC)');
    expect(q.sql).toMatch(/"organisers"\."tenant_id"\s*=\s*"events"\."tenant_id"/);
    expect(q.sql).toMatch(/"organisers"\."id"\s*=\s*"events"\."organiser_id"/);
  });
  it("applies the same search to the exact continuation boundary and leaves unsearched clauses unchanged",async()=>{
    const {repo,records}=setup([],[],[],[]);
    await Reflect.apply(repo.resolveDiscoverEventBoundaryForTenant,repo,[t,uuid(10),1,true,now,"Café"]);
    expect(records[0].params.filter(x=>x==="café")).toHaveLength(3);
    expect(records[0].sql).toContain("strpos");
    await repo.listDiscoverEventCandidatesForTenant(t,filters);
    expect(records[1].sql).not.toContain("strpos");
  });
  it("rejects invalid text rather than widening the read",async()=>{
    const {repo,records}=setup([],[],[],[]);
    await expect(repo.listDiscoverEventCandidatesForTenant(t,{...filters,searchQuery:"x\u0000y"} as typeof filters & {searchQuery:string})).resolves.toEqual({records:[],next:null});
    await expect(Reflect.apply(repo.resolveDiscoverEventBoundaryForTenant,repo,[t,uuid(10),1,true,now,"\ud800"])).resolves.toBeNull();
    expect(records).toHaveLength(0);
  });
});


it("bounds each disjoint ordinary Upcoming lifecycle in the existing index order before merging",async()=>{
 const {repo,records}=setup([],[],[],[]),after={tenantId:t,id:uuid(10),startsAt:"2040-01-03T10:00:00.000000Z"};
 await repo.listDiscoverEventCandidatesForTenant(t,{now,pastOnly:false,visibilities:["MEMBERS"],audienceFacts:null,after});
 expect(records).toHaveLength(1);
 const q=records[0];
 expect(q.sql).toMatch(/union all/i);
 expect(q.params.filter(x=>x===41)).toHaveLength(2);
 expect(q.params.filter(x=>x===after.startsAt)).toHaveLength(2);
 expect(q.params.filter(x=>x==="published")).toHaveLength(1);
 expect(q.params.filter(x=>x==="postponed")).toHaveLength(1);
 expect(q.params.filter(x=>x===t)).toHaveLength(3);
 expect(q.sql.match(/order by/gi)).toHaveLength(2);
});
