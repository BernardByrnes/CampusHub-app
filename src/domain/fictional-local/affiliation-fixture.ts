/** Deliberately finite, invented-only business fixture. Not production membership, grants or evidence. */
export type ExampleTenant="alpha"|"beta";
export type AcademicChoice={division:string;programme:string;year:string;schedule:string};
export type ExampleProgramme={tenant:ExampleTenant;division:string;id:string;label:string;schedules:readonly string[];retired:boolean};
export type ExampleRequest={tenant:ExampleTenant;id:string;label:string;academic:AcademicChoice;version:number;fixtureEvidenceVersion:number|null;history:ReadonlyArray<{version:number;academic:AcademicChoice}>;evidence:"ready"|"missing"|"conflict";status:"pending"|"illustrated-accepted"|"illustrated-declined"};
export type ExampleFilter={programme:string;year:string};
export type ExampleAffiliation={tenant:ExampleTenant;id:string;label:string;admittedOn:string;expiresOn:string;clock:string;renewal:Readonly<{requestedOn:string;status:"pending-example"}>|null};
export type ExampleInvitationPlan={tenant:ExampleTenant;id:string;recipientIds:readonly string[];status:"draft-not-issued"|"cancelled-not-issued";createdRevision:number;cancelledRevision:number|null};
export type Fixture={revision:number;access:"public-example-only";programmes:ExampleProgramme[];requests:ExampleRequest[];affiliations:ExampleAffiliation[];invitationPlans:ExampleInvitationPlan[]};
export type FixtureResult={ok:true;state:Fixture}|{ok:false;state:Fixture;error:string};

export const EXAMPLE_UNIVERSITIES=[{id:"alpha",label:"Fictional Lakeview"},{id:"beta",label:"Fictional Hillcrest"}] as const;
const divisions=[{tenant:"alpha",id:"science",label:"Example Science"},{tenant:"alpha",id:"business",label:"Example Business"},{tenant:"beta",id:"arts",label:"Example Arts"}] as const;
export const EXAMPLE_CLOCKS=["2026-06-30","2026-07-01","2026-07-02"] as const;
export const EXAMPLE_YEARS=["2023","2024","2025","2026"] as const;
const newProgramme=(tenant:ExampleTenant,division:string,id:string,label:string,schedules:string[]):ExampleProgramme=>({tenant,division,id,label,schedules,retired:false});
const academic=(division:string,programme:string,year:string,schedule:string):AcademicChoice=>({division,programme,year,schedule});
const newRequest=(tenant:ExampleTenant,id:string,label:string,choice:AcademicChoice,evidence:ExampleRequest["evidence"]):ExampleRequest=>({tenant,id,label,academic:choice,version:1,fixtureEvidenceVersion:evidence==="ready"?1:null,history:[],evidence,status:"pending"});
// Exact known fictional admission dates only; this is not a real year-only or leap-day expiry policy.
const affiliation=(tenant:ExampleTenant,admittedOn:"2020-07-01"|"2023-07-01"):ExampleAffiliation=>({tenant,id:tenant+"-six-year",label:tenant==="alpha"?"Six-year expiry example":"Still-current example",admittedOn,expiresOn:String(Number(admittedOn.slice(0,4))+6)+admittedOn.slice(4),clock:EXAMPLE_CLOCKS[0],renewal:null});
export function affiliationExampleStatus(example:ExampleAffiliation){return example.clock>=example.expiresOn?"guest-only-example" as const:"current-affiliation-example" as const;}
export function initialFixture():Fixture{return {
 revision:0,access:"public-example-only",invitationPlans:[],affiliations:[affiliation("alpha","2020-07-01"),affiliation("beta","2023-07-01")],
 programmes:[newProgramme("alpha","science","computing","Example Computing",["Day","Evening"]),newProgramme("alpha","business","commerce","Example Commerce",["Day"]),newProgramme("beta","arts","design","Example Design",["Day"])],
 requests:[
 newRequest("alpha","alpha-a","Sample A",academic("science","computing","2026","Day"),"ready"),
 newRequest("alpha","alpha-b","Sample B",academic("business","commerce","2025","Day"),"ready"),
 newRequest("alpha","alpha-c","Sample C",academic("science","computing","2026","Evening"),"missing"),
 newRequest("alpha","alpha-d","Sample D",academic("science","computing","2026","Day"),"conflict"),
 newRequest("beta","beta-a","Sample E",academic("arts","design","2026","Day"),"ready")
 ]};}
