import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "@/server/db/schema";
import { DrizzleMembershipRepository } from "@/server/repositories/membership-repository";
import { findOpportunityReadCandidate, readActiveOpportunityCandidatePage, resolveActiveOpportunityBoundary } from "@/server/repositories/opportunity-repository";
import { readActiveOpportunityCollection, readOpportunityDetail } from "@/application/opportunities/read-opportunity";
import { parseOpportunityBoardFilter } from "@/domain/opportunities/opportunity-search";
import { isUuid } from "@/domain/identifiers/uuid";
import type { OpportunityType } from "@/domain/opportunities/opportunity-vocabulary";

type Item = Readonly<{ id: string; title: string; type: OpportunityType }>;
type Campus = Readonly<{
  label: string; tenantId: string; campusId: string; membershipId: string;
  visible: readonly Item[]; expired: Item; hidden: readonly Item[];
}>;
const run=process.env.CAMPUSHUB_OPPORTUNITY_REHEARSAL_RUN??"";
const selected=process.env.CAMPUSHUB_OPPORTUNITY_REHEARSAL_FIXTURE??"";
const enabled=/^[a-f0-9]{16}$/.test(run)&&selected.length>0;
function exactTestDatabase() {
  const url=new URL(process.env.DATABASE_URL??"");
  if (url.protocol!=="postgresql:"||url.hostname!=="127.0.0.1"||Number(url.port)<1024||["5432","55435"].includes(url.port)||
      url.pathname!=="/campushub_hosted_local_"+run+"_auth_test"||url.username!=="campushub_hosted_student_"+run||
      !/^[a-f0-9]{64}$/.test(url.password)||url.search||url.hash) throw new Error("Exact disposable database required");
  return url.href;
}
const suite=enabled?describe:describe.skip;
suite("actual fictional Opportunity scope, bounded results, no audit reader",()=>{
  let pool: Pool;
  let deps: Parameters<typeof readActiveOpportunityCollection>[1] & Parameters<typeof readOpportunityDetail>[1];
  let campuses: readonly Campus[];
  const sqlSeen: string[]=[];
  function scope(campus: Campus) {
    return {tenantId:campus.tenantId,tenantFacts:{tenantId:campus.tenantId,tenantStatus:"active" as const,
      publicSurfacePermitted:false,alumniPublicReadEnabled:false,onLeaveReadEnabled:false},
      viewer:{kind:"membership" as const, context:{tenantId:campus.tenantId,membershipId:campus.membershipId,
        identitySubjectId:"fictional-repository-test",tenantStatus:"active" as const,membershipStatus:"verified" as const,assuranceLevel:"L1" as const}}};
  }
  beforeAll(async()=>{
    const manifest=JSON.parse(selected);
    if (!Array.isArray(manifest.tenants)||manifest.tenants.length!==2||manifest.tenants.some((campus: Campus)=>!isUuid(campus.tenantId)||!isUuid(campus.membershipId)||campus.visible.length!==22))
      throw new Error("Expected exact two-campus test fixture");
    campuses=manifest.tenants;
    pool=new Pool({connectionString:exactTestDatabase(),max:1,connectionTimeoutMillis:1500,statement_timeout:7000});
    const db=drizzle({client:pool,schema,logger:{logQuery(query){sqlSeen.push(query);}}});
    const members=new DrizzleMembershipRepository(db);
    deps={
      readPage:(...args)=>readActiveOpportunityCandidatePage(db,...args),
      findCandidate:(...args)=>findOpportunityReadCandidate(db,...args),
      resolveBoundary:(...args)=>resolveActiveOpportunityBoundary(db,...args),
      findMembershipAudienceFacts:(...args)=>members.findMembershipAudienceFactsByIdForTenant(...args),
    };
  });
  afterAll(async()=>{ await pool?.end(); });

  it("uses a real low-privilege login, both tables protected and no vetting privileges",async()=>{
    const row=(await pool.query(`select current_user::text role, session_user::text login,
      (select not (rolsuper or rolcreaterole or rolcreatedb or rolbypassrls) and not exists (
        select 1 from pg_auth_members where member=pg_roles.oid)
        from pg_roles where rolname=current_user) restricted,
      has_table_privilege('public.opportunities','SELECT') and has_table_privilege('public.opp_audience_criteria','SELECT') selectable,
      has_any_column_privilege('public.opportunities','INSERT,UPDATE') or has_table_privilege('public.opportunities','DELETE,TRUNCATE') writable,
      has_any_column_privilege('public.opp_audience_criteria','INSERT,UPDATE') or has_table_privilege('public.opp_audience_criteria','DELETE,TRUNCATE') criteriawritable,
      has_any_column_privilege('public.opportunity_vetting_records','SELECT') audit,
      has_schema_privilege('public','CREATE') creates,
      (select count(*)::int from pg_class where oid in ('public.opportunities'::regclass,'public.opp_audience_criteria'::regclass) and relrowsecurity) rls`)).rows[0];
    expect(row).toEqual({role:"campushub_hosted_student_"+run,login:"campushub_hosted_student_"+run,
      restricted:true,selectable:true,writable:false,criteriawritable:false,audit:false,creates:false,rls:2});
  });
  it.each([0,1])("returns exactly one copy of each available listing across 20 + 2 positions on campus %i",async index=>{
    const campus=campuses[index];
    const bound=scope(campus);
    const filter=parseOpportunityBoardFilter(null,"fictional foundation")!;
    const start=sqlSeen.length;
    const first=await readActiveOpportunityCollection({...bound,page:{afterId:null,filter}},deps);
    if(first.outcome!=="FOUND"||!first.nextAfterId) throw new Error("Expected a two-page fixture");
    expect(first.opportunities).toHaveLength(20);
    expect(first.complete).toBe(true);
    expect(first.nextAfterId).toBe(first.opportunities.at(-1)?.id);
    const more=await readActiveOpportunityCollection({...bound,page:{afterId:first.nextAfterId,filter}},deps);
    if(more.outcome!=="FOUND")throw new Error("Expected next visible page");
    expect(more.opportunities).toHaveLength(2);
    expect(more.nextAfterId).toBeNull();
    const all=[...first.opportunities,...more.opportunities].map(item=>item.id);
    const ordered=[...campus.visible].sort((a,b)=>{
      const key=(item: Item)=>Math.floor(Number(item.title.split(" ").at(-1))/2);
      return key(a)-key(b)||a.id.localeCompare(b.id);
    });
    expect(all).toEqual(ordered.map(item=>item.id));
    const queries=sqlSeen.slice(start);
    expect(queries).toHaveLength(6);
    const boardSql=queries.filter(sql=>sql.includes("strpos("));
    expect(boardSql).toHaveLength(2);
    expect(boardSql.every(sql=>sql.indexOf("strpos(")<sql.indexOf(" limit "))).toBe(true);
  });
  it.each([0,1])("finds type/keyword matches outside the first page and treats punctuation literally on campus %i",async index=>{
    const campus=campuses[index],bound=scope(campus);
    const initial=await readActiveOpportunityCollection({...bound,page:{afterId:null}},deps);
    if(initial.outcome!=="FOUND")throw new Error("Expected available fixture");
    expect(initial.opportunities.some(item=>item.type==="graduate_role")).toBe(false);
    const later=await readActiveOpportunityCollection({...bound,page:{afterId:null,filter:parseOpportunityBoardFilter("graduate_role","Atlas Foundation")!}},deps);
    expect(later).toMatchObject({outcome:"FOUND",opportunities:[expect.objectContaining({type:"graduate_role",title:campus.visible.at(-1)?.title})],complete:true,nextAfterId:null});
    const narrow=await readActiveOpportunityCollection({...bound,page:{afterId:null,filter:parseOpportunityBoardFilter(null,"Atlas%")!}},deps);
    expect(narrow).toEqual({outcome:"FOUND",opportunities:[],complete:true,nextAfterId:null});
  });
  it.each([0,1])("hides out-of-audience, wrong-tenant, under-review and draft rows on campus %i",async index=>{
    const campus=campuses[index], other=campuses[1-index], bound=scope(campus);
    for(const item of [other.visible[0],...campus.hidden]){
      expect(await readOpportunityDetail({...bound,opportunityId:item.id},deps)).toEqual({outcome:"NOT_FOUND"});
      expect(await readActiveOpportunityCollection({...bound,page:{afterId:item.id}},deps)).toEqual({outcome:"NOT_FOUND"});
    }
    const anchor=campus.visible[0];
    expect(await readActiveOpportunityCollection({...bound,page:{afterId:anchor.id,filter:parseOpportunityBoardFilter("graduate_role","Atlas")!}},deps)).toEqual({outcome:"NOT_FOUND"});
    expect(await readOpportunityDetail({...bound,opportunityId:campus.expired.id},deps)).toMatchObject({outcome:"FOUND",opportunity:{state:"expired"}});
    expect(await readActiveOpportunityCollection({...bound,page:{afterId:campus.expired.id}},deps)).toEqual({outcome:"NOT_FOUND"});
  });
});
