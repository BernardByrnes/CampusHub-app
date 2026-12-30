import { cache } from "react";
import {headers} from "next/headers";
import {localModerationFixture} from "@/server/publications/local-moderation-fixture";
import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import type {
  CampusHomeFeedResult,
  CampusHomeRequest,
} from "@/application/content/campus-home";
import { decodePublicationCursor, DEFAULT_PUBLICATION_PAGE_SIZE } from "@/domain/content/publication-collection";
import { browseCampusUpdates, normalizeCampusUpdatesQuery } from "@/components/campus-home/campus-updates-browse";
import { isUuid } from "@/domain/identifiers/uuid";
import type { CampusHomeHighlight } from "@/components/campus-home/campus-home-highlights";

import { CampusHomePage } from "@/components/campus-home/campus-home-page";
import { localPollFixture } from "@/server/polls/local-poll-fixture";
import { localSponsorFixture } from "@/server/sponsorship/local-sponsor-fixture";
import { localSaveFixture } from "@/server/opportunities/local-save-fixture";
import { localNotificationCentrePlans } from "@/server/notifications/local-notifications-fixture";
import { localProfileFixture } from "@/server/membership/local-profile-fixture";
import { localAffiliationFixture } from "@/server/membership/local-affiliation-fixture";
import { isIsolatedPlayEngineeringWorkspace } from "@/server/play/play-engineering-workspace";
import { campusHomeContent } from "@/components/campus-home/campus-home-content";
import {
  CampusHomeErrorState,
  CampusHomeUnavailableState,
} from "@/components/campus-home/home-states";
import { signOutAction } from "@/server/auth/actions";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import { readHostedStudentProofContract } from "@/server/config/hosted-read-proof-contract";

type StudentHomePageProps = Readonly<{
  searchParams?: Promise<
    Record<string, string | string[] | undefined>
  >;
}>;

function isPublicationCursor(
  value: string | string[] | undefined,
): value is string {
  return typeof value === "string" && decodePublicationCursor(value) !== null;
}

function tenantHintFromSearchParams(
  searchParams: Record<string, string | string[] | undefined> | undefined,
): string | undefined {
  const value = searchParams?.tenant;
  if (value === undefined) {
    return undefined;
  }
  return typeof value === "string" ? value : "";
}

const resolveCampusHomeContext = cache((expectedTenantSlug: string | undefined) => {
  const input = {mode:"current" as const,expectedTenantSlug};
  return readHostedStudentProofContract(process.env) ? resolveStudentHomeContext(input,undefined,{localHostedReadOnly:true}) : resolveStudentHomeContext(input);
});

// Provisional V1.4 local display cap, not a new ranking/visibility policy.
// The existing authorized collection reader owns every cursor boundary.
const HOME_PUBLICATION_PAGE_SIZE = 3;

const loadCampusHomeFeed = cache(
  async (
    trustedRequest: CampusHomeRequest,
    cursor: string | null,
    browseUpdates: boolean,
  ): Promise<CampusHomeFeedResult | null> => {
    try {
      const { createCampusHomeService } = await import(
        "@/server/home/create-campus-home-service"
      );
      return await createCampusHomeService(trustedRequest).getFeed({
        ...trustedRequest,
        cursor,
        limit: browseUpdates ? DEFAULT_PUBLICATION_PAGE_SIZE : HOME_PUBLICATION_PAGE_SIZE,
        ...(browseUpdates?{includeHomeEvents:false}:{}),
        now: new Date(),
      });
    } catch {
      return null;
    }
  },
);

function nonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
function futureDate(value: unknown, now: Date): value is Date {
  return value instanceof Date && Number.isFinite(value.getTime()) && value >= now;
}

async function readOpportunityHighlight(tenantSlug: string, trustedRequest: CampusHomeRequest, now: Date, learnerReadOnly = false): Promise<CampusHomeHighlight | null> {
  try {
    if(learnerReadOnly){
      const {readHostedOpportunityHomePreview}=await import("@/server/opportunities/read-student-opportunities");
      const item=await readHostedOpportunityHomePreview(trustedRequest);
      return item&&isUuid(item.id)&&nonEmpty(item.title)&&futureDate(item.deadline,now)?{kind:"opportunity",id:item.id,title:item.title,at:item.deadline}:null;
    }
    const { readStudentOpportunities } = await import("@/server/opportunities/read-student-opportunities");
    const result = await readStudentOpportunities({ expectedTenantSlug: tenantSlug });
    // Only the existing scoped, current-session collection projection is eligible.
    if (result.status !== "COLLECTION" || result.tenantSlug !== tenantSlug ||
        result.tenantDisplayName !== trustedRequest.tenantDisplayName ||
        result.tenantTimezone !== trustedRequest.tenantTimezone) return null;
    const item = result.opportunities.find((item) =>
      item && item.state === "active" && isUuid(item.id) &&
      nonEmpty(item.title) && futureDate(item.deadline, now),
    );
    return item ? { kind: "opportunity", id: item.id, title: item.title, at: item.deadline } : null;
  } catch {
    return null;
  }
}

