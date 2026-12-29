import { describe, expect, it, vi } from "vitest";
vi.mock("@/server/db/client",()=>({db:{}}));
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { events,organisers,type EventRow } from "@/server/db/schema";
import { DrizzleEventRepository } from "./event-repository";

const tenant="11111111-1111-4111-8111-111111111111",id="22222222-2222-4222-8222-222222222222", campus="33333333-3333-4333-8333-333333333333",foreign="44444444-4444-4444-8444-444444444444", organiser="55555555-5555-4555-8555-555555555555",historyId="66666666-6666-4666-8666-666666666666",criterionId="77777777-7777-4777-8777-777777777777";
const now=new Date("2026-12-29T00:00:00.000Z"),startsAt=new Date("2027-01-01T10:11:12.123Z");
const base:EventRow={id,tenantId:tenant,version:1,title:"Orientation",description:"Fictional campus event",venue:"Main Hall",startsAt,endsAt:null,campusId:campus,organiserId:null,visibility:"MEMBERS",audienceMode:"targeted",rsvpEnabled:false,lifecycle:"published",cancellationRetentionUntil:null,createdAt:now,updatedAt:now};
const history={id:historyId,tenantId:tenant,eventId:id,sequence:1,eventVersion:1,fromLifecycle:"draft",toLifecycle:"published",startsAt:"2027-01-01T10:11:12.123456+00:00",endsAt:null,postponedFromStartsAt:null,reason:null,cancellationRetentionUntil:null,occurredAt:now.toISOString()};
const criterion={id:criterionId,tenantId:tenant,eventId:id,dimension:"campus",provenancePolicy:"authoritative_only",campusId:campus,academicDivisionId:null,programmeId:null,academicYear:null,residenceTarget:null,residenceId:null,createdAt:now.toISOString(),updatedAt:now.toISOString()};
function repo(event:EventRow,historyRows:unknown,audienceRows:unknown,organiserRows:unknown[]=[]){
  const select=vi.fn(()=>({from:(table:unknown)=>({where:()=>({orderBy:()=>table===events?{limit:async()=>[event]}:Promise.resolve(table===organisers?organiserRows:[])})})}));
  const execute=vi.fn(async(_sql:SQL)=>({rows:[{history:historyRows,audience:audienceRows}]}));
  return {repository:new DrizzleEventRepository({select,execute} as never),select,execute};
}
describe("fresh bounded Event list metadata",()=>{
  it("keeps mapped history and targeted criteria in candidate order using one exact scoped SQL read",async()=>{
    const x=repo(base,[history],[criterion]);
    const result=await x.repository.listEventsForTenant(tenant,{now,surface:"home",limit:1});
    expect(result).toMatchObject([{event:base,history:[{id:historyId,startsAt}],audience:{eventId:id,tenantId:tenant,mode:"targeted",groups:[{dimension:"campus",provenancePolicy:"authoritative_only",campusIds:[campus]}]},organiser:null}]);
    expect(x.select).toHaveBeenCalledTimes(1);expect(x.execute).toHaveBeenCalledTimes(1);
    const compiled=new PgDialect().sqlToQuery(x.execute.mock.calls[0]![0]);
    expect(compiled.sql.match(/"tenant_id" =/g)).toHaveLength(2);
    expect(compiled.sql.match(/"event_id" in/g)).toHaveLength(2);
    expect(compiled.params.filter(value=>value===tenant)).toHaveLength(2);
    expect(compiled.params.filter(value=>value===id)).toHaveLength(2);
  });
  it.each([
    [[{...history,eventVersion:2}],[criterion]],
    [[{...history,sequence:2}],[criterion]],
    [[{...history,tenantId:foreign}],[criterion]],
    [[history],[{...criterion,tenantId:foreign}]],
    [[history],[{...criterion,eventId:foreign}]],
    [[history],[]],
    [[history],[{...criterion,academicYear:3}]],
    [[],[criterion]],
  ])("never returns a missing, malformed, stale or mismatched history or audience",async(h,a)=>{
    const x=repo({...base,organiserId:organiser},h,a,[{id:organiser,tenantId:tenant,version:1,name:"Students",createdAt:now,updatedAt:now}]);
    await expect(x.repository.listEventsForTenant(tenant,{now,surface:"home",limit:1})).resolves.toEqual([]);
    // Organisers are not read at all for a history/audience-invalid candidate.
    expect(x.select).toHaveBeenCalledTimes(1);
  });
  it("keeps an entire-tenant event readable only with empty criteria",async()=>{
    const x=repo({...base,audienceMode:"entire_tenant"},[history],[]);
    await expect(x.repository.listEventsForTenant(tenant,{now,surface:"home",limit:1})).resolves.toMatchObject([{audience:{mode:"entire_tenant",groups:[]}}]);
    const bad=repo({...base,audienceMode:"entire_tenant"},[history],[criterion]);
    await expect(bad.repository.listEventsForTenant(tenant,{now,surface:"home",limit:1})).resolves.toEqual([]);
  });
});
