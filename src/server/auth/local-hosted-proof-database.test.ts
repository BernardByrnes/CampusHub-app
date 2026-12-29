import {describe,it,expect,vi} from "vitest";
import type {Pool} from "pg";
import {verifyLocalHostedTestDatabase} from "./local-hosted-proof-database";
import type {LocalHostedTestContract} from "@/server/config/local-hosted-proof-contract";
const c:LocalHostedTestContract={run:"abcdef0123456789",database:"fixture",role:"fixture_reader",origin:"https://127.0.0.1:41799"};
const good=()=>[{db:c.database,role:c.role,login:c.role,restricted:true,no_role_membership:true,no_schema_create:true,read_only_domain:true}];
const make=(initial=good(),marker=[{run_id:c.run,mission:"fictional-read-only"}],accounts=[{total:2,unique_emails:2,fictional:true}],grants=[{total:0}])=>{
 const fixture=marker.length===1&&accounts.length===1&&grants.length===1?{marker:marker[0],accounts:accounts[0],grants:grants[0]}:null;const query=vi.fn().mockResolvedValueOnce({rows:initial.map(row=>({...row,fixture}))});
 return {query,pool:{query} as unknown as Pick<Pool,"query">};
};
describe("actual catalog-derived local hosted proof boundary",()=>{
 it("requires all four observations in one guarded coherent statement",async()=>{const f=make();expect(await verifyLocalHostedTestDatabase(f.pool,c)).toBe(true);expect(f.query).toHaveBeenCalledTimes(1);expect(f.query.mock.calls[0][0]).toContain("catalog as materialized");expect(f.query.mock.calls[0][0]).toContain("having count(*)=1");expect(f.query.mock.calls[0][1]).toEqual([c.database,c.role,c.run,["alpha-"+c.run+"@example.invalid","beta-"+c.run+"@example.invalid"]]);});
 it("rejects other identity, admin/group membership or domain writes before inspecting marker",async()=>{
  for(const change of [{db:"other"},{role:"owner"},{login:"other"},{restricted:false},{no_role_membership:false},{no_schema_create:false},{read_only_domain:false}]){
   const f=make([{...good()[0],...change}]);expect(await verifyLocalHostedTestDatabase(f.pool,c)).toBe(false);expect(f.query).toHaveBeenCalledTimes(1);
  }
 });
 it("rejects missing/different marker or non-fictional accounts or any delegated grant",async()=>{
  for(const f of [make(good(),[]),make(good(),[{run_id:"other",mission:"fictional-read-only"}]),make(good(),undefined,[{total:3,unique_emails:3,fictional:false}]),make(good(),undefined,undefined,[{total:1}])]) expect(await verifyLocalHostedTestDatabase(f.pool,c)).toBe(false);
 });
 it("fails closed on database error",async()=>{const query=vi.fn().mockRejectedValue(new Error("unavailable"));expect(await verifyLocalHostedTestDatabase({query} as unknown as Pick<Pool,"query">,c)).toBe(false)});
});

 it("fails closed for missing combined marker/accounts/grants and does not reuse first success",async()=>{const f=make();expect(await verifyLocalHostedTestDatabase(f.pool,c)).toBe(true);f.query.mockResolvedValueOnce({rows:[{...good()[0],fixture:null}]});expect(await verifyLocalHostedTestDatabase(f.pool,c)).toBe(false);expect(f.query).toHaveBeenCalledTimes(2);});

describe("exact loopback-only learner scope, no implicit broad fixture admission",()=>{
 const learner:LocalHostedTestContract={...c,database:"campushub_hosted_local_"+c.run+"_auth_test",role:"campushub_hosted_student_"+c.run,learnerReadOnly:true};
 const catalog={db:learner.database,role:learner.role,login:learner.role,restricted:true,no_role_membership:true,no_create_or_ownership:true,no_privileged_execution:true,exact_tables:true,exact_policies:true,exact_reads:true,read_only_domain:true,narrow_session_write:true,no_public_api_access:true};
 const fixture={run_id:c.run,mission:"fictional-read-only-learner-v3",exact_accounts:true,exact_campuses:true,exact_notices:true,exact_opportunities:true,exact_xp:true,exact_inbox:true};
 function proof(cat=catalog,rows:unknown[]=[fixture]){const query=vi.fn().mockResolvedValueOnce({rows:[{...cat,fixture:rows.length===1?rows[0]:null}]});return {query,pool:{query} as unknown as Pick<Pool,"query">}}
 it("requires exact catalog and fictional fixture within one fresh guarded statement",async()=>{const f=proof();expect(await verifyLocalHostedTestDatabase(f.pool,learner)).toBe(true);expect(f.query).toHaveBeenCalledTimes(1);expect(f.query.mock.calls[0][0]).toContain("valid_marker");expect(f.query.mock.calls[0][0]).toContain("fictional-read-only-learner-v3")});
 it("rejects any changed permission or mismatch before fixture data",async()=>{for(const key of ["restricted","no_role_membership","no_create_or_ownership","no_privileged_execution","exact_tables","exact_policies","exact_reads","read_only_domain","narrow_session_write","no_public_api_access"]){const f=proof({...catalog,[key]:false});expect(await verifyLocalHostedTestDatabase(f.pool,learner)).toBe(false);expect(f.query).toHaveBeenCalledOnce()}});
 it("rejects old marker and each missing/malformed fixture observation",async()=>{for(const rows of [[],[{...fixture,mission:"fictional-read-only"}],[{...fixture,exact_accounts:false}],[{...fixture,exact_campuses:false}],[{...fixture,exact_notices:false}],[{...fixture,exact_opportunities:false}],[{...fixture,exact_xp:false}],[{...fixture,exact_inbox:false}],[fixture,fixture]]){const f=proof(catalog,rows);expect(await verifyLocalHostedTestDatabase(f.pool,learner)).toBe(false)}});
 it("rejects any nonexact loopback role/database even before query",async()=>{const f=proof();expect(await verifyLocalHostedTestDatabase(f.pool,{...learner,database:"postgres"})).toBe(false);expect(await verifyLocalHostedTestDatabase(f.pool,{...learner,origin:"https://campushub-test.netlify.app"})).toBe(false);expect(f.query).not.toHaveBeenCalled()});
});
