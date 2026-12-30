import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import type { EventCollectionResult } from "@/application/events/read-events";
import {
  EventsErrorState,
  EventsPage,
  EventsUnavailableState,
} from "@/components/events/event-surfaces";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import { readHostedStudentProofContract } from "@/server/config/hosted-read-proof-contract";
import { headers } from "next/headers";
import { localStudentEventProposalMode } from "@/server/events/local-student-event-proposal-mode";
import { assuranceAtLeast } from "@/domain/authorization/assurance-level";
import {v4EventPresentation} from "@/domain/content/v4-event-presentation";
import { normalizeDiscoverEventSearch } from "@/domain/events/event-discover-search";
import { eventListHref, normalizeEventListSearch, normalizeEventMonth, parseEventListCursor } from "@/components/events/event-list-search";

export const metadata: Metadata = {
  title: "Events | CampusHub",
};

type StudentEventsSearchParams = Record<
  string,
  string | string[] | undefined
>;

type EventsPageProps = Readonly<{
  searchParams?: Promise<StudentEventsSearchParams>;
}>;

function tenantHintFromSearchParams(
  params: StudentEventsSearchParams | undefined,
): string | undefined {
  const value = params?.tenant;
  if (value === undefined) {
    return undefined;
  }
  return typeof value === "string" ? value : "";
}

export default async function StudentEventsRoute({
  searchParams,
}: EventsPageProps) {
  await connection();
  const params = await searchParams;
  const request = {mode:"current" as const,expectedTenantSlug:tenantHintFromSearchParams(params)};
  const access = await (readHostedStudentProofContract(process.env) ? resolveStudentHomeContext(request,undefined,{localHostedReadOnly:true}) : resolveStudentHomeContext(request));

  if (access.status === "AUTH_REQUIRED") {
    redirect("/sign-in");
  }
  if (access.status === "SELECTION_REQUIRED") {
    redirect("/select-university");
  }
  if (access.status !== "READY") {
    return access.status === "UNAVAILABLE" ? (
      <EventsErrorState />
    ) : (
      <EventsUnavailableState />
    );
  }

  const hostedProof=readHostedStudentProofContract(process.env);
  const localReadOnlyProof=hostedProof!==null;
  const view = params?.view === "past" || params?.view === "week" || params?.view === "month" || (!localReadOnlyProof && params?.view === "responses") ? params.view : "upcoming";

  const paged=view==="upcoming"||view==="past";
  const cursor=parseEventListCursor(paged?params?.after:undefined);
  const before=parseEventListCursor(paged?params?.before:undefined);
  const databaseQuery=paged?normalizeDiscoverEventSearch(params?.q):"";
  const searchQuery=paged?databaseQuery??"":normalizeEventListSearch(params?.q);
  const restartHref=eventListHref(access.tenantSlug,view,searchQuery);
  if(!cursor.valid||!before.valid||(cursor.afterId&&before.afterId)||databaseQuery===null)return <EventsUnavailableState restartHref={restartHref} />;
  const now = new Date();
  let result: EventCollectionResult | null = null;
  let loadFailed = false;
  try {
    const { createEventServices } = await import(
      "@/server/events/create-event-services"
    );
    result = await createEventServices(access.request).reads.listEvents({
      tenantId: access.request.context.tenantId,
      viewer: { kind: "membership", context: access.request.context },
      tenantFacts: access.request.tenantFacts,
      now,
      surface: "discover",
      pastOnly: view === "past",
      limit: 50,
      ...(paged?{page:{afterId:cursor.afterId,...(before.afterId?{beforeId:before.afterId}:{}),...(databaseQuery?{searchQuery:databaseQuery}:{})}}:{}),
    });
  } catch {
    loadFailed = true;
  }

  if (loadFailed || result === null) {
    return <EventsErrorState />;
  }
  if (result.outcome !== "OK") {
    return <EventsUnavailableState {...(paged&&(cursor.afterId||before.afterId||databaseQuery)?{restartHref}:{})}/>;
  }

  // This private projection is on demand only. There is no extra read in
  // the ordinary time views; failures must not become an empty response list.
  let ownResponses: import("@/application/events/manage-event-rsvp").ListedOwnEventResponses | undefined;
  if(view==="responses") {
    try {
      const {readListedOwnResponses}=await import("@/application/events/manage-event-rsvp");
      const {createEventRsvpServices}=await import("@/server/events/create-event-rsvp-services");
      ownResponses=await readListedOwnResponses(result.items,access.request.context,createEventRsvpServices().participation);
    } catch { ownResponses={complete:false,states:{}}; }
  }
  const proposalEnabled = !localReadOnlyProof && assuranceAtLeast(access.request.context.assuranceLevel,"L2") && !!localStudentEventProposalMode()?.plans.some(plan=>plan.tenantId===access.request.context.tenantId);
  const proposalFeatures = proposalEnabled ? await import("@/server/events/local-student-event-proposals") : null;
  const [eventCategories,canReview] = proposalFeatures ? await Promise.all([
    proposalFeatures.readLocalPublishedEventCategories(access.request.context.tenantId,result.items.map(item=>item.id)),
    proposalFeatures.canReviewLocalEventProposals(await headers(),access.tenantSlug),
  ]) : [{},false] as const;
   const approvedDemo=result.items.flatMap(event=>{const p=v4EventPresentation(hostedProof,{...access.request.context,tenantSlug:access.tenantSlug},event);return p?[{id:event.id,...p}]:[]});
  return (
    <EventsPage
      {...(proposalEnabled?{proposalAccess:{canReview},eventCategories}:{})}
       {...(hostedProof?.learnerRevision==="fictional-v4"?{eventMedia:Object.fromEntries(approvedDemo.map(x=>[x.id,x.media])),eventCategories:Object.fromEntries(approvedDemo.map(x=>[x.id,x.category]))}:{})}
      localReadOnlyProof={localReadOnlyProof}
      showLocalHostedOpportunities={(hostedProof?.mode==="local"&&hostedProof.learnerReadOnly===true)||(hostedProof?.mode==="remote"&&(hostedProof.learnerRevision==="fictional-v3"||hostedProof.learnerRevision==="fictional-v4"))}
      remoteHostedProof={hostedProof?.mode==='remote'}
        allowLocalDemoMedia={!(hostedProof?.learnerRevision==="fictional-v4")}
      items={result.items}
      view={view}
      {...(paged&&result.pagination?{pagination:{...result.pagination,afterId:cursor.afterId,...(before.afterId?{beforeId:before.afterId}:{})}}:{})}
      {...(ownResponses ? {ownResponses} : {})}
      {...(view === "month" ? { requestedMonth: normalizeEventMonth(params?.month) } : {})}
      {...(searchQuery ? { searchQuery } : {})}
      now={now}
      tenantSlug={access.tenantSlug}
      tenantDisplayName={access.request.tenantDisplayName}
      tenantTimezone={access.request.tenantTimezone}
    />
  );
}
