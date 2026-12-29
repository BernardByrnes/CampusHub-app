import { describe,it,expect,vi } from "vitest";
import { verifyRemoteHostedTestDatabase } from "./remote-hosted-proof-database";
import type {Pool} from "pg";
import schema from "../../../drizzle/meta/0031_snapshot.json";
const run="0123456789abcdef",role="campushub_stage_student_"+run;
const contract={run,role,login:role+".fictional-provider",origin:"https://campushub-test.netlify.app",siteId:"c7c26be6-b6dd-43f9-a980-af0694b2a556",sourceCommit:"a".repeat(40),providerProject:"fictional-provider",database:"postgres",hostname:"db.example.invalid",port:6543,tls:"system" as const};
const p={db:"postgres",role,login:role,restricted:true,no_role_membership:true,no_create:true,no_ownership:true,no_privileged_execution:true,read_only_domain:true,narrow_session_write:true,exact_rls_tables:true,exact_rls_policies:true,no_api_table_access:true};
const m={run_id:run,mission:"fictional-read-only",site_id:contract.siteId,source_commit:contract.sourceCommit,provider_project:contract.providerProject};
const a={users:2,fictional:2,accounts:2,factors:0,verifications:0,grants:0,tenants:2,campuses:2,memberships:2,own_memberships:2,events:2,event_history:2,publications:0,publication_criteria:0};
function fixture(pr=[p],mr=[m],ar=[a]){const fixture=mr.length===1&&ar.length===1?{marker:mr[0],counts:ar[0]}:null;const query=vi.fn().mockResolvedValueOnce({rows:pr.map(row=>({...row,fixture}))});return {query,pool:{query} as unknown as Pick<Pool,"query">}}
describe("remote hosted DB boolean proof",()=>{
 it("only admits exact role/catalog and independently bound fictional fixture, with parameterized count query",async()=>{
  const f=fixture();expect(await verifyRemoteHostedTestDatabase(f.pool,contract)).toBe(true);
  expect(f.query).toHaveBeenCalledTimes(1);
   const [publicTables,readTables]=f.query.mock.calls[0][1];
   expect([...publicTables].sort()).toEqual(Object.values(schema.tables).map(t=>t.name).sort());
   expect(new Set(readTables).size).toBe(21);
   expect(readTables).not.toContain("auth_sessions");
   expect(readTables.every((table:string)=>publicTables.includes(table))).toBe(true);
  expect(f.query.mock.calls[0][1].slice(2)).toEqual([contract.database,contract.role,contract.run,contract.siteId,contract.sourceCommit,contract.providerProject,"fictional-read-only-updates-v2",["alpha-"+run+"@example.invalid","beta-"+run+"@example.invalid"],"alpha-"+run+"@example.invalid","beta-"+run+"@example.invalid","hosted-alpha-"+run,"hosted-beta-"+run]);
    const statement=f.query.mock.calls[0][0];expect(statement).toContain("catalog as materialized");expect(statement).toContain("case when");expect(statement).toContain("having count(*)=1");expect(statement).toContain("bool_and");expect(statement).toContain("else null end fixture");
 });
 it("wrong or elevated DB identity fails before marker or fixture reads",async()=>{
  for(const change of [{db:"other"},{login:"postgres"},{role:"postgres"},{restricted:false},{no_role_membership:false},{no_create:false},{no_ownership:false},{no_privileged_execution:false},{read_only_domain:false},{narrow_session_write:false},{exact_rls_tables:false},{exact_rls_policies:false},{no_api_table_access:false}]){
   const f=fixture([{...p,...change}]);expect(await verifyRemoteHostedTestDatabase(f.pool,contract)).toBe(false);expect(f.query).toHaveBeenCalledTimes(1);
  }
 });
 it("missing or nonboolean RLS/ACL evidence is not admission",async()=>{
  for(const key of ["exact_rls_tables","exact_rls_policies","no_api_table_access"]){
   const f=fixture();f.query.mockReset().mockResolvedValueOnce({rows:[{...p,[key]:undefined}]});
   expect(await verifyRemoteHostedTestDatabase(f.pool,contract)).toBe(false);expect(f.query).toHaveBeenCalledTimes(1);
  }
 });
 it("missing, duplicate or mismatched independent marker fails before data counts",async()=>{
  for(const rows of [[],[m,m],[{...m,run_id:"wrong"}],[{...m,mission:"real"}],[{...m,site_id:"wrong"}],[{...m,source_commit:"wrong"}],[{...m,provider_project:"other"}]]){
   const f=fixture([p],rows);expect(await verifyRemoteHostedTestDatabase(f.pool,contract)).toBe(false);expect(f.query).toHaveBeenCalledTimes(1);
  }
 });
 it("any unexpected account/domain count, role or identity linkage fails closed",async()=>{
  for(const key of Object.keys(a) as Array<keyof typeof a>){
   const f=fixture([p],[m],[{...a,[key]:a[key]+1}]);expect(await verifyRemoteHostedTestDatabase(f.pool,contract)).toBe(false);
  }
 });
 it("unavailable DB is never admission",async()=>{const f=fixture();f.query.mockReset().mockRejectedValueOnce(Error("unavailable"));expect(await verifyRemoteHostedTestDatabase(f.pool,contract)).toBe(false)});
});


