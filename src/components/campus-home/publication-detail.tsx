import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { LearnerSurfaceHeader } from "@/components/ui/learner-surface-header";
import { CampusCard } from "@/components/ui/campus-controls";
import { Notice } from "@/components/ui/campus-print-v2/static";
import { NavigationPendingHint } from "@/components/ui/navigation-pending-hint";
import type { ReactNode } from "react";

import type { CampusHomePublicationDetail } from "@/application/content/campus-home";
import { campusUpdatesHref } from "./campus-updates-browse";
import { StudentSignOutSubmit } from "@/components/auth/student-sign-out-submit";
import { StudentUniversitySwitchLink } from "@/components/auth/student-university-switch-link";
import { signOutAction } from "@/server/auth/actions";

import {
  campusHomeContent,
  formatPublicationTimeLabel,
} from "./campus-home-content";

export function PublicationDetail({
  tenantSlug,
  tenantDisplayName,
  tenantTimezone,
  publication,
  returnCursor,
  browseUpdates = false,
  publicationQuery = "",
  hostedReadOnly,
  reportSection,
}: Readonly<{
  tenantSlug: string;
  tenantDisplayName: string;
  tenantTimezone: string;
  publication: CampusHomePublicationDetail;
  returnCursor?: string;
  browseUpdates?: boolean;
  publicationQuery?: string;
  hostedReadOnly?: "local"|"remote";
  reportSection?: ReactNode;
}>) {
  const returnHref = campusUpdatesHref(tenantSlug, returnCursor, browseUpdates, publicationQuery);
  const paragraphs = publication.body
    .split(/\r?\n(?:[ \t]*\r?\n)+/)
    .filter((paragraph) => paragraph.trim().length > 0);

  return (
    <main className="learner-publication-surface min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10">
      <div className="learner-surface-inner">
        <LearnerSurfaceHeader campusLabel={campusHomeContent.publicationDetail.universityLabel(tenantDisplayName)} publicationLabel>
          <StudentUniversitySwitchLink />
          <form action={signOutAction}>
            <StudentSignOutSubmit idleLabel={campusHomeContent.signOut} />
          </form>
        </LearnerSurfaceHeader>
        <nav aria-label="Publication navigation" className="learner-detail-back">
          <Link prefetch={false}
            className="inline-flex min-h-11 items-center rounded-full border border-slate-500 px-4 py-2 text-sm font-semibold text-slate-950 underline-offset-4 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
            href={returnHref}
          >
            {browseUpdates ? "Back to campus updates" : campusHomeContent.publicationDetail.backToCampusHome}
            <NavigationPendingHint />
          </Link>
        </nav>
        <CampusCard as="article" variant="list" className="learner-reading-card" data-kind={publication.type} data-priority={publication.priority}>
          {hostedReadOnly&&<Notice tone="warning" note className="learner-reading-notice"><p className="cp-caption">{hostedReadOnly==="remote"?"Fictional hosted-test proof.":"Fictional local hosted-test proof."} This notice is read-only.</p></Notice>}
          <p className="learner-publication-label cp-caption"><Icon name={publication.type}/><span>
            {campusHomeContent.publicationTypes[publication.type]}
            {publication.priority === "priority"
              ? campusHomeContent.publicationDetail.prioritySuffix
              : ""}
          </span></p>
          <h1 className="cp-h1 mt-3 text-slate-950 wrap-anywhere">
            {publication.title}
          </h1>
          <div className="learner-reading-meta cp-caption flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600">
            <span className="wrap-anywhere">{publication.authorOfficeLabel}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={publication.publishedAt.toISOString()}>
              {formatPublicationTimeLabel(
                publication.publishedAtLabel,
                publication.publishedAt,
                tenantTimezone,
              )}
            </time>
          </div>
          <div className="mt-8 whitespace-pre-wrap text-base leading-8 text-slate-800 wrap-anywhere space-y-8">
            {paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
          </div>
          {!hostedReadOnly&&reportSection}
        </CampusCard>
      </div>
    </main>
  );
}