const known=(t:unknown):t is ExampleTenant=>t==="alpha"||t==="beta";
const validDivision=(tenant:ExampleTenant,division:unknown):division is string=>divisions.some(d=>d.tenant===tenant&&d.id===division);
const programme=(s:Fixture,t:ExampleTenant,id:unknown)=>s.programmes.find(p=>p.tenant===t&&p.id===id);
export function fixtureOptions(s:Fixture,tenant:ExampleTenant,division="",id=""){
 const available=s.programmes.filter(p=>p.tenant===tenant&&!p.retired&&validDivision(tenant,division)&&p.division===division);
 return {divisions:divisions.filter(d=>d.tenant===tenant).map(d=>({id:d.id,label:d.label})),programmes:available.map(p=>({...p,schedules:[...p.schedules]})),schedules:[...(available.find(p=>p.id===id)?.schedules??[])]};
}
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x);
const exact=(x:unknown,keys:string[]):x is Record<string,unknown>=>object(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const year=(x:unknown):x is string=>x===""||EXAMPLE_YEARS.some(y=>y===x);
function parseAcademic(s:Fixture,t:ExampleTenant,value:unknown):AcademicChoice|null{
 if(!exact(value,["division","programme","year","schedule"]))return null;
 const {division,programme:id,year:y,schedule}=value;
 if(typeof division!=="string"||typeof id!=="string"||typeof schedule!=="string"||!year(y)||(division!==""&&!validDivision(t,division)))return null;
 if(id===""||id==="not-listed")return schedule===""?academic(division,id,y,schedule):null;
 const p=programme(s,t,id);
 return p&&!p.retired&&p.division===division&&(schedule===""||p.schedules.includes(schedule))?academic(division,id,y,schedule):null;
}
function parseFilter(s:Fixture,t:ExampleTenant,v:unknown):ExampleFilter|null{
 if(!exact(v,["programme","year"])||typeof v.programme!=="string"||!year(v.year))return null;
 if(v.programme!==""&&v.programme!=="not-listed"&&!programme(s,t,v.programme))return null;
 return {programme:v.programme,year:v.year};
}
/** Only fixed illustrative tenant rows are returned to the local browser; not an auth check. */
export function fixtureView(s:Fixture,t:ExampleTenant):Fixture{return {...s,programmes:s.programmes.filter(p=>p.tenant===t),requests:s.requests.filter(r=>r.tenant===t),affiliations:s.affiliations.filter(r=>r.tenant===t),invitationPlans:s.invitationPlans.filter(p=>p.tenant===t)};}
export function pendingRows(s:Fixture,t:ExampleTenant,filter:ExampleFilter){
 return s.requests.filter(r=>r.tenant===t&&r.status==="pending"&&(!filter.programme||r.academic.programme===filter.programme)&&(!filter.year||r.academic.year===filter.year));
}
const denied=(state:Fixture,error:string):FixtureResult=>({ok:false,state,error});
const next=(state:Fixture,patch:Partial<Fixture>):FixtureResult=>({ok:true,state:{...state,...patch,revision:state.revision+1,access:"public-example-only"}});
const sampleFacts={"new-a":{tenant:"alpha",label:"Sample new applicant 1",eligibleFixture:true},"new-a2":{tenant:"alpha",label:"Sample new applicant 2",eligibleFixture:false},"new-a3":{tenant:"alpha",label:"Sample new applicant 4",eligibleFixture:true},"new-b":{tenant:"beta",label:"Sample new applicant 3",eligibleFixture:true}} as const;
/** Eligibility is a fixed invented fixture fact, never inferred from contact or academic choices. */
export function canLoadFixtureEvidence(s:Fixture,row:ExampleRequest):boolean{const sample=row.id.startsWith("sample-")?row.id.slice(7):"";if(!Object.hasOwn(sampleFacts,sample))return false;const a=sampleFacts[sample as keyof typeof sampleFacts];return a.tenant===row.tenant&&a.eligibleFixture&&row.status==="pending"&&row.evidence==="missing"&&row.fixtureEvidenceVersion===null&&parseAcademic(s,row.tenant,row.academic)!==null;}

export const exampleApplicants=(t:ExampleTenant)=>Object.entries(sampleFacts).filter(([,a])=>a.tenant===t).map(([id,a])=>({id,label:a.label}));
const names:Readonly<Record<string,string>>={computing:"Example Applied Computing",commerce:"Example Enterprise",design:"Example Visual Design","media-alpha":"Example Digital Arts","media-beta":"Example Digital Arts"};
const invitationRecipients=[{tenant:"alpha",id:"alpha-invite-a",label:"Intake sample 1"},{tenant:"alpha",id:"alpha-invite-b",label:"Intake sample 2"},{tenant:"alpha",id:"alpha-invite-c",label:"Intake sample 3"},{tenant:"beta",id:"beta-invite-a",label:"Intake sample 4"},{tenant:"beta",id:"beta-invite-b",label:"Intake sample 5"}] as const;
export function exampleInvitationRecipients(t:ExampleTenant){return invitationRecipients.filter(r=>r.tenant===t).map(r=>({id:r.id,label:r.label}));}
export function invitationRecipientInDraft(s:Fixture,t:ExampleTenant,id:string){return s.invitationPlans.some(p=>p.tenant===t&&p.status==="draft-not-issued"&&p.recipientIds.includes(id));}
export const EXAMPLE_PLAN_LIMIT=5;
function validIds(ids:unknown):ids is string[]{return Array.isArray(ids)&&ids.length>0&&ids.length<=5&&ids.every(id=>typeof id==="string")&&new Set(ids).size===ids.length;}
/** One atomic pure change, caller must serialize versioned fixture journal updates. No real roles or permissions. */
export function executeFixture(s:Fixture,expectedRevision:unknown,c:unknown):FixtureResult{
 if(!Number.isSafeInteger(expectedRevision)||expectedRevision!==s.revision)return denied(s,"Example changed in another view. Refresh and review again.");
 if(!object(c)||typeof c.type!=="string")return denied(s,"Unknown fictional action.");
 if(c.type==="reset"&&exact(c,["type"]))return next(s,initialFixture());
 if(!known(c.tenant))return denied(s,"Choose a fictional university.");
 const t=c.tenant;
 switch(c.type){
 case "add":{
  if(!exact(c,["type","tenant","division","preset"])||c.preset!=="media"||!validDivision(t,c.division))return denied(s,"Choose an academic unit in this university.");
  const id="media-"+t;if(programme(s,t,id))return denied(s,"That fixed example already exists, even if retired.");
  return next(s,{programmes:[...s.programmes,newProgramme(t,c.division,id,"Example Digital Media",["Day","Evening"])]});
 }
 case "rename":case "retire":{
  const rename=c.type==="rename";
  if(!exact(c,rename?["type","tenant","programme","preset"]:["type","tenant","programme"])||(rename&&c.preset!=="rename"))return denied(s,"Choose the fixed catalogue action.");
  const p=programme(s,t,c.programme);if(!p||p.retired)return denied(s,"Choose a current programme in this university.");
  if(rename&&(!Object.hasOwn(names,p.id)||p.label===names[p.id]))return denied(s,"The example name is already current.");
  return next(s,{programmes:s.programmes.map(old=>old===p?{...old,...(rename?{label:names[p.id]}:{retired:true})}:old)});
 }
 case "request":{
  if(!exact(c,["type","tenant","sample","academic"])||typeof c.sample!=="string"||!Object.hasOwn(sampleFacts,c.sample))return denied(s,"Choose a fixed applicant example.");
  const a=sampleFacts[c.sample as keyof typeof sampleFacts],choice=parseAcademic(s,t,c.academic),id="sample-"+c.sample;
  if(a.tenant!==t||!choice)return denied(s,"Choose current academic examples in the selected university.");
  if(s.requests.some(r=>r.id===id))return denied(s,"This sample already has a request.");
  return next(s,{requests:[...s.requests,newRequest(t,id,a.label,choice,"missing")]});
 }
 case "edit-request":{
  if(!exact(c,["type","tenant","sample","requestId","requestVersion","academic"])||typeof c.sample!=="string"||!Object.hasOwn(sampleFacts,c.sample))return denied(s,"Choose the same fixed applicant example.");
  const a=sampleFacts[c.sample as keyof typeof sampleFacts],id="sample-"+c.sample;
  const row=s.requests.find(r=>r.id===id&&r.tenant===t);
  if(a.tenant!==t||c.requestId!==id||!row||row.status!=="pending"||row.evidence!=="missing"||c.requestVersion!==row.version)return denied(s,"Only the current pending sample request can be corrected.");
  const choice=parseAcademic(s,t,c.academic);if(!choice)return denied(s,"Choose current academic examples in the selected university.");
  if(Object.keys(choice).every(k=>choice[k as keyof AcademicChoice]===row.academic[k as keyof AcademicChoice]))return denied(s,"No sample details changed.");
  return next(s,{requests:s.requests.map(r=>r===row?{...r,academic:choice,version:r.version+1,history:[...r.history,{version:r.version,academic:{...r.academic}}]}:r)});
 }
 case "fixture-evidence":{
  if(!exact(c,["type","tenant","sample","requestId","requestVersion","preset"])||c.preset!=="eligible-example"||typeof c.sample!=="string"||!Object.hasOwn(sampleFacts,c.sample))return denied(s,"Only the pre-set eligible sample is available.");
  const row=s.requests.find(r=>r.id==="sample-"+c.sample&&r.tenant===t);
  if(!row||c.requestId!==row.id||c.requestVersion!==row.version||!canLoadFixtureEvidence(s,row))return denied(s,"This exact current sample does not have an eligible fixture.");
  return next(s,{requests:s.requests.map(r=>r===row?{...r,evidence:"ready",fixtureEvidenceVersion:r.version}:r)});
 }
 case "advance-clock":{
  if(!exact(c,["type","tenant","affiliationId","clock"])||typeof c.clock!=="string"||!EXAMPLE_CLOCKS.some(d=>d===c.clock))return denied(s,"Choose a fixed example date.");
  const row=s.affiliations.find(a=>a.tenant===t&&a.id===c.affiliationId),clock=c.clock;
  if(!row||clock<=row.clock)return denied(s,"Example time can only advance; reset examples to start over.");
  return next(s,{affiliations:s.affiliations.map(a=>a===row?{...a,clock}:a)});
 }
 case "renewal-request":{
  if(!exact(c,["type","tenant","affiliationId","confirm"])||c.confirm!==true)return denied(s,"Confirm the sample renewal request.");
  const row=s.affiliations.find(a=>a.tenant===t&&a.id===c.affiliationId);
  if(!row||affiliationExampleStatus(row)!=="guest-only-example"||row.renewal!==null)return denied(s,"Only the expired sample without a pending renewal can request renewal.");
  return next(s,{affiliations:s.affiliations.map(a=>a===row?{...a,renewal:{requestedOn:row.clock,status:"pending-example"}}:a)});
 }
 case "plan-invitations":{
  if(!exact(c,["type","tenant","recipientIds","confirm"])||!validIds(c.recipientIds)||c.confirm!==true)return denied(s,"Review the exact fixed sample recipients before planning.");
  const ids=c.recipientIds,recipients=exampleInvitationRecipients(t);
  if(s.invitationPlans.filter(p=>p.tenant===t).length>=EXAMPLE_PLAN_LIMIT)return denied(s,"Example planning history is full; reset the fixture to start over.");
  if(!ids.every(id=>recipients.some(r=>r.id===id)&&!invitationRecipientInDraft(s,t,id)))return denied(s,"Select only available fixed samples in the same university.");
  const plan:ExampleInvitationPlan={tenant:t,id:t+"-plan-"+(s.revision+1),recipientIds:recipients.filter(r=>ids.includes(r.id)).map(r=>r.id),status:"draft-not-issued",createdRevision:s.revision+1,cancelledRevision:null};
  return next(s,{invitationPlans:[...s.invitationPlans,plan]});
 }
 case "cancel-invitation-plan":{
  if(!exact(c,["type","tenant","planId","confirm"])||c.confirm!==true)return denied(s,"Confirm the fixed draft cancellation.");
  const plan=s.invitationPlans.find(p=>p.tenant===t&&p.id===c.planId&&p.status==="draft-not-issued");
  if(!plan)return denied(s,"Choose a current draft in this university.");
  return next(s,{invitationPlans:s.invitationPlans.map(p=>p===plan?{...p,status:"cancelled-not-issued",cancelledRevision:s.revision+1}:p)});
 }
 case "decision":{
  if(!exact(c,["type","tenant","ids","filter","confirm","outcome"])||!validIds(c.ids)||c.confirm!==true||(c.outcome!=="illustrated-accepted"&&c.outcome!=="illustrated-declined"))return denied(s,"Review the exact selected sample rows before confirming.");
  const filter=parseFilter(s,t,c.filter),ids=c.ids,outcome=c.outcome;
  if(!filter||!ids.every(id=>pendingRows(s,t,filter).some(r=>r.id===id&&r.evidence==="ready"&&r.fixtureEvidenceVersion===r.version)))return denied(s,"Select only visible pending evidence-ready sample rows.");
  return next(s,{requests:s.requests.map(r=>r.tenant===t&&ids.includes(r.id)?{...r,status:outcome}:r)});
 }
 default:return denied(s,"Unknown fictional action.");
 }
}
