import { describe, expect, it } from "vitest";
import { and,asc,eq,inArray,sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { eventLifecycleHistory } from "@/server/db/schema/events";
import { decodeScopedJsonRows,orderedScopedRowsJson } from "./fresh-list-json";

const fields={id:eventLifecycleHistory.id,startsAt:eventLifecycleHistory.startsAt,endsAt:eventLifecycleHistory.endsAt};
describe("single current list metadata transport",()=>{
  it("retains explicit projected columns, exact candidate scope, parameterized IDs and child order",()=>{
    const tenant="00000000-0000-4000-8000-000000000001",ids=["00000000-0000-4000-8000-000000000002"];
    const h=eventLifecycleHistory;
    const aggregate=orderedScopedRowsJson(h,fields,and(eq(h.tenantId,tenant),inArray(h.eventId,ids))!,[asc(h.eventId),asc(h.sequence)]);
    const query=new PgDialect().sqlToQuery(sql`select ${aggregate}`);
    expect(query.sql).toMatch(/jsonb_agg\(jsonb_build_object/);
    expect(query.sql).toContain('"event_lifecycle_history"."tenant_id" =');
    expect(query.sql).toContain('"event_lifecycle_history"."event_id" in');
    expect(query.sql).toContain('order by "event_lifecycle_history"."event_id" asc, "event_lifecycle_history"."sequence" asc');
    expect(query.sql).not.toContain(tenant);
    expect(query.params).toEqual(["id","startsAt","endsAt",tenant,...ids]);
  });
  it("converts explicit PG JSON timestamps to the same canonical millisecond Dates and preserves null",()=>{
    const output=decodeScopedJsonRows([{id:"fixture",startsAt:"2027-01-01T10:11:12.123456+00:00",endsAt:null}],fields,{startsAt:false,endsAt:true});
    expect(output).toEqual([{id:"fixture",startsAt:new Date("2027-01-01T10:11:12.123Z"),endsAt:null}]);
    expect(decodeScopedJsonRows([],fields,{startsAt:false,endsAt:true})).toEqual([]);
  });
  it.each([{},[null],[{id:"fixture",startsAt:null,endsAt:null}],[{id:"fixture",startsAt:"wrong",endsAt:null}],[{id:"fixture",startsAt:"2027-01-01T00:00:00Z",endsAt:null,private:"unexpected"}]])("rejects malformed/extra transport fields before canonical projection",value=>{
    expect(decodeScopedJsonRows(value,fields,{startsAt:false,endsAt:true})).toBeNull();
  });
});
