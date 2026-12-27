"use client";
import { useRef,useState,type ReactNode } from "react";
import { EXAMPLE_UNIVERSITIES,EXAMPLE_YEARS,exampleApplicants,fixtureOptions,pendingRows,type AcademicChoice,type ExampleFilter,type ExampleRequest,type ExampleTenant,type Fixture,type FixtureResult } from "@/domain/fictional-local/affiliation-fixture";

/** No production route mounts this component. Fixture transport is supplied by the separate local test app. */
export type ExampleTransport={
 read:(tenant:ExampleTenant)=>Promise<Fixture>;
 change:(tenant:ExampleTenant,revision:number,command:unknown)=>Promise<FixtureResult>;
};
const blank=():AcademicChoice=>({division:"",programme:"",year:"",schedule:""});
const filters=():ExampleFilter=>({programme:"",year:""});
type Screen="catalogue"|"request"|"queue";
const screens:ReadonlyArray<{id:Screen;label:string;short:string}>=[{id:"catalogue",label:"Catalogue",short:"Catalogue"},{id:"request",label:"Membership request",short:"Request"},{id:"queue",label:"Review queue",short:"Review"}];
const btn="min-h-11 rounded-lg border border-slate-400 px-4 py-2 font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50";
const primary=btn+" border-teal-800 bg-teal-800 text-white";
const field="w-full min-w-0 min-h-11 rounded-lg border border-slate-400 bg-white p-2 text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2";
function SelectField({id,label,value,onChange,options,disabled=false}:{id:string;label:string;value:string;onChange:(v:string)=>void;options:readonly {id:string;label:string}[];disabled?:boolean}){
 return <div className="min-w-0"><label htmlFor={id} className="mb-1 block text-sm font-semibold">{label}</label><select id={id} className={field} value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}>{options.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}</select></div>;
}
function Card({title,children}:{title:string;children:ReactNode}){return <article className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 wrap-anywhere"><h3 className="font-semibold">{title}</h3>{children}</article>;}
const opt=(id:string,label:string)=>({id,label});
export function AffiliationWorkspace({initial,transport}:{initial:Fixture;transport:ExampleTransport}){
 const [state,setState]=useState(initial),[tenant,setTenant]=useState<ExampleTenant>("alpha"),[screen,setScreen]=useState<Screen>("catalogue"),[busy,setBusy]=useState(false),[status,setStatus]=useState("");
 const [division,setDivision]=useState("science"),[sample,setSample]=useState("new-a"),[academic,setAcademic]=useState(blank),[filter,setFilter]=useState(filters),[selected,setSelected]=useState<string[]>([]),[preview,setPreview]=useState<{revision:number;ids:string[];filter:ExampleFilter}|null>(null);
 const [editing,setEditing]=useState<{id:string;sample:string;requestVersion:number;base:number}|null>(null);
 const locked=useRef(false),heading=useRef<HTMLHeadingElement>(null),message=useRef<HTMLParagraphElement>(null),previewHeading=useRef<HTMLHeadingElement>(null);
 const clear=()=>{setSelected([]);setPreview(null)};
 const clearInputs=(t:ExampleTenant)=>{setEditing(null);setAcademic(blank());setFilter(filters());setSample(exampleApplicants(t)[0].id);setDivision(fixtureOptions(state,t).divisions[0]?.id??(t==="alpha"?"science":"arts"));clear()};
 const run=async(work:()=>Promise<void>)=>{if(locked.current)return;locked.current=true;setBusy(true);try{await work();}catch{setStatus("Could not reach the local fixture. Refresh the example before trying again.");}finally{locked.current=false;setBusy(false);}};
 function go(s:Screen){if(editing){setAcademic(blank());setEditing(null)}setScreen(s);clear();setStatus("");requestAnimationFrame(()=>heading.current?.focus());}
 async function switchTo(t:ExampleTenant){await run(async()=>{const v=await transport.read(t);setState(v);setTenant(t);clearInputs(t);setStatus("Fictional university changed.");});}
 async function change(command:unknown,success:string,base=state.revision,onSuccess?:()=>void){await run(async()=>{const r=await transport.change(tenant,base,command);setState(r.state);clear();setStatus(r.ok?success:r.error);if(r.ok){onSuccess?.();if(screen==="request"&&!onSuccess)setAcademic(prev=>{const o=fixtureOptions(r.state,tenant,prev.division,prev.programme);return prev.programme&&prev.programme!=="not-listed"&&!o.programmes.some(p=>p.id===prev.programme)?{...prev,programme:"",schedule:""}:prev});}requestAnimationFrame(()=>message.current?.focus());});}
 async function refresh(){await run(async()=>{setState(await transport.read(tenant));clear();if(editing){setEditing(null);setAcademic(blank())}setStatus("Current fixture loaded. Review the rows again.");});}
 const programmes=state.programmes.filter(p=>p.tenant===tenant),opts=fixtureOptions(state,tenant,academic.division,academic.programme);
 const programmeName=(id:string)=>id==="not-listed"?"Not listed":programmes.find(p=>p.id===id)?.label??"Not given";
 const describeChoice=(choice:AcademicChoice)=>programmeName(choice.programme)+(programmes.find(p=>p.id===choice.programme)?.retired?" (retired)":"")+" · "+(choice.year||"Year not given")+" · "+(choice.schedule||"Schedule not given");
 const describe=(r:ExampleRequest)=>describeChoice(r.academic);
 const rows=pendingRows(state,tenant,filter),complete=state.requests.filter(r=>r.tenant===tenant&&r.status!=="pending"),ownNew=state.requests.filter(r=>r.tenant===tenant&&r.id.startsWith("sample-"));
 const allSampled=exampleApplicants(tenant);
 const submitDisabled=ownNew.some(r=>r.id==="sample-"+sample);
 function startEdit(row:ExampleRequest){const selectedSample=row.id.slice("sample-".length);if(row.status!=="pending"||row.evidence!=="missing"||!allSampled.some(a=>a.id===selectedSample))return;const o=fixtureOptions(state,tenant,row.academic.division,row.academic.programme);const retired=row.academic.programme!==""&&row.academic.programme!=="not-listed"&&!o.programmes.some(p=>p.id===row.academic.programme);setSample(selectedSample);setAcademic(retired?{...row.academic,programme:"",schedule:""}:{...row.academic});setEditing({id:row.id,sample:selectedSample,requestVersion:row.version,base:state.revision});setStatus(retired?"Earlier programme retired. Choose a current or not-listed programme before saving.":"Correct the pending sample details. Nothing is saved yet.");requestAnimationFrame(()=>document.getElementById("division")?.focus());}
 function stopEdit(){setEditing(null);setAcademic(blank());setStatus("Unsaved sample correction discarded.");}
 const title=screen==="catalogue"?"Academic catalogue":screen==="request"?"Example membership request":"Fictional review queue";
 const updateFilter=(patch:Partial<ExampleFilter>)=>{setFilter(prev=>({...prev,...patch}));clear()};
 const updateAcademic=(patch:Partial<AcademicChoice>)=>setAcademic(prev=>({...prev,...patch}));
 const handleReset=async()=>{await change({type:"reset"},"All invented examples reset.");clearInputs(tenant);};
 return <div className="min-h-screen bg-slate-50 text-slate-950">
 <header className="bg-slate-900 px-4 py-4 text-white"><div className="mx-auto max-w-6xl"><p className="text-xl font-bold">CampusHub</p><p className="text-sm text-slate-200">Isolated fictional local app · Not the pilot</p></div></header>
 <div className="mx-auto grid max-w-6xl min-w-0 gap-4 p-3 md:grid-cols-[15rem_minmax(0,1fr)] md:p-6">
  <aside className="min-w-0 self-start rounded-xl border border-slate-200 bg-white p-4">
   <SelectField id="university" label="Example university" value={tenant} onChange={t=>void switchTo(t as ExampleTenant)} options={EXAMPLE_UNIVERSITIES.map(u=>opt(u.id,u.id==="alpha"?"Lakeview":"Hillcrest"))}/>
   <p className="my-2 text-sm text-slate-700 wrap-anywhere">{EXAMPLE_UNIVERSITIES.find(u=>u.id===tenant)?.label}</p>
   <nav aria-label="Rehearsal views" className="hidden space-y-2 md:block">{screens.map(s=><button key={s.id} className={btn+" block w-full text-left "+(s.id===screen?"bg-teal-100":"bg-white")} aria-current={s.id===screen?"page":undefined} onClick={()=>go(s.id)}>{s.label}</button>)}</nav>
   <div className="md:hidden"><SelectField id="screen" label="Rehearsal view" value={screen} onChange={v=>go(v as Screen)} options={screens.map(s=>opt(s.id,s.short))}/></div>
   <p className="mt-4 text-sm text-slate-600">Fixed invented records persist only in the disposable fixture, not in CampusHub accounts or databases.</p>
   <div className="mt-3 grid gap-2"><button disabled={busy} className={btn} onClick={()=>void refresh()}>Refresh example</button><button disabled={busy} className={btn} onClick={()=>void handleReset()}>Reset all examples</button></div>
  </aside>
  <main className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 wrap-anywhere sm:p-6" aria-busy={busy}>
   <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm leading-6 text-amber-950">Only invented samples. No actual account, contact, permission or university membership is created. Your example access stays public-only.</p>
   <p ref={message} tabIndex={-1} role="status" className={status?"mb-4 rounded-lg bg-teal-50 p-3 text-sm text-teal-950 focus-visible:outline-2":""}>{status}</p>
   <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold focus-visible:outline-2 sm:text-3xl">{title}</h1>
   {screen==="catalogue"&&<>
    <p className="my-3 text-sm text-slate-700">Add a fixed programme, rename or retire existing examples without breaking older request references.</p>
    <Card title="Add the fixed example"><div className="my-3"><SelectField id="add-division" label="Academic unit" value={division} onChange={setDivision} options={opts.divisions}/></div><p className="text-sm text-slate-600">Example Digital Media · Day / Evening</p><button disabled={busy} className={primary+" mt-3"} onClick={()=>void change({type:"add",tenant,division,preset:"media"},"Example programme added.")}>Add example</button></Card>
    <h2 className="mb-3 mt-5 text-lg font-semibold">Programmes</h2><div className="grid gap-3">{programmes.map(p=><Card key={p.id} title={p.label}><p className="mt-2 text-sm text-slate-600">{p.schedules.join(" / ")} · {p.retired?"Retired — retained for previous requests":"Current"}</p>{!p.retired&&<div className="mt-3 flex flex-wrap gap-2"><button disabled={busy} className={btn} onClick={()=>void change({type:"rename",tenant,programme:p.id,preset:"rename"},"Example name updated; earlier references remain.")}>Rename example</button><button disabled={busy} className={btn} onClick={()=>void change({type:"retire",tenant,programme:p.id},"Example retired; new requests cannot select it.")}>Retire example</button></div>}</Card>)}</div>
   </>}
   {screen==="request"&&<>
    <p className="my-3 font-semibold text-teal-900">Public-only example access · choosing a university does not prove membership.</p>
    <p className="mb-4 text-sm text-slate-700">Choose an invented applicant. Academic details are optional at the request stage; no contact information is collected.</p>
    <SelectField id="sample" label="Fictional applicant" value={sample} onChange={setSample} options={allSampled} disabled={!!editing||busy}/>{editing&&<p className="mt-2 rounded-lg bg-teal-50 p-3 text-sm font-semibold text-teal-950">Editing pending example · details version {editing.requestVersion}. No new evidence or membership is created.</p>}
    <div className="my-4 grid gap-3 sm:grid-cols-2">
     <SelectField id="division" label="Academic unit (optional)" value={academic.division} onChange={v=>updateAcademic({division:v,programme:"",schedule:""})} options={[opt("","Not given"),...opts.divisions]}/>
     <SelectField id="programme" label="Programme (optional)" value={academic.programme} onChange={v=>updateAcademic({programme:v,schedule:""})} options={[opt("","Not given"),...opts.programmes.map(p=>opt(p.id,p.label)),opt("not-listed","Not listed")]}/>
     <SelectField id="year" label="Admission year (optional)" value={academic.year} onChange={v=>updateAcademic({year:v})} options={[opt("","Not given"),...EXAMPLE_YEARS.map(y=>opt(y,y))]}/>
     <SelectField id="schedule" label="Schedule (optional)" value={academic.schedule} onChange={v=>updateAcademic({schedule:v})} options={[opt("","Not given"),...opts.schedules.map(s=>opt(s,s))]}/>
    </div>
    <Card title={editing?"Correction summary":"Request summary"}><p className="mt-2 text-sm">{programmeName(academic.programme)} · {academic.year||"Year not given"} · {academic.schedule||"Schedule not given"}</p>{editing?<div className="mt-3 flex flex-wrap gap-2"><button disabled={busy} className={primary} onClick={()=>void change({type:"edit-request",tenant,sample:editing.sample,requestId:editing.id,requestVersion:editing.requestVersion,academic},"Sample corrections saved. Request is still pending and evidence is unchanged.",editing.base,()=>{setEditing(null);setAcademic(blank());})}>Save sample corrections</button><button disabled={busy} className={btn} onClick={stopEdit}>Cancel correction</button></div>:<button disabled={busy||submitDisabled} className={primary+" mt-3"} onClick={()=>void change({type:"request",tenant,sample,academic},"Pending example request saved. No actual membership.")}>Create sample request</button>}</Card>
    <h2 className="mb-3 mt-5 text-lg font-semibold">New example requests</h2><div className="grid gap-3">{ownNew.length?ownNew.map(r=><Card key={r.id} title={r.label}><p className="mt-2 text-sm">{describe(r)}</p><p className="mt-2 font-semibold text-teal-900">Pending example · missing evidence</p><p className="mt-2 text-sm">Details version {r.version}</p>{r.history.length>0&&<details className="mt-3 rounded-lg border border-slate-200 p-3"><summary className="cursor-pointer font-semibold">Earlier choices</summary><p className="mt-2 text-xs text-slate-600">Current catalogue labels shown; original choices remain referenced.</p><ul className="mt-2 space-y-2 text-sm">{r.history.map(h=><li key={h.version}>Version {h.version}: {describeChoice(h.academic)}</li>)}</ul></details>}{r.status==="pending"&&r.evidence==="missing"&&<button disabled={busy||!!editing} className={btn+" mt-3"} onClick={()=>startEdit(r)}>Edit pending sample</button>}</Card>):<p className="text-sm text-slate-700">No new requests in this university example.</p>}</div>
   </>}
   {screen==="queue"&&<>
    <p className="my-3 text-sm text-slate-700">Only premarked ready examples can be selected. Missing evidence and conflicts stay pending. This is not an authority model.</p>
    <div className="grid gap-3 sm:grid-cols-2">
     <SelectField id="filter-programme" label="Programme filter" value={filter.programme} onChange={v=>updateFilter({programme:v})} options={[opt("","All"),...programmes.map(p=>opt(p.id,p.label+(p.retired?" (retired)":""))),opt("not-listed","Not listed")]}/>
     <SelectField id="filter-year" label="Admission year filter" value={filter.year} onChange={v=>updateFilter({year:v})} options={[opt("","All"),...EXAMPLE_YEARS.map(y=>opt(y,y))]}/>
    </div>
    <p className="my-2 text-sm text-slate-600">{filter.programme?programmeName(filter.programme):"All programmes"} · {filter.year||"All admission years"}</p>
    <p className="mb-2 font-semibold text-teal-900">{rows.length} pending examples</p>
    <div className="grid gap-3">{rows.length?rows.map(r=><article key={r.id} className="min-w-0 rounded-xl border border-slate-200 p-4"><div className="flex flex-wrap items-start gap-3"><input className="mt-1 h-5 w-5 shrink-0 focus-visible:outline-2" type="checkbox" id={"row-"+r.id} checked={selected.includes(r.id)} disabled={busy||r.evidence!=="ready"} onChange={e=>{const checked=e.target.checked;setSelected(prev=>checked?[...prev,r.id]:prev.filter(id=>id!==r.id));setPreview(null);}}/><label htmlFor={"row-"+r.id} className="min-w-0 basis-32 flex-1 font-semibold">{r.label}</label></div><p className="mt-2 text-sm text-slate-600">{describe(r)}</p><p className="mt-2 text-sm">{r.evidence==="ready"?"Example evidence ready":r.evidence==="missing"?"Missing evidence":"Conflict — independent review needed"}</p>{r.version>1&&<p className="mt-2 text-sm font-semibold">Details version {r.version} · corrected</p>}</article>):<p>No pending examples match these filters.</p>}</div>
    <div className="mt-3 flex flex-wrap items-center gap-2"><button className={primary} disabled={busy||selected.length===0} aria-expanded={!!preview} aria-controls="decision-preview" onClick={()=>{setPreview({revision:state.revision,ids:[...selected],filter:{...filter}});requestAnimationFrame(()=>previewHeading.current?.focus())}}>Review selection</button><span aria-live="polite">{selected.length} selected</span></div>
    {preview&&<section id="decision-preview" aria-label="Confirm illustrated decision" className="mt-3 rounded-xl border border-teal-700 bg-teal-50 p-4"><h2 ref={previewHeading} tabIndex={-1} className="font-semibold focus-visible:outline-2">Confirm illustrated decision</h2><p className="my-2">{preview.ids.map(id=>rows.find(r=>r.id===id)?.label).join(", ")} · {preview.ids.length} selected examples</p><p className="mb-3 text-sm">Only these demo rows change. No actual membership or privileges.</p><div className="flex flex-wrap gap-2"><button className={primary} disabled={busy} onClick={()=>void change({type:"decision",tenant,ids:preview.ids,filter:preview.filter,confirm:true,outcome:"illustrated-accepted"},"Illustrated acceptance saved. Public-only example access unchanged.",preview.revision)}>Illustrate accept</button><button className={btn} disabled={busy} onClick={()=>void change({type:"decision",tenant,ids:preview.ids,filter:preview.filter,confirm:true,outcome:"illustrated-declined"},"Illustrated decline saved. Public-only example access unchanged.",preview.revision)}>Illustrate decline</button><button className={btn} disabled={busy} onClick={clear}>Cancel preview</button></div></section>}
    <h2 className="mb-3 mt-5 text-lg font-semibold">Completed illustrations</h2><div className="grid gap-3">{complete.length?complete.map(r=><Card key={r.id} title={r.label}><p className="mt-2 text-sm">{r.status==="illustrated-accepted"?"Illustrated accepted":"Illustrated declined"} · No actual membership</p></Card>):<p>No completed illustrations yet.</p>}</div>
   </>}
  </main>
 </div></div>;
}
