import { describe,it,expect } from "vitest";
import { initialFixture, fixtureOptions, executeFixture, pendingRows, fixtureView, affiliationExampleStatus } from "./affiliation-fixture";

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

 it("loads only a pre-set eligible example, then genuinely illustrates one exact new-sample batch",()=>{
  let s=executeFixture(initialFixture(),0,request).state;
  const second={...request,sample:"new-a3"},missing={...request,sample:"new-a2",academic:{division:"science",programme:"not-listed",year:"",schedule:""}};
  const r2=executeFixture(s,s.revision,second);expect(r2.ok).toBe(true);s=r2.state;
  s=executeFixture(s,s.revision,missing).state;
  const witness={type:"fixture-evidence",tenant:"alpha",sample:"new-a",requestId:"sample-new-a",requestVersion:1,preset:"eligible-example"};
  for(const c of [{...witness,requestVersion:2},{...witness,tenant:"beta"},{...witness,sample:"new-a2",requestId:"sample-new-a2"},{...witness,preset:"real-document"},{...witness,rawProof:"anything"},{...witness,requestId:"alpha-a"}])expect(executeFixture(s,s.revision,c).state).toBe(s);
  const ready=executeFixture(s,s.revision,witness);expect(ready.ok).toBe(true);s=ready.state;
  expect(s.requests.find(r=>r.id==="sample-new-a")).toMatchObject({status:"pending",evidence:"ready",fixtureEvidenceVersion:1});
  expect(executeFixture(s,s.revision,witness).state).toBe(s);
  expect(executeFixture(s,s.revision,{type:"edit-request",tenant:"alpha",sample:"new-a",requestId:"sample-new-a",requestVersion:1,academic:{division:"business",programme:"commerce",year:"2025",schedule:"Day"}}).state).toBe(s);
  s=executeFixture(s,s.revision,{...witness,sample:"new-a3",requestId:"sample-new-a3"}).state;
  const r=executeFixture(s,s.revision,{...accept,ids:["sample-new-a","sample-new-a3"]});expect(r.ok).toBe(true);
  expect(r.state.requests.filter(r=>r.status==="illustrated-accepted").map(r=>r.id)).toEqual(["sample-new-a","sample-new-a3"]);
  expect(r.state.requests.find(r=>r.id==="sample-new-a2")?.evidence).toBe("missing");expect(r.state.access).toBe("public-example-only");
 });
 it("fixed six-year expiry derives guest-only illustrative status and leaves unrelated university separate",()=>{
  const s=initialFixture();
  const alpha=s.affiliations?.find(a=>a.tenant==="alpha");expect(alpha).toMatchObject({admittedOn:"2020-07-01",expiresOn:"2026-07-01",clock:"2026-06-30",renewal:null});
  expect(fixtureView(s,"alpha").affiliations.every(a=>a.tenant==="alpha")).toBe(true);
  const advance={type:"advance-clock",tenant:"alpha",affiliationId:"alpha-six-year",clock:"2026-07-01"};
  const req={type:"renewal-request",tenant:"alpha",affiliationId:"alpha-six-year",confirm:true};
  expect(executeFixture(s,s.revision,req).state).toBe(s);
  const due=executeFixture(s,s.revision,advance);expect(due.ok).toBe(true);
  expect(affiliationExampleStatus(due.state.affiliations[0])).toBe("guest-only-example");
  expect(affiliationExampleStatus(due.state.affiliations[1])).toBe("current-affiliation-example");
  expect(executeFixture(due.state,due.state.revision,{...advance,clock:"2026-06-30"}).state).toBe(due.state);
  expect(executeFixture(due.state,due.state.revision,{...req,tenant:"beta"}).state).toBe(due.state);
  expect(executeFixture(due.state,due.state.revision,{...req,confirm:false}).state).toBe(due.state);
  expect(executeFixture(due.state,0,req).state).toBe(due.state);
  const pending=executeFixture(due.state,due.state.revision,req);expect(pending.ok).toBe(true);
  expect(pending.state.affiliations[0].renewal).toEqual({requestedOn:"2026-07-01",status:"pending-example"});
  expect(affiliationExampleStatus(pending.state.affiliations[0])).toBe("guest-only-example");expect(pending.state.access).toBe("public-example-only");
  expect(executeFixture(pending.state,pending.state.revision,req).state).toBe(pending.state);
  const beta=executeFixture(pending.state,pending.state.revision,{type:"advance-clock",tenant:"beta",affiliationId:"beta-six-year",clock:"2026-07-02"});
  expect(beta.ok).toBe(true);expect(affiliationExampleStatus(beta.state.affiliations[1])).toBe("current-affiliation-example");
  expect(executeFixture(beta.state,beta.state.revision,{type:"renewal-request",tenant:"beta",affiliationId:"beta-six-year",confirm:true}).state).toBe(beta.state);
 });


 it("plans a finite batch of fixed recipients without tokens, contact, request changes or membership",()=>{
  const s=initialFixture(),cmd={type:"plan-invitations",tenant:"alpha",recipientIds:["alpha-invite-a","alpha-invite-b"],confirm:true};
  const r=executeFixture(s,s.revision,cmd);expect(r.ok).toBe(true);
  expect(r.state.invitationPlans).toEqual([{tenant:"alpha",id:"alpha-plan-1",recipientIds:["alpha-invite-a","alpha-invite-b"],status:"draft-not-issued",createdRevision:1,cancelledRevision:null}]);
  expect(r.state.requests).toBe(s.requests);expect(r.state.programmes).toBe(s.programmes);expect(r.state.affiliations).toBe(s.affiliations);expect(r.state.access).toBe("public-example-only");
  expect(fixtureView(r.state,"beta").invitationPlans).toEqual([]);
  expect(executeFixture(r.state,r.state.revision,{...cmd,recipientIds:["alpha-invite-b","alpha-invite-c"]}).state).toBe(r.state);
  expect(executeFixture(r.state,0,cmd).state).toBe(r.state);
 });
 it("rejects invalid planning and cancellation; retains cancelled history and permits explicit replan",()=>{
  const s=initialFixture(),cmd={type:"plan-invitations",tenant:"alpha",recipientIds:["alpha-invite-a","alpha-invite-b"],confirm:true};
  for(const c of [{...cmd,recipientIds:[]},{...cmd,recipientIds:["alpha-invite-a","alpha-invite-a"]},{...cmd,recipientIds:["alpha-invite-a","beta-invite-a"]},{...cmd,recipientIds:["actual-person"]},{...cmd,confirm:false},{...cmd,contact:"invented"},{...cmd,token:"not-allowed"}])expect(executeFixture(s,s.revision,c).state).toBe(s);
  const saved=executeFixture(s,s.revision,cmd).state;
  const cancel={type:"cancel-invitation-plan",tenant:"alpha",planId:"alpha-plan-1",confirm:true};
  for(const c of [{...cancel,tenant:"beta"},{...cancel,confirm:false},{...cancel,planId:"unknown"},{...cancel,send:true}])expect(executeFixture(saved,saved.revision,c).state).toBe(saved);
  const cancelled=executeFixture(saved,saved.revision,cancel);expect(cancelled.ok).toBe(true);
  expect(cancelled.state.invitationPlans).toEqual([{...saved.invitationPlans[0],status:"cancelled-not-issued",cancelledRevision:2}]);
  expect(saved.invitationPlans[0].status).toBe("draft-not-issued");
  expect(executeFixture(cancelled.state,cancelled.state.revision,cancel).state).toBe(cancelled.state);
  const again=executeFixture(cancelled.state,cancelled.state.revision,cmd);expect(again.ok).toBe(true);
  expect(again.state.invitationPlans.map(p=>[p.id,p.status])).toEqual([["alpha-plan-1","cancelled-not-issued"],["alpha-plan-3","draft-not-issued"]]);
  expect(again.state.access).toBe("public-example-only");expect(again.state.requests).toBe(s.requests);
  let history=again.state;for(let i=0;i<3;i++){const active=history.invitationPlans.find(p=>p.status==="draft-not-issued")!;history=executeFixture(history,history.revision,{...cancel,planId:active.id}).state;history=executeFixture(history,history.revision,cmd).state;}
  expect(history.invitationPlans).toHaveLength(5);const live=history.invitationPlans.find(p=>p.status==="draft-not-issued")!;history=executeFixture(history,history.revision,{...cancel,planId:live.id}).state;expect(executeFixture(history,history.revision,cmd).state).toBe(history);
 });

});
