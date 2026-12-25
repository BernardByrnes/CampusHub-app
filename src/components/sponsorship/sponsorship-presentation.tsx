"use client";
import {useEffect,useId,useRef} from "react";
import type {SponsorshipCard} from "@/domain/sponsorship/sponsorship";

// Presentation only. The card accepts an already scoped projection. The Admin
// rehearsal consumes mock external state; no server auth, policy, media, metrics,
// storage, destination navigation, publication action or mounted route here.
const action="inline-flex min-h-11 min-w-11 w-full items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-600 sm:w-auto";
const secondary=action+" border border-slate-300 bg-white text-slate-900 hover:bg-slate-100";
const primary=action+" bg-emerald-800 text-white hover:bg-emerald-900";
const input="min-h-11 w-full min-w-0 rounded-lg border border-slate-400 bg-white px-3 py-2 text-base text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-900";
const heading="rounded-sm text-2xl font-bold tracking-tight text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950";
export function SponsoredPlacementCard({card,onCta}:Readonly<{card:SponsorshipCard;onCta?:()=>void}>){
  const id=useId();
  return <article aria-labelledby={id+"-label "+id+"-sponsor "+id+"-title"} className="min-w-0 overflow-hidden rounded-xl border border-violet-300 bg-violet-50/60 text-slate-950">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-violet-200 bg-violet-100 px-4 py-3">
      <span id={id+"-label"} className="rounded-md border border-violet-400 bg-white px-2 py-1 text-sm font-bold text-violet-950">{card.label}</span>
      <span id={id+"-sponsor"} className="min-w-0 wrap-anywhere text-sm font-semibold text-violet-950">{card.sponsorName}</span>
    </div>
    <div className="flex min-w-0 flex-col gap-4 p-4 sm:flex-row sm:items-start">
      {/* Fictional decorative placeholder: no real creative transport or image URL. */}
      <div aria-hidden="true" className="flex h-20 w-full shrink-0 items-center justify-center rounded-lg bg-violet-950 text-violet-100 sm:h-24 sm:w-28">
        <svg viewBox="0 0 100 60" className="h-16 w-24" fill="none">
          <path d="M15 16h70v11a8 8 0 0 0 0 16v5H15v-8a8 8 0 0 0 0-16v-8Z" stroke="currentColor" strokeWidth="2.5"/>
          <path d="M60 16v32" stroke="currentColor" strokeWidth="2" strokeDasharray="4 4"/>
          <path d="m37 24 12 8-12 8V24Z" fill="currentColor"/>
        </svg>
      </div>
      <div className="min-w-0 flex-1">
        <h3 id={id+"-title"} className="wrap-anywhere text-xl font-semibold leading-snug tracking-tight text-slate-950">{card.title}</h3>
        <button type="button" aria-describedby={id+"-label "+id+"-sponsor"} className={secondary+" mt-3 border-violet-400 text-violet-950"} onClick={onCta} disabled={!onCta}>{card.ctaLabel}</button>
        <div className="mt-4 text-sm leading-6 text-slate-700">
          <p className="font-semibold">Why am I seeing this?</p>
          <p>{card.audienceExplanation}</p>
        </div>
      </div>
    </div>
  </article>;
}

