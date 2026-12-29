import Link from "next/link";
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
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10">
      <article className="mx-auto w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link prefetch={false}
            className="inline-flex min-h-11 items-center rounded-full border border-slate-500 px-4 py-2 text-sm font-semibold text-slate-950 underline-offset-4 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
            href={returnHref}
          >
            {browseUpdates ? "Back to campus updates" : campusHomeContent.publicationDetail.backToCampusHome}
          <NavigationPendingHint /></Link>
          <StudentUniversitySwitchLink />
          <form action={signOutAction}>
            <StudentSignOutSubmit idleLabel={campusHomeContent.signOut} />
          </form>
        </div>
        <p className="mt-8 text-sm font-medium text-slate-600 wrap-anywhere">
          {campusHomeContent.publicationDetail.universityLabel(tenantDisplayName)}
        </p>
        {hostedReadOnly&&<p role="note" className="mt-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">{hostedReadOnly==="remote"?"Fictional hosted-test proof.":"Fictional local hosted-test proof."} This notice is read-only.</p>}
        <p className="mt-5 text-sm font-semibold uppercase tracking-[0.16em] text-slate-600">
          {campusHomeContent.publicationTypes[publication.type]}
          {publication.priority === "priority"
            ? campusHomeContent.publicationDetail.prioritySuffix
            : ""}
        </p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 wrap-anywhere sm:text-4xl">
          {publication.title}
        </h1>
        <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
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
          {paragraphs.map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
        </div>
        {!hostedReadOnly&&reportSection}
      </article>
    </main>
  );
}
