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
