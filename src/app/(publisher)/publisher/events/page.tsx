import type { Metadata } from "next";
import { connection } from "next/server";
import { cookies,headers } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { isUuid } from "@/domain/identifiers/uuid";
import { isValidTenantSlug } from "@/domain/tenancy/tenant";
import { isIsolatedEventEngineeringWorkspace } from "@/server/events/event-engineering-workspace";
import { PublicationWorkspaceContext } from "@/components/publisher/publication-management-page";
import { EventDraftForm,type EventEditorState } from "@/components/publisher/event-draft-form";
import { parsePublisherEventDraftForm } from "@/components/publisher/event-draft-fields";
import { EventPublishForm,type EventPublishState } from "@/components/publisher/event-publish-form";
import { parseOrdinaryEventPublishForm } from "@/domain/events/ordinary-event-publish";
import { localEventPublicationExercise } from "@/server/events/local-event-publish-fixture";
import { localEventAttributionFixture } from "@/server/events/local-event-attribution-fixture";
import { parseAttributionChoice } from "@/domain/events/ordinary-event-attribution";
import { EventAttributionForm,type EventAttributionState } from "@/components/publisher/event-attribution-form";
import { localEventCancelFixture } from "@/server/events/local-event-cancel-fixture";
import { EventCancelForm,type EventCancelState } from "@/components/publisher/event-cancel-form";
import {parseOrdinaryEventCancelForm} from "@/domain/events/ordinary-event-cancel";
import {localEventChangeFixture} from "@/server/events/local-event-change-fixture";
import {localEventChangeReliabilityFixture} from "@/server/events/local-event-change-reliability-fixture";
import {EventPostponeForm,type EventPostponeState} from "@/components/publisher/event-postpone-form";
import {parseOrdinaryEventPostponeForm} from "@/domain/events/ordinary-event-postpone";

