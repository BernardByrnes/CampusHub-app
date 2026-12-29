import "server-only";

import { randomUUID } from "node:crypto";
import Link from "next/link";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { StudentSessionActions } from "@/components/auth/student-session-actions";
import { Brand } from "@/components/ui/brand";
import { CampusCard, CampusStatus } from "@/components/ui/campus-controls";
import { isUuid } from "@/domain/identifiers/uuid";
import { EVENT_CATEGORIES, formatProposalMinute, parseLocalProposalForm, type ProposalCommand, type ProposalStatus } from "@/domain/events/student-event-proposal";
import { applyLocalEventProposal, readLocalEventProposals } from "@/server/events/local-student-event-proposals";
import { localStudentEventProposalMode } from "@/server/events/local-student-event-proposal-mode";
import { LocalProposalDecision, LocalProposalEditor, type ProposalFormState } from "./local-event-proposal-form";

const status:Record<ProposalStatus,string>={submitted:"Pending review",published:"Published",declined:"Declined",withdrawn:"Withdrawn"};
const link="inline-flex min-h-11 items-center font-semibold underline";

export async function LocalEventProposalWorkspace({ role, searchParams }: {
  role:"student"|"publisher";searchParams?:Promise<Record<string,string|string[]|undefined>>;
}) {
  await connection();
  if (!localStudentEventProposalMode()) notFound();
  const slug=(await cookies()).get("campushub-selected-tenant")?.value;
  const q=await searchParams??{};
  const id=q.proposal,after=q.after,creating=q.new==="1";
  if(!slug||Object.keys(q).some(key=>!["proposal","after","new"].includes(key))||
    q.new!==undefined&&!creating||(id!==undefined&&!isUuid(id))||(after!==undefined&&!isUuid(after))||
    [id,after,q.new].filter(v=>v!==undefined).length>1)notFound();
  const view=await readLocalEventProposals(await headers(),slug,role,creating?undefined:id,after);
  if(!view)notFound();
  const timeZone=view.timeZone;
  const publisher=role==="publisher";
  const parent="/events",route=publisher?"/publisher/events/proposals":"/events/proposals";
  const item=id?view.items[0]:undefined;
  const actionId=item?.id??(creating?randomUUID():undefined);
  const version=item?.version;
  async function act(operation:ProposalCommand["operation"],_previous:ProposalFormState,form:FormData):Promise<ProposalFormState>{
    "use server";
    if(!actionId||(await cookies()).get("campushub-selected-tenant")?.value!==slug)return "unavailable";
    const command=parseLocalProposalForm(form,operation,timeZone);
    if(!command||(command.operation!=="submit"&&command.version!==version))return "invalid";
    const outcome=await applyLocalEventProposal(await headers(),slug!,role,actionId,command,timeZone);
    if(["submitted","saved","published","withdrawn","declined","change_requested","cancelled","rescheduled"].includes(outcome))
      redirect(route+"?proposal="+encodeURIComponent(actionId));
    return outcome;
  }
  return <main data-desk={publisher?"publisher":undefined} className="cp-record min-h-screen bg-slate-50 p-3 text-slate-950 sm:p-6"><div className="mx-auto min-w-0 max-w-3xl">
    <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
      <div><p className="brand-line"><Brand/></p><p className="text-sm wrap-anywhere">{view.name}</p></div><StudentSessionActions/>
    </header>
    <nav className="flex flex-wrap gap-4"><Link className={link} href={parent} prefetch={false}>Back to events</Link>
      {(item||creating||after)&&<Link className={link} href={route} prefetch={false}>{publisher?"Review queue":"Your proposals"}</Link>}
    </nav>
    <h1 className="mt-3 text-3xl font-semibold wrap-anywhere">
      {item?item.title:creating?publisher?"Create event":"Propose an event":publisher?"Event proposals":"Your event proposals"}
    </h1>
    <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Local test with fictional accounts and events only.</p>
    {creating&&<CampusCard variant="review">
      <p className="text-sm text-slate-700">This does not publish the event. Save it for university review first.</p>
      <LocalProposalEditor action={act.bind(null,"submit")} campuses={view.campuses} timeZone={timeZone} submitLabel={publisher?"Save event for review":"Submit for review"}/>
    </CampusCard>}
    {!item&&!creating&&<CampusCard variant="review">
      <h2 className="text-lg font-semibold">{publisher?"University event queue":"Events you’ve submitted"}</h2>
      <p className="mt-2 text-sm text-slate-700">{publisher?"Review proposals and publish only the saved version.":"Only you and the authorized publisher can see pending proposals."}</p>
      {view.campuses.length>0&&<Link className={link} href={route+"?new=1"} prefetch={false}>{publisher?"Create an event":"Propose an event"}</Link>}
      {view.items.length? <ul className="divide-y divide-slate-200">{view.items.map(proposal=><li key={proposal.id} className="py-3">
        <Link className={link+" wrap-anywhere"} href={route+"?proposal="+encodeURIComponent(proposal.id)} prefetch={false}>{proposal.title}</Link>
        <p className="text-sm wrap-anywhere">{status[proposal.state]} · {proposal.customCategory??EVENT_CATEGORIES[proposal.category]}</p>
      </li>)}</ul> : <p className="mt-4">No proposals here yet.</p>}
      {view.next&&<Link className={link} href={route+"?after="+encodeURIComponent(view.next)} prefetch={false}>Older proposals</Link>}
    </CampusCard>}
    {item&&<>
      <CampusCard variant="review" aria-label="Saved proposal">
        <CampusStatus variant="decision" role="status">{item.eventLifecycle==="cancelled"?"Cancelled":item.eventLifecycle==="postponed"?"Rescheduled":item.state==="published"&&item.eventCompleted?"Completed":status[item.state]}</CampusStatus>
        <dl className="mt-3 grid min-w-0 gap-2 text-sm sm:grid-cols-2">
          <div><dt className="font-semibold">Category</dt><dd className="wrap-anywhere">{item.customCategory??EVENT_CATEGORIES[item.category]}</dd></div>
          <div><dt className="font-semibold">Campus</dt><dd className="wrap-anywhere">{view.campuses.find(c=>c.id===item.campusId)?.label??"Not listed"}</dd></div>
          <div><dt className="font-semibold">Venue</dt><dd className="wrap-anywhere">{item.venue}</dd></div>
          <div><dt className="font-semibold">Starts</dt><dd>{formatProposalMinute(new Date(item.startsAt),timeZone).replace("T"," ")} {timeZone}</dd></div>
          {item.endsAt&&<div><dt className="font-semibold">Ends</dt><dd>{formatProposalMinute(new Date(item.endsAt),timeZone).replace("T"," ")} {timeZone}</dd></div>}
        </dl>
        <p className="mt-3 whitespace-pre-line wrap-anywhere">{item.description}</p>
        {item.reviewNote&&<p className="mt-3 wrap-anywhere"><strong>Publisher note:</strong> {item.reviewNote}</p>}
        {item.changeRequest&&<p className="mt-3 wrap-anywhere"><strong>Requested change:</strong> {item.changeRequest}</p>}
        {item.eventId&&<Link className={link} href={"/events/"+encodeURIComponent(item.eventId)} prefetch={false}>Open published event</Link>}
      </CampusCard>
      {publisher&&item.state==="submitted"&&<>
        <CampusCard variant="review"><h2 className="text-lg font-semibold">Edit proposal details</h2>
          <LocalProposalEditor key={item.version} item={item} action={act.bind(null,"edit")} campuses={view.campuses} timeZone={timeZone} submitLabel="Save edits"/>
        </CampusCard>
        <CampusCard variant="review"><h2 className="text-lg font-semibold">Approve saved version</h2>
          <p className="mt-2 text-sm text-slate-700">This publishes the saved details above to members of this university. Unsaved edits are not included.</p>
          <LocalProposalDecision version={item.version} action={act.bind(null,"publish")} label="Approve and publish"
            confirmation="I reviewed these exact saved details."/>
        </CampusCard>
        <CampusCard variant="review"><h2 className="text-lg font-semibold">Decline proposal</h2>
          <LocalProposalDecision version={item.version} action={act.bind(null,"decline")} label="Decline proposal" reason="Reason for declining"/>
        </CampusCard>
      </>}
      {publisher&&item.state==="published"&&item.eventLifecycle!=="cancelled"&&<>
        {item.eventLifecycle==="published"&&<CampusCard variant="review"><h2 className="text-lg font-semibold">Reschedule event</h2>
          <p className="mt-2 text-sm text-slate-700">Use a valid later start. This saves the old schedule in history and reopens RSVPs if enabled for the event.</p>
          <LocalProposalDecision version={item.version} action={act.bind(null,"reschedule")} label="Reschedule and reopen"
            reason="Reason for rescheduling" confirmation="I reviewed the new dates." dateTimeZone={timeZone}/>
        </CampusCard>}
        <CampusCard variant="review"><h2 className="text-lg font-semibold">Cancel or take down</h2>
          <p className="mt-2 text-sm text-slate-700">This closes RSVPs immediately and preserves the cancellation record.</p>
          <LocalProposalDecision version={item.version} action={act.bind(null,"cancel")} label="Cancel event"
            reason="Reason for cancelling" confirmation="I confirm cancelling this published event."/>
        </CampusCard>
      </>}
      {!publisher&&item.state==="submitted"&&<CampusCard variant="review"><h2 className="text-lg font-semibold">Withdraw your proposal</h2>
        <LocalProposalDecision version={item.version} action={act.bind(null,"withdraw")} label="Withdraw proposal"/>
      </CampusCard>}
      {!publisher&&item.state==="published"&&item.eventLifecycle!=="cancelled"&&!item.changeRequest&&
        <CampusCard variant="review"><h2 className="text-lg font-semibold">Ask the publisher for a change</h2>
          <LocalProposalDecision version={item.version} action={act.bind(null,"request_change")} label="Request change or cancellation" reason="What should change?"/>
        </CampusCard>}
    </>}
  </div></main>;
}
