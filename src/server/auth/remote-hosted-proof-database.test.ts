import { describe,it,expect,vi } from "vitest";
import { verifyRemoteHostedTestDatabase } from "./remote-hosted-proof-database";
import type {Pool} from "pg";
const run="0123456789abcdef",role="campushub_stage_student_"+run;
const contract={run,role,login:role+".fictional-provider",origin:"https://campushub-test.netlify.app",siteId:"c7c26be6-b6dd-43f9-a980-af0694b2a556",sourceCommit:"a".repeat(40),providerProject:"fictional-provider",database:"postgres",hostname:"db.example.invalid",port:6543,tls:"system" as const};
const p={db:"postgres",role,login:role,restricted:true,no_role_membership:true,no_create:true,no_ownership:true,no_privileged_execution:true,read_only_domain:true,narrow_session_write:true};
const m={run_id:run,mission:"fictional-read-only",site_id:contract.siteId,source_commit:contract.sourceCommit,provider_project:contract.providerProject};
const a={users:2,fictional:2,accounts:2,factors:0,verifications:0,grants:0,tenants:2,campuses:2,memberships:2,own_memberships:2,events:2,event_history:2,publications:0};
function fixture(pr=[p],mr=[m],ar=[a]){const query=vi.fn().mockResolvedValueOnce({rows:pr}).mockResolvedValueOnce({rows:mr}).mockResolvedValueOnce({rows:ar});return {query,pool:{query} as unknown as Pick<Pool,"query">}}
describe("remote hosted DB boolean proof",()=>{
 it("only admits exact role/catalog and independently bound fictional fixture, with parameterized count query",async()=>{
  const f=fixture();expect(await verifyRemoteHostedTestDatabase(f.pool,contract)).toBe(true);
  expect(f.query).toHaveBeenCalledTimes(3);
  expect(f.query.mock.calls[2][1]).toEqual([["alpha-"+run+"@example.invalid","beta-"+run+"@example.invalid"],"alpha-"+run+"@example.invalid","beta-"+run+"@example.invalid","hosted-alpha-"+run,"hosted-beta-"+run]);
 });
 it("wrong or elevated DB identity fails before marker or fixture reads",async()=>{
  for(const change of [{db:"other"},{login:"postgres"},{role:"postgres"},{restricted:false},{no_role_membership:false},{no_create:false},{no_ownership:false},{no_privileged_execution:false},{read_only_domain:false},{narrow_session_write:false}]){
   const f=fixture([{...p,...change}]);expect(await verifyRemoteHostedTestDatabase(f.pool,contract)).toBe(false);expect(f.query).toHaveBeenCalledTimes(1);
  }
 });
 it("missing, duplicate or mismatched independent marker fails before data counts",async()=>{
  for(const rows of [[],[m,m],[{...m,run_id:"wrong"}],[{...m,mission:"real"}],[{...m,site_id:"wrong"}],[{...m,source_commit:"wrong"}],[{...m,provider_project:"other"}]]){
   const f=fixture([p],rows);expect(await verifyRemoteHostedTestDatabase(f.pool,contract)).toBe(false);expect(f.query).toHaveBeenCalledTimes(2);
  }
 });
 it("any unexpected account/domain count, role or identity linkage fails closed",async()=>{
  for(const key of Object.keys(a) as Array<keyof typeof a>){
   const f=fixture([p],[m],[{...a,[key]:a[key]+1}]);expect(await verifyRemoteHostedTestDatabase(f.pool,contract)).toBe(false);
  }
 });
 it("unavailable DB is never admission",async()=>{const f=fixture();f.query.mockReset().mockRejectedValueOnce(Error("unavailable"));expect(await verifyRemoteHostedTestDatabase(f.pool,contract)).toBe(false)});
});