async function readSportsHighlight(trustedRequest: CampusHomeRequest, now: Date): Promise<CampusHomeHighlight | null> {
  const scope = { trustedContext: trustedRequest.context, requestedTenantId: trustedRequest.context.tenantId };
  try {
    const { createListFixturesService } = await import("@/server/sports/create-fixture-services");
    const result = await createListFixturesService().listStudentFixturePage({ ...scope, filters: { state: "scheduled" } });
    if (result.outcome === "READY") {
      const item = result.items.find((item) =>
        item?.fixture.tenantId === scope.requestedTenantId && item.fixture.state === "scheduled" &&
        futureDate(item.fixture.startsAt, now) && nonEmpty(item.homeTeamName) && nonEmpty(item.awayTeamName),
      );
      if (item) return { kind: "fixture", title: item.homeTeamName + " vs " + item.awayTeamName, at: item.fixture.startsAt };
    }
  } catch {
    // Optional summary only. Existing Fixtures list remains available.
  }
  try {
    const [{ ListResultsService }, { DrizzleResultRepository }] = await Promise.all([
      import("@/application/sports/list-results"), import("@/server/repositories/result-repository"),
    ]);
    const result = await new ListResultsService({ results: new DrizzleResultRepository() }).listStudentResultPage(scope);
    if (result.outcome === "READY") {
      const item = result.items.find((item) =>
        item && isUuid(item.resultId) && nonEmpty(item.homeTeamName) && nonEmpty(item.awayTeamName) &&
        Number.isSafeInteger(item.homeScore) && item.homeScore >= 0 &&
        Number.isSafeInteger(item.awayScore) && item.awayScore >= 0,
      );
      if (item) return { kind: "result", title: item.homeTeamName + " vs " + item.awayTeamName, homeScore: item.homeScore, awayScore: item.awayScore };
    }
  } catch {
    // Do not turn optional-module failure into a broken or false empty Home.
  }
  return null;
}

async function loadHomeHighlights(
  tenantSlug: string,
  trustedRequest: CampusHomeRequest,
  feed: Extract<CampusHomeFeedResult, { outcome: "READY" }>,
  localReadOnlyProof = false,
  learnerReadOnly = false,
): Promise<readonly CampusHomeHighlight[]> {
  const now = new Date();
  const event = Array.isArray(feed.events) ? feed.events.find((item) =>
    item && !item.past && (item.lifecycle === "published" || item.lifecycle === "postponed") &&
    isUuid(item.id) && nonEmpty(item.title) && futureDate(item.startsAt, now),
  ) : undefined;
  if (localReadOnlyProof && !learnerReadOnly) return event ? [{ kind: "event", id: event.id, title: event.title, at: event.startsAt }] : [];
  const [opportunity, sports] = await Promise.all([
    readOpportunityHighlight(tenantSlug, trustedRequest, now, learnerReadOnly),
    learnerReadOnly ? null : readSportsHighlight(trustedRequest, now),
  ]);
  return [
    ...(event ? [{ kind: "event" as const, id: event.id, title: event.title, at: event.startsAt }] : []),
    ...(opportunity ? [opportunity] : []),
    ...(sports ? [sports] : []),
  ];
}

export async function generateMetadata({
  searchParams,
}: StudentHomePageProps): Promise<Metadata> {
  await connection();
  const query = await searchParams;
  const cursor = query?.cursor;
  const browse = browseCampusUpdates(query?.view);
  const title = browse ? "Campus updates | CampusHub" : campusHomeContent.campus.browserTitle;
  if (!isPublicationCursor(cursor)) return { title };

  const access = await resolveCampusHomeContext(
    tenantHintFromSearchParams(query),
  );
  if (access.status !== "READY") return { title };

  const result = await loadCampusHomeFeed(access.request, cursor, browse);
  return {
    title:
      result?.outcome === "READY"
        ? campusHomeContent.campus.olderUpdatesBrowserTitle
        : title,
  };
}

