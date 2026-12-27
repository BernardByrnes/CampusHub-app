import {describe,it,expect} from "vitest";
import {parseBulkRosterApproval,filterBulkRows,type BulkQueueRow} from "./local-bulk-roster";
const id=(n:number)=>"a0000000-0000-4000-8000-"+String(n).padStart(12,"0"),version="2026-12-27T10:00:00.000001Z",tenant="bulk-alpha-0123456789abcdef";
const item=(n:number)=>({membershipId:id(n),version});
const raw=(items:unknown)=>({tenant,selection:JSON.stringify(items),confirmation:"yes"});
describe("bounded explicit bulk roster approval",()=>{
 it("accepts exact selected case versions and affirmative consent",()=>expect(parseBulkRosterApproval(raw([item(1),item(2)]))).toEqual({tenant,items:[item(1),item(2)]}));
 it("rejects empty/unbounded/duplicate/aliased/malformed selections, extra fields, bad versions, unconfirmed intent and invalid tenant",()=>{
  for(const x of [raw([]),raw(Array.from({length:6},(_,i)=>item(i+1))),raw([item(1),item(1)]),raw([item(1),{...item(1),membershipId:item(1).membershipId.toUpperCase()}]),raw([{...item(1),identitySubjectId:id(99)}]),raw([{...item(1),version:"2026-12-27"}]),raw([{...item(1),membershipId:"unknown"}]),{...raw([item(1)]),confirmation:"no"},{...raw([item(1)]),tenant:"../other"},{...raw([item(1)]),extra:true},{...raw([item(1)]),selection:"["},{...raw([item(1)]),selection:" ".repeat(1001)}])expect(parseBulkRosterApproval(x)).toBeNull();
 });
 it("filters only existing projected rows by provided academic fields and eligibility",()=>{
  const base={...item(1),caseNumber:1,campus:"A",division:"Science",programme:"Computing",admissionYear:2026,schedule:"day",notListed:false,status:"eligible"} as const;
  const rows:BulkQueueRow[]=[base,{...base,...item(2),caseNumber:2,status:"held"},{...base,...item(3),caseNumber:3,division:"Arts",programme:null,notListed:true,admissionYear:null,status:"evidence_required"}];
  expect(filterBulkRows(rows,"Science","Computing","2026",true)).toEqual([rows[0]]);
  expect(filterBulkRows(rows,"Science","","",false)).toEqual(rows.slice(0,2));
  expect(filterBulkRows(rows,"Arts","Not listed","Not given",false)).toEqual([rows[2]]);
  expect(filterBulkRows(rows,"","","",true)).toEqual([rows[0]]);
 });
});