describe("separately exact enriched fictional notice marker",()=>{
 const updates={...m,mission:"fictional-read-only-updates-v2"},counts={...a,publications:54,publication_criteria:4};
 const manifestProof={exact_publications:true,exact_criteria:true};
 function updateFixture(marker=updates,summary=counts,proof=[manifestProof]){
   const f=fixture([p],[marker],[summary]);f.query.mockResolvedValueOnce({rows:proof});return f;
 }
 it("keeps original zero fixture path but admits a separately bound exact optional enriched fixture",async()=>{
   expect(await verifyRemoteHostedTestDatabase(fixture().pool,contract)).toBe(true);
   const f=updateFixture();expect(await verifyRemoteHostedTestDatabase(f.pool,contract)).toBe(true);expect(f.query).toHaveBeenCalledTimes(2);
   const parameters=f.query.mock.calls[1][1];expect(parameters).toHaveLength(2);
   const publications=JSON.parse(parameters[0]),criteria=JSON.parse(parameters[1]);
   expect(publications).toHaveLength(54);expect(criteria).toHaveLength(4);expect(new Set(publications.map((x:{id:string})=>x.id)).size).toBe(54);
   expect(new Set(publications.map((x:{tenant_slug:string})=>x.tenant_slug))).toEqual(new Set(["hosted-alpha-"+run,"hosted-beta-"+run]));
   expect(publications.filter((x:{lifecycle:string})=>x.lifecycle==="draft")).toHaveLength(2);
   expect(publications.filter((x:{lifecycle:string})=>x.lifecycle==="scheduled")).toHaveLength(2);
   expect(criteria.every((x:{publication_id:string,tenant_slug:string})=>publications.some((p:{id:string,tenant_slug:string})=>p.id===x.publication_id&&p.tenant_slug===x.tenant_slug))).toBe(true);
   const reproducible=updateFixture();expect(await verifyRemoteHostedTestDatabase(reproducible.pool,contract)).toBe(true);expect(reproducible.query.mock.calls[1][1]).toEqual(parameters);
   const differentRun="fedcba9876543210",otherRole="campushub_stage_student_"+differentRun,otherContract={...contract,run:differentRun,role:otherRole};
   const other=fixture([{...p,role:otherRole,login:otherRole}],[{...updates,run_id:differentRun}],[counts]);other.query.mockResolvedValueOnce({rows:[manifestProof]});
   expect(await verifyRemoteHostedTestDatabase(other.pool,otherContract)).toBe(true);expect(JSON.parse(other.query.mock.calls[1][1][0]).map((x:{id:string})=>x.id)).not.toEqual(publications.map((x:{id:string})=>x.id));
 });
 it("old marker never admits populated data and the new marker cannot admit empty, partial, extra or wrong criteria counts",async()=>{
   const oldWithData=fixture([p],[m],[counts]);expect(await verifyRemoteHostedTestDatabase(oldWithData.pool,contract)).toBe(false);expect(oldWithData.query).toHaveBeenCalledTimes(1);
   for(const summary of [a,{...counts,publications:53},{...counts,publications:55},{...counts,publication_criteria:3},{...counts,publication_criteria:5},{...counts,users:3}]){
     const f=updateFixture(updates,summary);expect(await verifyRemoteHostedTestDatabase(f.pool,contract)).toBe(false);expect(f.query).toHaveBeenCalledTimes(1);
   }
 });
 it("rejects changed, incomplete, nonboolean, missing or duplicate exact-row proofs",async()=>{
   for(const proof of [[],[manifestProof,manifestProof],[{...manifestProof,exact_publications:false}],[{...manifestProof,exact_criteria:false}],[{exact_publications:undefined,exact_criteria:true}],[{exact_publications:"true",exact_criteria:true}]]){
     const f=updateFixture(updates,counts,proof as typeof manifestProof[]);expect(await verifyRemoteHostedTestDatabase(f.pool,contract)).toBe(false);expect(f.query).toHaveBeenCalledTimes(2);
   }
 });
});

 describe("batched result remains strict, never caches a prior grant",()=>{it("rejects missing nested fixture evidence and rechecks on every call",async()=>{const f=fixture();expect(await verifyRemoteHostedTestDatabase(f.pool,contract)).toBe(true);f.query.mockResolvedValueOnce({rows:[{...p,fixture:null}]});expect(await verifyRemoteHostedTestDatabase(f.pool,contract)).toBe(false);expect(f.query).toHaveBeenCalledTimes(2);expect(f.query.mock.calls[0]).toEqual(f.query.mock.calls[1]);});it("no optional verifier after invalid or malformed count evidence",async()=>{for(const fixture of [undefined,null,[],{marker:m,counts:null},{marker:m,counts:{...a,own_memberships:"2"}},{marker:{...m,mission:"real"},counts:a}]){const f={query:vi.fn().mockResolvedValueOnce({rows:[{...p,fixture}]})};expect(await verifyRemoteHostedTestDatabase(f as unknown as Pick<Pool,"query">,contract)).toBe(false);expect(f.query).toHaveBeenCalledTimes(1);}});});
