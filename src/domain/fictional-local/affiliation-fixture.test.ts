import { describe,it,expect } from "vitest";
import { initialFixture, fixtureOptions, executeFixture, pendingRows, fixtureView } from "./affiliation-fixture";

const request={type:"request",tenant:"alpha",sample:"new-a",academic:{division:"science",programme:"computing",year:"2026",schedule:"Evening"}};
const retirement={type:"retire",tenant:"alpha",programme:"computing"};
const accept={type:"decision",tenant:"alpha",ids:["alpha-a","alpha-b"],filter:{programme:"",year:""},confirm:true,outcome:"illustrated-accepted"};
describe("fixture-only affiliation workflow (not application authority)",()=>{
 it("isolates dependent academic options and selected view projection",()=>{
  const f=initialFixture();
  expect(fixtureOptions(f,"alpha","science","computing").schedules).toEqual(["Day","Evening"]);
  expect(fixtureOptions(f,"beta","science","computing").programmes).toEqual([]);
  expect(fixtureView(f,"alpha").requests.every(r=>r.tenant==="alpha")).toBe(true);
  expect(fixtureView(f,"alpha").programmes.every(r=>r.tenant==="alpha")).toBe(true);
 });
 it("commits additions and preserves stable historical references after rename and retire",()=>{
  let f=initialFixture();const r=executeFixture(f,0,request);expect(r.ok).toBe(true);f=r.state;
  const n=executeFixture(f,f.revision,{type:"add",tenant:"alpha",division:"science",preset:"media"});expect(n.ok).toBe(true);f=n.state;
  expect(executeFixture(f,f.revision,{type:"add",tenant:"alpha",division:"science",preset:"media"}).ok).toBe(false);
  f=executeFixture(f,f.revision,{type:"rename",tenant:"alpha",programme:"computing",preset:"rename"}).state;
  f=executeFixture(f,f.revision,retirement).state;
  expect(f.programmes.find(p=>p.id==="computing")).toMatchObject({label:"Example Applied Computing",retired:true});
  expect(f.requests.find(r=>r.id==="sample-new-a")?.academic.programme).toBe("computing");
  expect(fixtureOptions(f,"alpha","science").programmes.map(p=>p.id)).toEqual(["media-alpha"]);
  expect(executeFixture(f,f.revision,{...request,sample:"new-a2"}).ok).toBe(false);
 });
 it("allows pending missing programme and no inferred access",()=>{
  const f=initialFixture();
  const r=executeFixture(f,0,{...request,academic:{division:"science",programme:"not-listed",year:"",schedule:""}});
  expect(r.ok).toBe(true);expect(r.state.requests.at(-1)).toMatchObject({status:"pending",evidence:"missing"});
  expect(r.state.access).toBe("public-example-only");
  expect(executeFixture(r.state,r.state.revision,request).ok).toBe(false);
 });
 it("rejects foreign programme, bad schedule, arbitrary fixture values and stale versions unchanged",()=>{
  const f=initialFixture();
  for(const c of [{...request,tenant:"beta"},{...request,sample:"actual-person"},{...request,academic:{...request.academic,schedule:"Weekend"}},{...retirement,tenant:"beta"},{type:"add",tenant:"alpha",division:"arts",preset:"media"},{type:"add",tenant:"alpha",division:"science",preset:"unapproved"}, {...request,extra:"unapproved"}]){
   const r=executeFixture(f,0,c);expect(r.ok).toBe(false);expect(r.state).toBe(f);
  }
  expect(executeFixture(f,1,request).state).toBe(f);
 });
 it("atomic current confirmed batch; duplicate/stale/replay and hidden rows denied",()=>{
  const f=initialFixture();
  for(const c of [{...accept,confirm:false},{...accept,ids:["alpha-a","alpha-a"]},{...accept,ids:["alpha-a","beta-a"]},{...accept,ids:["alpha-c"]},{...accept,ids:["alpha-d"]},{...accept,filter:{programme:"computing",year:""}}]){
   const r=executeFixture(f,0,c);expect(r.ok).toBe(false);expect(r.state).toBe(f);
  }
  const r=executeFixture(f,0,accept);expect(r.ok).toBe(true);expect(r.state.revision).toBe(1);
  expect(r.state.requests.filter(r=>r.status==="illustrated-accepted").map(r=>r.id)).toEqual(["alpha-a","alpha-b"]);
  expect(pendingRows(r.state,"alpha",{programme:"",year:""}).map(r=>r.id)).toEqual(["alpha-c","alpha-d"]);
  expect(pendingRows(r.state,"beta",{programme:"",year:""}).map(r=>r.id)).toEqual(["beta-a"]);
  expect(executeFixture(r.state,0,accept).ok).toBe(false);expect(executeFixture(r.state,1,accept).ok).toBe(false);
 });
 it("reset preserves monotonic revision so an older tab cannot make a decision",()=>{
  let s=executeFixture(initialFixture(),0,request).state;
  s=executeFixture(s,s.revision,{type:"reset"}).state;
  expect(s.revision).toBe(2);expect(s.requests.length).toBe(5);
  expect(executeFixture(s,0,accept).ok).toBe(false);
 });
 it("revises only the selected pending invented applicant with stable ID and immutable prior academic version",()=>{
  const created=executeFixture(initialFixture(),0,request).state;
  const original=created.requests.find(r=>r.id==="sample-new-a");
  expect(original).toMatchObject({version:1,history:[]});
  const edit={type:"edit-request",tenant:"alpha",sample:"new-a",requestId:"sample-new-a",requestVersion:1,academic:{division:"business",programme:"commerce",year:"2025",schedule:"Day"}};
  const result=executeFixture(created,created.revision,edit);expect(result.ok).toBe(true);
  const row=result.state.requests.find(r=>r.id==="sample-new-a");
  expect(row).toMatchObject({id:"sample-new-a",version:2,status:"pending",evidence:"missing",academic:edit.academic,history:[{version:1,academic:request.academic}]});
  expect(original).toMatchObject({version:1,academic:request.academic,history:[]});
  expect(result.state.access).toBe("public-example-only");expect(pendingRows(result.state,"alpha",{programme:"commerce",year:"2025"}).map(r=>r.id)).toEqual(["alpha-b","sample-new-a"]);
  expect(executeFixture(result.state,result.state.revision,{...edit,requestVersion:2}).state).toBe(result.state);
 });
 it("denies stale global and request versions, other sample/tenant, retired choices, nonpending and fake evidence",()=>{
  const created=executeFixture(initialFixture(),0,request).state,base={type:"edit-request",tenant:"alpha",sample:"new-a",requestId:"sample-new-a",requestVersion:1,academic:{division:"business",programme:"commerce",year:"2025",schedule:"Day"}};
  for(const c of [{...base,requestVersion:2},{...base,requestId:"sample-new-a2"},{...base,sample:"new-a2"},{...base,tenant:"beta"},{...base,requestId:"alpha-a"},{...base,evidence:"ready"}]){
   const r=executeFixture(created,created.revision,c);expect(r.ok).toBe(false);expect(r.state).toBe(created);
  }
  expect(executeFixture(created,0,base).state).toBe(created);
  const retired=executeFixture(created,created.revision,{type:"retire",tenant:"alpha",programme:"commerce"}).state;
  expect(executeFixture(retired,retired.revision,base).state).toBe(retired);
  const decided={...created,requests:created.requests.map(r=>r.id==="sample-new-a"?{...r,status:"illustrated-declined" as const}:r)};
  expect(executeFixture(decided,decided.revision,base).state).toBe(decided);
 });

});
