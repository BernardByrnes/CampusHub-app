import { Notice } from "@/components/ui/campus-print-v2/static";
import { Icon } from "@/components/ui/icon";
import { Brand } from "@/components/ui/brand";
import Link from "next/link";
import { NavigationPendingHint } from "@/components/ui/navigation-pending-hint";
import type { SponsorshipCard } from "@/domain/sponsorship/sponsorship";
import { SponsoredPlacementCard } from "@/components/sponsorship/sponsorship-presentation";
import type { CampusHomePublicationCard } from "@/application/content/campus-home";
import { StudentSignOutSubmit } from "@/components/auth/student-sign-out-submit";
import { StudentUniversitySwitchLink } from "@/components/auth/student-university-switch-link";
import { signOutAction } from "@/server/auth/actions";

import { campusHomeContent } from "./campus-home-content";
import { CampusHomeJumpLink } from "./campus-home-jump-link";
import { CampusHomeNavigation } from "./campus-home-navigation";
import { CampusHomeHighlights, type CampusHomeHighlight } from "./campus-home-highlights";
import { PublicationFeed } from "./publication-feed";
import { campusUpdatesHref } from "./campus-updates-browse";

export function CampusHomePage({
  tenantSlug,
  tenantDisplayName,
  tenantTimezone,
  items,
  nextCursor,
  returnCursor,
  browseUpdates = false,
  publicationQuery = "",
  highlights = [],
  showLocalPlay = false,
  showLocalPoll = false,
  showLocalSave = false,
  showLocalSponsorAdmin = false,
  localSponsorCard,
  localNotificationUnread,
  showLocalProfile = false,
  showLocalReports = false,
  showLocalPrivacy = false,
  localReadOnlyProof = false,
  showLocalHostedOpportunities = false,
  remoteHostedProof = false,
}: Readonly<{
  tenantSlug: string;
  tenantDisplayName: string;
  tenantTimezone: string;
  items: readonly CampusHomePublicationCard[];
  nextCursor: string | null;
  returnCursor?: string;
  browseUpdates?: boolean;
  publicationQuery?: string;
  highlights?: readonly CampusHomeHighlight[];
  showLocalPlay?: boolean;
  showLocalPoll?: boolean;
  showLocalSave?: boolean;
  showLocalSponsorAdmin?: boolean;
  localSponsorCard?: SponsorshipCard;
  localNotificationUnread?: number;
  showLocalProfile?: boolean;
  showLocalReports?: boolean;
  showLocalPrivacy?: boolean;
  localReadOnlyProof?: boolean;
  showLocalHostedOpportunities?: boolean;
  remoteHostedProof?: boolean;
}>) {
  return (
    <main className="home-screen min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10">
      <div className="mx-auto w-full max-w-3xl">
        <CampusHomeJumpLink
          className="sr-only rounded-sm bg-white px-5 py-3 text-sm font-semibold text-slate-950 underline underline-offset-4 focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:inline-flex focus:min-h-11 focus:min-w-11 focus:items-center focus:justify-center focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
          target="campus-updates-heading"
        >
          {campusHomeContent.skipToCampusUpdates}
        </CampusHomeJumpLink>
        <header className="hub-head mb-10 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
          <div className="min-w-0">
            <p className="brand-line"><Brand /></p>
            <p className="mt-2 text-sm text-slate-600 wrap-anywhere">
              {tenantDisplayName}
            </p>
          </div>
          <div className="account-actions flex flex-wrap items-center gap-4">
            <p className="sr-only">
              {campusHomeContent.studentHome}
            </p>
            {localNotificationUnread!==undefined&&<Link prefetch={false} href={"/notifications?tenant="+encodeURIComponent(tenantSlug)}
              aria-label={"Notifications, "+localNotificationUnread+" unread"} title="Notifications"
              className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-4">
              <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>
              {localNotificationUnread>0&&<span aria-hidden="true" className="rounded-full bg-sky-100 px-1.5 py-0.5 text-xs font-semibold text-sky-950">{localNotificationUnread}</span>}
            <NavigationPendingHint /></Link>}
            {showLocalProfile&&<Link prefetch={false} href={"/profile?tenant="+encodeURIComponent(tenantSlug)}
              className="inline-flex min-h-11 items-center rounded-md text-sm font-semibold text-slate-950 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">Your profile<NavigationPendingHint /></Link>}
            {showLocalReports&&<Link prefetch={false} href={"/my-reports?tenant="+encodeURIComponent(tenantSlug)} className="inline-flex min-h-11 items-center text-sm font-semibold underline">My reports<NavigationPendingHint /></Link>}
            {showLocalPrivacy&&<Link prefetch={false} href={"/privacy?tenant="+encodeURIComponent(tenantSlug)} className="inline-flex min-h-11 items-center text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-4">Privacy &amp; my data<NavigationPendingHint /></Link>}
            <StudentUniversitySwitchLink />
            <form action={signOutAction}>
              <StudentSignOutSubmit idleLabel={campusHomeContent.signOut} />
            </form>
          </div>
        </header>

        <CampusHomeNavigation
          tenantSlug={tenantSlug}
          isCampusHomeLinkCurrent={!browseUpdates && returnCursor === undefined}
          showLocalPlay={showLocalPlay}
          showLocalSave={showLocalSave}
          localReadOnlyProof={localReadOnlyProof}
          showLocalHostedOpportunities={showLocalHostedOpportunities}
        />

        {localReadOnlyProof&&<Notice tone="warning" note className="stage-mode-note"><p className="cp-caption">{remoteHostedProof?'Fictional hosted-test proof.':'Fictional local hosted-test proof.'} {showLocalHostedOpportunities?'Campus Home, Events, Opportunities, Notifications and your profile are read-only in this rehearsal.':'Campus Home, Events and your profile are read-only in this rehearsal.'}</p></Notice>}
        <div className={browseUpdates || returnCursor !== undefined ? "feed-intro" : "cover"}>
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-600">
            {campusHomeContent.campus.eyebrow}
          </p>
          <h1 className="mt-2 text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">
            {browseUpdates ? "Browse campus updates" : campusHomeContent.campus.heading}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-slate-700">
            {browseUpdates ? "Read notices and news published for you, in pages of up to 20." : returnCursor === undefined
              ? campusHomeContent.campus.introduction
              : campusHomeContent.campus.olderUpdatesIntroduction}
          </p>
          {browseUpdates && <Link prefetch={false} href={campusUpdatesHref(tenantSlug)} className="mt-3 inline-flex min-h-11 items-center rounded-md font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">Back to Campus Home<NavigationPendingHint /></Link>}
          {!browseUpdates && returnCursor === undefined && highlights.length > 0 ? (
            <CampusHomeJumpLink className="mt-2 inline-flex min-h-11 items-center rounded-sm text-sm font-semibold text-slate-950 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950" target="home-highlights-heading">
              {campusHomeContent.highlights.jump}
            </CampusHomeJumpLink>
          ) : null}
        </div>

        {!browseUpdates && showLocalPoll && <Link prefetch={false} href={"/polls?tenant="+encodeURIComponent(tenantSlug)} className="mt-5 inline-flex min-h-11 items-center font-semibold underline underline-offset-4"><Icon name="poll" />Campus polls<Icon name="arrow" /><NavigationPendingHint /></Link>}
        {!browseUpdates && showLocalSponsorAdmin && <Link prefetch={false} href={"/publisher/sponsorship?tenant="+encodeURIComponent(tenantSlug)} className="mt-5 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Manage sponsorship<NavigationPendingHint /></Link>}
        {!browseUpdates && localSponsorCard && <section aria-label="Fictional sponsored placement" className="mt-8"><p className="mb-2 text-sm font-semibold text-slate-700">Local test · Fictional sponsorship · No tracking</p><SponsoredPlacementCard card={localSponsorCard}/></section>}
        <div className={!browseUpdates && returnCursor === undefined && highlights.length ? "feed-layout with-highlights" : "feed-layout"}>
          <PublicationFeed
            tenantSlug={tenantSlug}
            tenantTimezone={tenantTimezone}
            items={items}
            nextCursor={nextCursor}
            returnCursor={returnCursor}
            browseUpdates={browseUpdates}
            publicationQuery={publicationQuery}
          />
          {!browseUpdates && returnCursor === undefined ? (
            <CampusHomeHighlights items={highlights} tenantSlug={tenantSlug} tenantTimezone={tenantTimezone} />
          ) : null}
        </div>
      </div>
    </main>
  );
}
