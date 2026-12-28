import {describe,it,expect,vi} from "vitest";
import type {Pool} from "pg";
import {verifyLocalHostedTestDatabase} from "./local-hosted-proof-database";
import type {LocalHostedTestContract} from "@/server/config/local-hosted-proof-contract";
const c:LocalHostedTestContract={run:"abcdef0123456789",database:"fixture",role:"fixture_reader",origin:"https://127.0.0.1:41799"};
const good=()=>[{db:c.database,role:c.role,login:c.role,restricted:true,no_role_membership:true,no_schema_create:true,read_only_domain:true}];
const make=(initial=good(),marker=[{run_id:c.run,mission:"fictional-read-only"}],accounts=[{total:2,unique_emails:2,fictional:true}],grants=[{total:0}])=>{
 const query=vi.fn().mockResolvedValueOnce({rows:initial}).mockResolvedValueOnce({rows:marker}).mockResolvedValueOnce({rows:accounts}).mockResolvedValueOnce({rows:grants});
 return {query,pool:{query} as unknown as Pick<Pool,"query">};
};
describe("actual catalog-derived local hosted proof boundary",()=>{
 it("requires all four independent observations",async()=>{const f=make();expect(await verifyLocalHostedTestDatabase(f.pool,c)).toBe(true);expect(f.query).toHaveBeenCalledTimes(4)});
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