export type SponsorshipRehearsalDraft=Readonly<{
  sponsorName:string;category:string;title:string;ctaLabel:string;destinationUrl:string;
  audience:"university"|"campus";startsOn:string;endsOn:string;
}>;
export type SponsorshipRehearsalState=Readonly<{
  stage:"draft"|"preview"|"published"|"suspended";draft:SponsorshipRehearsalDraft;revision:number;
  previewRevision:number|null;card:SponsorshipCard|null;policy:"eligible"|"blocked"|"unknown"|"stale";affirmed:boolean;
}>;
type Actions=Readonly<{
  onChange:(field:keyof SponsorshipRehearsalDraft,value:string)=>void;onPreview:()=>void;onEdit:()=>void;
  onAffirm:(value:boolean)=>void;onPublish:()=>void;onSuspend:()=>void;
}>;
const stageHeading={draft:"Draft placement",preview:"Review placement",published:"Published in demo only",suspended:"Suspended in demo"} as const;
export function SponsorshipAdminRehearsal({state,onChange,onPreview,onEdit,onAffirm,onPublish,onSuspend}:Readonly<{state:SponsorshipRehearsalState}>&Actions){
  const id=useId(),stageRef=useRef<HTMLHeadingElement>(null);
  const {stage,draft,revision,previewRevision,card,policy,affirmed}=state;
  const previousStage=useRef(stage);
  useEffect(()=>{
    if(previousStage.current!==stage)stageRef.current?.focus();
    previousStage.current=stage;
  },[stage]);
  const exactPreview=stage==="preview"&&previewRevision===revision&&card!==null&&policy==="eligible";
  const ready=Object.values(draft).every(value=>typeof value==="string"&&value.trim().length>0);
  const field=(key:keyof SponsorshipRehearsalDraft,label:string,type="text")=>
    <label className="block min-w-0 space-y-1.5 text-sm font-semibold text-slate-800" htmlFor={id+"-field-"+key}>
      <span>{label}</span>
      <input id={id+"-field-"+key} type={type} className={input} value={draft[key]} onChange={event=>onChange(key,event.target.value)}/>
    </label>;
  const showPolicy=policy==="blocked"?"Blocked in demo — this placement cannot be published.":
    policy==="unknown"?"Safety check unavailable in demo — publishing is held.":
    policy==="stale"||previewRevision!==revision?"Preview is out of date. Return to the draft and preview again.":
    !card?"Preview unavailable. Return to draft.":"Fictional example checks complete. No real safety or authority approval.";
  return <section aria-labelledby={id+"-title"} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
    <header className="mb-5 border-b border-slate-200 pb-4">
      <p className="text-sm font-bold text-emerald-900">CampusHub · Example University</p>
      <h1 id={id+"-title"} className="mt-1 text-3xl font-bold tracking-tight text-slate-950">Sponsorship rehearsal</h1>
      <p className="mt-2 text-sm leading-6 text-slate-700"><strong>Fictional rehearsal.</strong> Nothing is published, no account or real advert is used.</p>
    </header>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className={heading} ref={stageRef} tabIndex={-1}>{stageHeading[stage]}</h2>
      <span className="rounded-full border border-slate-300 bg-slate-50 px-3 py-1 text-sm font-semibold text-slate-800">Revision {revision}</span>
    </div>
    {stage==="draft" ? <>
      <p className="mt-2 text-sm leading-6 text-slate-700">Create a simple placement for a fictional sponsor. This example uses a Discover card.</p>
      <fieldset className="mt-5 grid min-w-0 gap-4 sm:grid-cols-2">
        <legend className="sr-only">Fictional draft fields</legend>
        {field("sponsorName","Sponsor name")}
        <label htmlFor={id+"-category"} className="block min-w-0 space-y-1.5 text-sm font-semibold text-slate-800">
          <span>Category</span>
          <select id={id+"-category"} className={input} value={draft.category} onChange={event=>onChange("category",event.target.value)}>
            <option value="cinema">Cinema (example)</option><option value="food">Food (example)</option><option value="telecom">Telecom (example)</option>
          </select>
        </label>
        {field("title","Placement title")}{field("ctaLabel","Call to action")}
        <div className="min-w-0 sm:col-span-2">{field("destinationUrl","Destination URL","url")}
          <p className="mt-1 text-sm text-slate-600">Fictional HTTPS address; it will not open or be checked online.</p>
        </div>
        <label htmlFor={id+"-audience"} className="block min-w-0 space-y-1.5 text-sm font-semibold text-slate-800 sm:col-span-2">
          <span>Audience</span>
          <select id={id+"-audience"} className={input} value={draft.audience} onChange={event=>onChange("audience",event.target.value)}>
            <option value="university">Entire Example University</option><option value="campus">Example Main Campus</option>
          </select>
        </label>
        {field("startsOn","Start date","date")}{field("endsOn","End date","date")}
      </fieldset>
      <div className="mt-5 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-sm leading-6 text-slate-700">
        <strong>Creative:</strong> fictional illustration included for this rehearsal. No upload or external image.
      </div>
      <button type="button" className={primary+" mt-5"} onClick={onPreview} disabled={!ready}>Preview placement</button>
    </> : stage==="preview" ? <>
      <p className="mt-2 text-sm text-slate-700">Review the exact fictional content students would see.</p>
      <div className="mt-4">{card && <SponsoredPlacementCard card={card}/>}</div>
      <dl className="mt-4 grid min-w-0 gap-3 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-2">
        <div className="min-w-0"><dt className="font-semibold">Category</dt><dd className="wrap-anywhere text-slate-700">{draft.category}</dd></div>
        <div className="min-w-0"><dt className="font-semibold">Flight dates (example)</dt><dd className="wrap-anywhere text-slate-700">{draft.startsOn} to {draft.endsOn}</dd></div>
        <div className="min-w-0 sm:col-span-2"><dt className="font-semibold">Destination (not a link)</dt><dd className="wrap-anywhere text-slate-700">{draft.destinationUrl}</dd></div>
      </dl>
      <p role="status" className="mt-4 rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm font-medium leading-6 text-slate-800">{showPolicy}</p>
      <label htmlFor={id+"-affirmation"} className="mt-4 flex min-h-14 cursor-pointer items-start gap-3 rounded-lg border border-slate-300 p-3 text-sm leading-6 text-slate-900 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-slate-950">
        <input id={id+"-affirmation"} type="checkbox" className="mt-1 size-5 shrink-0 accent-emerald-800" checked={exactPreview&&affirmed} disabled={!exactPreview} onChange={event=>onAffirm(event.target.checked)}/>
        <span>I have checked this exact preview, including the sponsor, creative, category, destination, audience and dates.</span>
      </label>
      <p className="mt-2 text-sm leading-6 text-slate-700">An actual placement requires a fresh secure confirmation at publication. No security check is performed here.</p>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        <button className={secondary} type="button" onClick={onEdit}>Back to draft</button>
        <button className={primary} type="button" onClick={onPublish} disabled={!exactPreview||!affirmed}>Publish demo placement</button>
      </div>
    </> : stage==="published" ? <>
      <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm leading-6 text-emerald-950">The fictional placement is shown in the student example. No actual advert or delivery.</p>
      <div className="mt-4">{card&&<SponsoredPlacementCard card={card}/>}</div>
      <button type="button" className={secondary+" mt-5 border-rose-300 text-rose-900"} onClick={onSuspend}>Suspend demo placement</button>
    </> : <>
      <p role="status" className="mt-4 rounded-lg border border-slate-300 bg-slate-50 p-3 text-sm leading-6 text-slate-800">The fictional placement is no longer shown. A new draft and approval would be needed for a future placement.</p>
    </>}
  </section>;
}