export const metadata:Metadata={title:"Manage events | CampusHub",robots:{index:false,follow:false}};
const route="/publisher/events",linkClass="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2";
function Unavailable(){
  return <main className="mx-auto max-w-2xl px-4 py-12 text-slate-950"><h1 className="text-3xl font-semibold">Event management unavailable</h1>
    <p className="mt-3 text-slate-600">This local workspace requires an authorized Publisher session and the selected university.</p>
    <div className="mt-6 flex flex-wrap gap-3"><Link href="/sign-in" prefetch={false} className={linkClass}>Sign in</Link><Link href="/" prefetch={false} className={linkClass}>CampusHub home</Link></div></main>;
}
export default async function PublisherEventsRoute({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
  await connection();
  if(!isIsolatedEventEngineeringWorkspace())return <Unavailable/>;
  const tenantSlug=(await cookies()).get("campushub-selected-tenant")?.value;
  if(!tenantSlug||!isValidTenantSlug(tenantSlug))return <Unavailable/>;
  const params=await searchParams??{},draftId=params.draft,afterId=params.after,create=params.create,publishId=params.publish,attribution=params.attribution,cancel=params.cancel,postpone=params.postpone;
  const localPublish=localEventPublicationExercise(),localAttribution=localEventAttributionFixture(),localCancel=localEventCancelFixture(),localChange=localEventChangeFixture()??localEventChangeReliabilityFixture();
  if(Object.keys(params).some(k=>!["draft","after","create",...(localPublish?["publish"]:[]),...(localAttribution?["attribution"]:[]),...(localCancel?["cancel"]:[]),...(localChange?["postpone"]:[])].includes(k))||
    (draftId!==undefined&&(typeof draftId!=="string"||!isUuid(draftId)))||
    (afterId!==undefined&&(typeof afterId!=="string"||!isUuid(afterId)))||
    (publishId!==undefined&&(typeof publishId!=="string"||!isUuid(publishId)))||
    (create!==undefined&&create!=="1")||(attribution!==undefined&&(!localAttribution||(attribution!=="1"&&attribution!=="review")))||
    (cancel!==undefined&&(!localCancel||cancel!=="1"))||(postpone!==undefined&&(!localChange||postpone!=="1"))||
    [draftId,afterId,create,publishId,attribution,cancel,postpone].filter(v=>v!==undefined).length>1)return <Unavailable/>;
  if(postpone==="1"){
    const {readPublisherEventPostponement}=await import("@/server/events/publisher-event-drafts");
    const preview=await readPublisherEventPostponement(await headers(),tenantSlug);
    if(!preview)return <Unavailable/>;
    const slug=tenantSlug,id=preview.id,version=preview.version;
    async function postponeEvent(_previous:EventPostponeState,form:FormData):Promise<EventPostponeState>{
      "use server";
      if(!isIsolatedEventEngineeringWorkspace()||!(localEventChangeFixture()??localEventChangeReliabilityFixture())||(await cookies()).get("campushub-selected-tenant")?.value!==slug)redirect(route);
      const command=parseOrdinaryEventPostponeForm(id,version,form);if(!command)return "invalid";
      const {postponePublisherEvent}=await import("@/server/events/publisher-event-drafts");
      const outcome=await postponePublisherEvent(await headers(),slug,command);
      if(outcome.outcome==="POSTPONED")redirect(route+"?postpone=1");
      if(outcome.code==="PERMISSION_DENIED")redirect(route);
      if(outcome.code==="VERSION_CONFLICT"||outcome.code==="INVALID_STATE"||outcome.code==="NOT_FOUND")return "conflict";
      return outcome.code==="INVALID_INPUT"||outcome.code==="NOT_READY"?"invalid":"failed";
    }
    return <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <PublicationWorkspaceContext tenantDisplayName={preview.tenantDisplayName}/>
      <Link href={route} prefetch={false} className="inline-flex min-h-12 items-center text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2">Back to events</Link>
      <EventPostponeForm key={id+":"+version} preview={preview} action={postponeEvent}/>
    </main>;
  }
  if(cancel==="1"){
    const {readPublisherEventCancellation}=await import("@/server/events/publisher-event-drafts");
    const preview=await readPublisherEventCancellation(await headers(),tenantSlug);
    if(!preview)return <Unavailable/>;
    const slug=tenantSlug,id=preview.id,version=preview.version;
    async function cancelEvent(_previous:EventCancelState,form:FormData):Promise<EventCancelState>{
      "use server";
      if(!isIsolatedEventEngineeringWorkspace()||!localEventCancelFixture()||(await cookies()).get("campushub-selected-tenant")?.value!==slug)redirect(route);
      const command=parseOrdinaryEventCancelForm(id,version,form);if(!command)return "invalid";
      const {cancelPublisherEvent}=await import("@/server/events/publisher-event-drafts");
      const outcome=await cancelPublisherEvent(await headers(),slug,command);
      if(outcome.outcome==="CANCELLED")redirect(route+"?cancel=1");
      if(outcome.code==="PERMISSION_DENIED")redirect(route);
      if(outcome.code==="VERSION_CONFLICT"||outcome.code==="INVALID_STATE"||outcome.code==="NOT_FOUND")return "conflict";
      return outcome.code==="INVALID_INPUT"?"invalid":"failed";
    }
    return <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <PublicationWorkspaceContext tenantDisplayName={preview.tenantDisplayName}/>
      <Link href={route} prefetch={false} className="inline-flex min-h-12 items-center text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2">Back to events</Link>
      <EventCancelForm key={id+":"+version} preview={preview} action={cancelEvent}/>
    </main>;
  }
  if(attribution==="1"||attribution==="review"){
    const {readPublisherEventAttribution}=await import("@/server/events/publisher-event-drafts");
    const saved=await readPublisherEventAttribution(await headers(),tenantSlug);
    if(!saved||(attribution==="review"&&!saved.selected))return <Unavailable/>;
    const slug=tenantSlug,id=saved.id,version=saved.version;
    async function saveAttribution(_previous:EventAttributionState,form:FormData):Promise<EventAttributionState>{
      "use server";
      if(!isIsolatedEventEngineeringWorkspace()||!localEventAttributionFixture()||(await cookies()).get("campushub-selected-tenant")?.value!==slug)redirect(route);
      const choice=parseAttributionChoice(form);if(!choice)return "invalid";
      const {savePublisherEventAttribution}=await import("@/server/events/publisher-event-drafts");
      const result=await savePublisherEventAttribution(await headers(),slug,id,version,choice);
      if(result.outcome==="SAVED")redirect(route+"?attribution=1");
      if(result.code==="PERMISSION_DENIED")redirect(route);
      if(result.code==="VERSION_CONFLICT"||result.code==="INVALID_STATE"||result.code==="NOT_FOUND")return "conflict";
      return result.code==="INVALID_INPUT"||result.code==="NOT_READY"?"invalid":"failed";
    }
    async function publishAttribution(_previous:EventPublishState,form:FormData):Promise<EventPublishState>{
      "use server";
      if(!isIsolatedEventEngineeringWorkspace()||!localEventAttributionFixture()||(await cookies()).get("campushub-selected-tenant")?.value!==slug)redirect(route);
      const command=parseOrdinaryEventPublishForm(id,version,form);if(!command)return "invalid";
      const {publishPublisherEventAttribution}=await import("@/server/events/publisher-event-drafts");
      const outcome=await publishPublisherEventAttribution(await headers(),slug,command);
      if(outcome.outcome==="PUBLISHED")return "published";
      if(outcome.code==="PERMISSION_DENIED")redirect(route);
      if(outcome.code==="VERSION_CONFLICT"||outcome.code==="INVALID_STATE"||outcome.code==="NOT_FOUND")return "conflict";
      return outcome.code==="INVALID_INPUT"||outcome.code==="NOT_READY"?"invalid":"failed";
    }
    return <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <PublicationWorkspaceContext tenantDisplayName={saved.tenantDisplayName}/>
      <Link href={route} prefetch={false} className="inline-flex min-h-12 items-center text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2">Back to events</Link>
      {attribution==="review"?<EventPublishForm key={id+":"+version} draft={saved.draft} version={version} campusLabel={saved.campusLabel} organiserLabel={saved.organiserName} action={publishAttribution}/>:
        <>
          <p className="mt-2 text-sm text-slate-600">Local test · Fictional existing label only.</p>
          <EventAttributionForm key={id+":"+version} title={saved.draft.title} version={version} organiserName={saved.organiserName} selected={saved.selected} action={saveAttribution}/>
          {saved.selected&&<div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4">
            <p className="text-sm text-slate-700 wrap-anywhere">Saved organiser: <strong>{saved.organiserName}</strong></p>
            <Link className={linkClass} href={route+"?attribution=review"} prefetch={false}>Review attributed event to publish</Link></div>}
        </>}
    </main>;
  }
  if(typeof publishId==="string"){
    const {readPublisherEventPublishPreview}=await import("@/server/events/publisher-event-drafts");
    const preview=await readPublisherEventPublishPreview(await headers(),tenantSlug,publishId);
    if(!preview||preview.id!==publishId)return <Unavailable/>;
    const slug=tenantSlug,id=preview.id,version=preview.version;
    async function publish(_previous:EventPublishState,form:FormData):Promise<EventPublishState>{
      "use server";
      if(!isIsolatedEventEngineeringWorkspace()||!localEventPublicationExercise()||(await cookies()).get("campushub-selected-tenant")?.value!==slug)redirect(route);
      const command=parseOrdinaryEventPublishForm(id,version,form);
      if(!command)return "invalid";
      const {publishPublisherEventDraft}=await import("@/server/events/publisher-event-drafts");
      const outcome=await publishPublisherEventDraft(await headers(),slug,command);
      if(outcome.outcome==="PUBLISHED")return "published";
      if(outcome.code==="VERSION_CONFLICT"||outcome.code==="INVALID_STATE"||outcome.code==="NOT_FOUND")return "conflict";
      if(outcome.code==="PERMISSION_DENIED")redirect(route);
      if(outcome.code==="INVALID_INPUT"||outcome.code==="NOT_READY")return "invalid";
      return "failed";
    }
    return <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <PublicationWorkspaceContext tenantDisplayName={preview.tenantDisplayName}/>
      <Link href={route} prefetch={false} className="inline-flex min-h-12 items-center text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2">Back to events</Link>
      <EventPublishForm key={id+":"+version} draft={preview.draft} version={version} campusLabel={preview.campusLabel} tenantTimezone={preview.tenantTimezone} action={publish}/>
    </main>;
  }
  const {readPublisherEventDrafts}=await import("@/server/events/publisher-event-drafts");
  const result=await readPublisherEventDrafts(await headers(),tenantSlug,draftId,afterId);
  if(result.status==="LIST"&&create===undefined&&draftId===undefined){
    const attributionDraft=localAttribution?await (await import("@/server/events/publisher-event-drafts")).readPublisherEventAttribution(await headers(),tenantSlug):null;
    const cancellation=localCancel?await (await import("@/server/events/publisher-event-drafts")).readPublisherEventCancellation(await headers(),tenantSlug):null;
    const postponement=localChange?await (await import("@/server/events/publisher-event-drafts")).readPublisherEventPostponement(await headers(),tenantSlug):null;
    return <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 text-slate-950 sm:px-8">
      <header className="mb-6 border-b border-slate-200 pb-6">
        <PublicationWorkspaceContext tenantDisplayName={result.tenantDisplayName}/>
        <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <div><p className="text-xs font-semibold uppercase tracking-widest text-slate-600">Publisher workspace</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Event drafts</h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">Prepare campus events. Drafts are not visible to students.</p></div>
          {result.campuses.length>0?<Link href={route+"?create=1"} prefetch={false} className="inline-flex min-h-12 items-center justify-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2">New event</Link>:
            <p className="text-sm text-slate-600">No active campus. New drafts are unavailable.</p>}
        </div>
      </header>
      {postponement&&<div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-sm font-medium wrap-anywhere">{postponement.postponed?"Postponed":"Published"} · {postponement.title}</p>
              <Link href={route+"?postpone=1"} prefetch={false} className={linkClass}>{postponement.postponed?"View postponement status":"Review to postpone"}</Link></div>}
        {cancellation&&<div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-sm font-medium wrap-anywhere">{cancellation.cancelled?"Cancelled":"Published"} · {cancellation.title}</p>
            <Link href={route+"?cancel=1"} prefetch={false} className={linkClass}>{cancellation.cancelled?"View cancellation status":"Review to cancel"}</Link></div>}
        {attributionDraft&&<div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-sm font-medium wrap-anywhere">Existing organiser · {attributionDraft.draft.title}</p><Link href={route+"?attribution=1"} prefetch={false} className={linkClass}>Set event organiser</Link></div>}
        <section aria-labelledby="draft-list">
        <div className="mb-4 flex items-center justify-between gap-3"><h2 id="draft-list" className="text-xl font-semibold">Drafts</h2><span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700">{result.drafts.length}{result.nextAfterId?"+":""} shown</span></div>
        {result.drafts.length===0?<p className="rounded-2xl border border-slate-200 bg-white p-6 text-sm leading-6 text-slate-600">{afterId?"No older drafts on this page.":"No ordinary event drafts yet. Create an event to get started."}</p>:
          <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
            {result.drafts.map(draft=><li key={draft.id} className="flex flex-wrap items-center justify-between gap-4 p-5 sm:flex-nowrap">
              <div className="min-w-0 flex-1"><p className="text-xs font-medium text-slate-600">Draft · Version {draft.version}</p>
                <h3 className="mt-1 wrap-anywhere text-lg font-semibold">{draft.title}</h3>
                <p className="mt-1 wrap-anywhere text-sm text-slate-600">{draft.campusLabel} · {draft.startsAt.toISOString().slice(0,16).replace("T"," ")} UTC</p>
              </div><div className="flex min-w-0 flex-wrap gap-2"><Link href={route+"?draft="+encodeURIComponent(draft.id)} prefetch={false} className={linkClass} aria-label={"Edit "+draft.title}>Edit draft</Link>
                  {localPublish&&result.publishId===draft.id&&<Link href={route+"?publish="+encodeURIComponent(draft.id)} prefetch={false} className={linkClass}>Review to publish</Link>}</div>
            </li>)}</ul>}
        {(afterId||result.nextAfterId)&&<nav aria-label="Draft pages" className="mt-4 flex flex-wrap gap-3">
          {afterId&&<Link href={route} prefetch={false} className={linkClass}>Latest drafts</Link>}
          {result.nextAfterId&&<Link href={route+"?after="+encodeURIComponent(result.nextAfterId)} prefetch={false} className={linkClass}>Older drafts</Link>}
        </nav>}
      </section>
    </main>;
  }
  if(!(create==="1"&&result.status==="LIST"&&result.campuses.length>0)&&!(result.status==="FOUND"&&draftId===result.id))return <Unavailable/>;
  if(result.status!=="LIST"&&result.status!=="FOUND")return <Unavailable/>;
  const editId=result.status==="FOUND"?result.id:undefined,version=result.status==="FOUND"?result.version:undefined;
  async function save(_previous:EventEditorState,form:FormData):Promise<EventEditorState>{
    "use server";
    if(!isIsolatedEventEngineeringWorkspace()||!tenantSlug||(await cookies()).get("campushub-selected-tenant")?.value!==tenantSlug)redirect(route);
    const parsed=parsePublisherEventDraftForm(form,editId!==undefined);
    if(!parsed)return "invalid";
    if(editId!==undefined&&(parsed.expectedVersion!==version||version===undefined))return "conflict";
    const {savePublisherEventDraft}=await import("@/server/events/publisher-event-drafts");
    const outcome=await savePublisherEventDraft(await headers(),tenantSlug,
      editId===undefined?{kind:"create"}:{kind:"edit",id:editId,expectedVersion:version!},parsed.input);
    if(outcome.outcome==="SAVED")redirect(route);
    if(outcome.code==="PERMISSION_DENIED")redirect(route);
    if(outcome.code==="VERSION_CONFLICT")return "conflict";
    if(outcome.code==="NOT_FOUND"||outcome.code==="INVALID_STATE")redirect(route);
    if(outcome.code==="NOT_READY"||outcome.code==="INVALID_INPUT")return "invalid";
    return "failed";
  }
  return <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
    <PublicationWorkspaceContext tenantDisplayName={result.tenantDisplayName}/>
    <p className="mb-2 text-sm leading-6 text-slate-600">Save draft changes before switching universities or signing out.</p>
    <Link href={route} prefetch={false} className="inline-flex min-h-12 items-center text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2">Back to events</Link>
    <EventDraftForm key={tenantSlug+":"+(editId??"new")} draft={result.status==="FOUND"?result.draft:undefined} version={version} campuses={result.campuses} action={save} publicationExercise={!!(localPublish&&editId&&localPublish.plans.some(p=>p.eventId===editId&&p.tenantSlug===tenantSlug))}/>
  </main>;
}
