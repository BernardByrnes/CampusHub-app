"use client";
import {useRef,useState,useEffect,useSyncExternalStore,type FormEvent} from "react";
import Link from "next/link";
import {SponsoredPlacementCard} from "./sponsorship-presentation";
import {localSponsorWindow} from "./local-sponsor-window";
import type {readLocalSponsorAdmin} from "@/server/sponsorship/local-sponsorship";
type Model=NonNullable<Awaited<ReturnType<typeof readLocalSponsorAdmin>>>;
const button="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg bg-slate-950 px-4 py-2 font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950 disabled:opacity-50";
const secondary="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-500 px-4 py-2 font-semibold text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950";
const subscribe=()=>()=>{};
const hydrated=()=>true;
const serverHydrated=()=>false;
export function LocalSponsorAdmin({model}:{model:Model}){
  const ready=useSyncExternalStore(subscribe,hydrated,serverHydrated);
  const p=model.placement,[title,setTitle]=useState(p?.card.title??model.titles[0]),[preview,setPreview]=useState(false),[affirmed,setAffirmed]=useState(false);
  const [pending,setPending]=useState(false),[error,setError]=useState(""),[uncertain,setUncertain]=useState(false);
  const inFlight=useRef(false),previewHeading=useRef<HTMLHeadingElement>(null);
  const windowInfo=localSponsorWindow({startsAt:model.startsAt,endsAt:model.endsAt,checkedAt:model.checkedAt,timezone:model.tenantTimezone,enabled:model.enabled,state:p?.state??null});
  const has=(cap:string)=>model.available.includes(cap);
  useEffect(()=>{if(preview)previewHeading.current?.focus()},[preview]);
  async function send(action:string,fields:object={}){
    if(!ready||inFlight.current||uncertain)return;
    inFlight.current=true;setPending(true);setError("");
    try{
      const r=await fetch("/api/local/sponsorship",{method:"POST",cache:"no-store",credentials:"same-origin",signal:AbortSignal.timeout(15000),
        headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({action,tenantSlug:model.tenantSlug,...fields})});
      if(!r.ok){
        if(r.status>=500||r.status===409){setUncertain(true);setError("The current placement could not be confirmed. Refresh before trying again.");}
        else setError("This request was not accepted. Check your current access, preview or authenticator code.");
        return;
      }
      const body=await r.json();
      if(body.status!=="DONE")throw Error("Unknown result");
      window.location.reload();
    }catch{setUncertain(true);setError("The current placement could not be confirmed. Refresh before trying again.")}
    finally{inFlight.current=false;setPending(false);setAffirmed(false)}
  }
  function approval(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!p||!p.preview||!affirmed||!preview)return;
    const form=e.currentTarget,code=new FormData(form).get("code");
    form.reset();
    void send("approve",{placementId:p.id,expectedVersion:p.version,proof:p.preview,affirmed:true,code});
  }
  return <section data-sponsor-admin-ready={ready?"true":"false"} className="min-w-0 rounded-xl border border-slate-200 bg-white p-5 sm:p-7">
    <noscript><p className="rounded-lg bg-amber-50 p-3">Enable JavaScript to manage the local sponsorship trial.</p></noscript>
    <p className="text-sm font-semibold text-amber-950 rounded-lg bg-amber-50 px-3 py-2">Local test · Fictional sponsor only · No live adverts or tracking</p>
    <section aria-label="Campaign display window" className="mt-4 min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm wrap-anywhere sm:p-4">
      <h2 className="text-base font-semibold">Campaign display window</h2>
      {windowInfo ? <>
        <p className="mt-2 font-semibold">{windowInfo.status}</p>
        <dl className="mt-3 grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
          <div><dt className="text-slate-600">Starts ({model.tenantTimezone})</dt><dd><time dateTime={model.startsAt}>{windowInfo.startLabel}</time></dd></div>
          <div><dt className="text-slate-600">Ends ({model.tenantTimezone})</dt><dd><time dateTime={model.endsAt}>{windowInfo.endLabel}</time></dd></div>
          <div><dt className="text-slate-600">Configured duration</dt><dd>{windowInfo.duration}</dd></div>
          <div><dt className="text-slate-600">Window timing</dt><dd>{windowInfo.timing}</dd></div>
        </dl>
        <p className="mt-3 text-xs leading-5 text-slate-600">As checked at <time dateTime={model.checkedAt}>{windowInfo.checkedLabel}</time>. This is configured timing only; actual student visibility is checked separately. Refresh to see the latest status.</p>
      </> : <p className="mt-2 text-slate-700">Window information unavailable. No student visibility can be confirmed here.</p>}
    </section>
    {model.metrics&&<section aria-label="Campaign report" className="mt-4 min-w-0 rounded-lg border border-slate-200 bg-white p-3 text-sm wrap-anywhere sm:p-4">
      <h2 className="text-lg font-semibold">Campaign report</h2>
      <p className="mt-2 text-slate-700">Fictional whole-flight example only. No real adverts, tracking, individual activity or sponsor login.</p>
      {model.metrics.status==="ready"?<>
        <dl className="mt-4 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="min-w-0 rounded-lg bg-slate-50 p-3"><dt className="font-semibold text-slate-700">Views</dt><dd className="mt-1 text-2xl font-bold">{new Intl.NumberFormat("en-GB").format(model.metrics.views)}</dd></div>
          <div className="min-w-0 rounded-lg bg-slate-50 p-3"><dt className="font-semibold text-slate-700">Clicks</dt><dd className="mt-1 text-2xl font-bold">{new Intl.NumberFormat("en-GB").format(model.metrics.clicks)}</dd></div>
          <div className="min-w-0 rounded-lg bg-slate-50 p-3"><dt className="font-semibold text-slate-700">Click-through rate</dt><dd className="mt-1 text-2xl font-bold">{new Intl.NumberFormat("en-GB",{style:"percent",maximumFractionDigits:1}).format(model.metrics.clickThroughRate)}</dd></div>
        </dl>
        <p className="mt-3 text-xs leading-5 text-slate-600">Views are eligible recorded impressions. Clicks count an eligible impression once if clicked. Rate = clicks divided by views. Staff, preview and automated facts are excluded.</p>
      </>:<p className="mt-3 rounded-lg bg-slate-100 p-3 font-semibold">{model.metrics.status==="suppressed"?"Report withheld: not enough fictional audience evidence to share totals.":model.metrics.status==="pending"?"Report may be available after the campaign ends if coverage is complete.":"A verified complete fictional report is unavailable."}</p>}
    </section>}
    {!model.enabled&&<p role="status" className="mt-4 rounded-lg bg-slate-100 p-3">Sponsorship is disabled. Existing approved placements may still be suspended.</p>}
    {error&&<p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-red-950">{error}</p>}
    {uncertain&&<button type="button" className={secondary+" mt-3"} onClick={()=>window.location.reload()}>Refresh</button>}
    {!model.sponsor ? <div className="mt-6 grid gap-4">
      <h2 className="text-xl font-bold">Create sponsor</h2><p>Trial sponsor: <strong>{model.sponsorName}</strong> · Cinema</p>
      <button type="button" className={button} disabled={!ready||pending||uncertain||!model.enabled||!has("sponsor.manage")} onClick={()=>void send("createSponsor")}>Create sponsor</button>
    </div> : <div className="mt-6">
      <p className="text-sm text-slate-600">Sponsor</p><h2 className="text-xl font-bold wrap-anywhere">{model.sponsor.name}</h2>
      {(!p||p.state==="draft")&&!preview&&<div className="mt-6 grid gap-4">
        <h2 className="text-xl font-semibold">{p?"Edit saved draft":"Create placement draft"}</h2>
        {p&&<p role="status">Saved draft · Revision {p.version}</p>}
        <label className="grid gap-2 font-medium">Placement title
          <select className="min-h-12 min-w-0 w-full rounded-lg border border-slate-500 bg-white px-3 text-base" value={title} disabled={!ready||pending} onChange={e=>setTitle(e.target.value)}>
            {model.titles.map(t=><option key={t}>{t}</option>)}
          </select>
        </label>
        <p className="text-sm leading-6 text-slate-700">Audience: entire university. The fixture includes its own fictional creative and inert destination.</p>
        <button type="button" className={button} disabled={!ready||pending||uncertain||!model.enabled||!has("sponsor.placement_create")}
          onClick={()=>void(p?send("change",{placementId:p.id,expectedVersion:p.version,title}):send("draft",{sponsorId:model.sponsor!.id,title}))}>{p?"Save draft changes":"Create draft"}</button>
        {p?.preview&&<button type="button" className={secondary} disabled={!ready||pending||uncertain||title!==p.card.title} onClick={()=>{setPreview(true);setAffirmed(false);setError("")}}>Preview saved placement</button>}
      </div>}
      {p?.state==="draft"&&preview&&<div className="mt-6 grid gap-4">
        <h2 ref={previewHeading} tabIndex={-1} className="text-2xl font-bold focus-visible:outline-2">Review placement · Revision {p.version}</h2>
        <SponsoredPlacementCard card={p.card}/>
        <p className="text-sm leading-6 text-slate-700">This exact fictional preview will appear to eligible students at this university during the test. The external action is disabled.</p>
        <form method="post" onSubmit={approval} className="grid gap-4">
          <label className="flex items-start gap-3 rounded-lg border border-slate-400 p-3 text-sm"><input type="checkbox" className="mt-1 size-5 shrink-0" checked={affirmed}
            onChange={e=>setAffirmed(e.target.checked)} disabled={!ready||pending} required/><span>I affirm this exact test placement follows the fictional approved template.</span></label>
          <label className="grid gap-2 font-medium">Current authenticator code<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" disabled={!ready||pending} required
            className="min-h-12 min-w-0 rounded-lg border border-slate-500 px-3 text-base"/></label>
          <button type="submit" className={button} disabled={!ready||pending||uncertain||!affirmed||!model.enabled||!has("sponsor.placement_approve")||!has("sponsor.placement_create")}>Publish test placement</button>
          <button type="button" className={secondary} onClick={()=>{setPreview(false);setAffirmed(false);setError("")}} disabled={!ready||pending}>Back to draft</button>
        </form>
      </div>}
      {p&&p.state!=="draft"&&<div className="mt-6 grid gap-4">
        <h2 className="text-2xl font-bold">{p.state==="approved"?"Published in local test":"Suspended in local test"}</h2>
        <p role="status">Revision {p.version} · {p.state==="approved"?"Approval recorded. Student visibility depends on current eligibility.":"No student placement is served."}</p>
        <SponsoredPlacementCard card={p.card}/>
        {p.state==="approved"&&<button type="button" className={secondary} disabled={!ready||pending||uncertain||!has("sponsor.placement_suspend")}
          onClick={()=>void send("suspend",{placementId:p.id,expectedVersion:p.version})}>Suspend placement</button>}
      </div>}
    </div>}
    {pending&&<p role="status" className="mt-3">Checking…</p>}
    <Link href={"/?tenant="+encodeURIComponent(model.tenantSlug)} prefetch={false} className="mt-6 inline-flex min-h-11 items-center font-semibold underline">Campus Home</Link>
  </section>
}