export default async function StudentHomePage({
  searchParams,
}: StudentHomePageProps) {
  await connection();

  const query = await searchParams;
  const access = await resolveCampusHomeContext(
    tenantHintFromSearchParams(query),
  );

  if (access.status === "AUTH_REQUIRED") {
    redirect("/sign-in");
  }
  if (access.status === "SELECTION_REQUIRED") {
    redirect("/select-university");
  }
  if (access.status !== "READY") {
    if (access.status === "UNAVAILABLE") {
      return <CampusHomeErrorState />;
    }
    return (
      <CampusHomeUnavailableState
        signOutAction={signOutAction}
        showUniversitySelection
      />
    );
  }

  const cursor = query?.cursor;
  if (cursor !== undefined && !isPublicationCursor(cursor)) {
    return <CampusHomeErrorState recoveryTenantSlug={access.tenantSlug} />;
  }

  const hostedProof=readHostedStudentProofContract(process.env);
  const localReadOnlyProof=hostedProof!==null;
  const learnerReadOnly=(hostedProof?.mode==="local"&&hostedProof.learnerReadOnly===true)||(hostedProof?.mode==="remote"&&(hostedProof.learnerRevision==="fictional-v3"||hostedProof.learnerRevision==="fictional-v4"));
  const browse = browseCampusUpdates(query?.view);
  const publicationQuery = browse ? normalizeCampusUpdatesQuery(query?.q) : "";
  const result = await loadCampusHomeFeed(access.request, cursor ?? null, browse);
  if (result === null || result.outcome !== "READY") {
    return (
      <CampusHomeErrorState
        feedFailureTenantSlug={access.tenantSlug}
        feedFailureSignOutAction={signOutAction}
      />
    );
  }

  const moderation=localModerationFixture()?await (await import("@/server/publications/local-moderation")).readLocalModerationView(await headers(),access.tenantSlug,"student"):null;
  const privacy=moderation&&process.env.CAMPUSHUB_LOCAL_PRIVACY_PHASE==="fictional-v1"?await (await import("@/server/privacy/local-privacy-requests")).readLocalPrivacyRequests(await headers(),access.tenantSlug):null;
  const sponsorship=!browse&&localSponsorFixture()?await import("@/server/sponsorship/local-sponsorship"):null;
  const sponsorAdmin=sponsorship&&access.request.context.assuranceLevel==="L2"?await sponsorship.readLocalSponsorAdmin(access.tenantSlug):null;
  const poll=localPollFixture(),ownPoll=poll?.plans.some(p=>p.tenantSlug===access.tenantSlug&&p.tenantId===access.request.context.tenantId&&p.membershipId===access.request.context.membershipId&&p.subjectId===access.request.context.identitySubjectId);
  const localSponsorCard=sponsorship&&access.request.context.assuranceLevel==="L1"&&cursor===undefined?await sponsorship.readLocalStudentSponsor(access.tenantSlug):null;
  const [unread,highlights]=await Promise.all([learnerReadOnly
    ? import("@/server/notifications/hosted-fictional-inbox").then(m=>m.readHostedFictionalInboxBell(access.request))
    : localNotificationCentrePlans()?import("@/server/notifications/local-notifications").then(m=>m.readLocalNotificationBell(access.tenantSlug)):null,
    !browse && cursor===undefined ? loadHomeHighlights(access.tenantSlug,access.request,result,localReadOnlyProof,learnerReadOnly) : []]);
  const profilePlan=localProfileFixture()?.plans.find(plan=>plan.tenantSlug===access.tenantSlug&&plan.tenantId===access.request.context.tenantId&&
    plan.membershipId===access.request.context.membershipId&&plan.studentId===access.request.context.identitySubjectId);
  const affiliation=localAffiliationFixture(),ownAffiliation=affiliation?.integrated&&affiliation.plans.some(p=>p.tenantSlug===access.tenantSlug&&p.tenantId===access.request.context.tenantId&&p.membershipId===access.request.context.membershipId&&p.subjectId===access.request.context.identitySubjectId);
  return (
    <CampusHomePage
      localReadOnlyProof={localReadOnlyProof}
      showLocalHostedOpportunities={learnerReadOnly}
      remoteHostedProof={hostedProof?.mode==='remote'}
      tenantSlug={access.tenantSlug}
      tenantDisplayName={result.tenantDisplayName}
      tenantTimezone={access.request.tenantTimezone}
      showLocalPlay={isIsolatedPlayEngineeringWorkspace()}
      {...(ownPoll ? {showLocalPoll:true}: {})}
      {...(localSaveFixture() ? {showLocalSave:true}: {})}
      {...(unread!==null?{localNotificationUnread:unread}:{})}
      {...(localReadOnlyProof||profilePlan||ownAffiliation?{showLocalProfile:true}:{})}
      {...(moderation?{showLocalReports:true}:{})}
      {...(privacy?{showLocalPrivacy:true}:{})}
      {...(sponsorAdmin ? {showLocalSponsorAdmin:true}: {})}
      {...(localSponsorCard ? {localSponsorCard}: {})}
        items={result.items}
      nextCursor={result.nextCursor}
      returnCursor={cursor ?? undefined}
      browseUpdates={browse}
      publicationQuery={publicationQuery}
      highlights={highlights}
    />
  );
}
