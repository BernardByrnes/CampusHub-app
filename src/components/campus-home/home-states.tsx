import Link from "next/link";
import { Notice } from "@/components/ui/campus-print-v2/static";

import { StudentSignOutSubmit } from "@/components/auth/student-sign-out-submit";
import { StudentUniversitySwitchLink } from "@/components/auth/student-university-switch-link";

import { campusHomeContent } from "./campus-home-content";
import { CampusHomeNavigation } from "./campus-home-navigation";

type CampusHomeUnavailableStateProps = Readonly<{
  surfaceLabel?: string;
  heading?: string;
  message?: string;
  actionLabel?: string;
  signOutAction?: () => Promise<void>;
  showUniversitySelection?: boolean;
}>;

export function CampusHomeUnavailableState({
  surfaceLabel = campusHomeContent.unavailable.campusHomeLabel,
  heading = campusHomeContent.unavailable.heading,
  message = campusHomeContent.unavailable.message,
  actionLabel = campusHomeContent.unavailable.tryAgain,
  signOutAction,
  showUniversitySelection = false,
}: CampusHomeUnavailableStateProps) {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col justify-center gap-6 px-6 py-16">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-600">
        {surfaceLabel}
      </p>
      <h1 className="cp-h1 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
        {heading}
      </h1>
      <Notice tone="warning"><p className="cp-body max-w-xl">{message}</p></Notice>
      <Link
        className="inline-flex min-h-11 w-fit items-center rounded-full bg-slate-950 px-5 py-3 text-sm font-semibold text-white underline-offset-4 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
        href="/"
      >
        {actionLabel}
      </Link>
      {showUniversitySelection ? (
        <Link
          className="inline-flex min-h-11 min-w-11 w-fit items-center rounded-sm px-2 text-sm font-semibold text-slate-950 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
          href="/select-university"
        >
          {campusHomeContent.unavailable.selectUniversity}
        </Link>
      ) : null}
      {signOutAction ? (
        <form action={signOutAction}>
          <StudentSignOutSubmit idleLabel={campusHomeContent.signOut} />
        </form>
      ) : null}
    </main>
  );
}

type CampusHomeErrorStateProps = Readonly<{
  surface?: "campus-home" | "publication";
  publicationReturnHref?: string;
  recoveryTenantSlug?: string;
  feedFailureTenantSlug?: string;
  feedFailureSignOutAction?: () => Promise<void>;
}>;

export function CampusHomeErrorState({
  surface = "campus-home",
  publicationReturnHref,
  recoveryTenantSlug,
  feedFailureTenantSlug,
  feedFailureSignOutAction,
}: CampusHomeErrorStateProps) {
  const isPublication = surface === "publication";
  const isCursorRecovery = recoveryTenantSlug !== undefined;
  const cursorErrorId = isCursorRecovery ? "campus-home-cursor-error" : undefined;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col justify-center gap-6 px-6 py-16">
      <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate-600">
        {isPublication
          ? campusHomeContent.error.publicationLabel
          : campusHomeContent.error.campusHomeLabel}
      </p>
      <h1 className="cp-h1 text-3xl font-semibold tracking-tight text-slate-950 sm:text-4xl">
        {isPublication
          ? campusHomeContent.error.publicationHeading
          : campusHomeContent.error.campusHomeHeading}
      </h1>
      <Notice tone="warning"><p
        id={cursorErrorId}
        role={isCursorRecovery ? "status" : undefined}
        className="cp-body max-w-xl"
      >
        {isCursorRecovery
          ? campusHomeContent.error.invalidCursorMessage
          : campusHomeContent.error.message}
      </p></Notice>
      <a
        className="inline-flex min-h-11 w-fit items-center rounded-full border border-slate-500 px-5 py-3 text-sm font-semibold text-slate-950 underline-offset-4 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
        aria-describedby={cursorErrorId}
        href={
          isCursorRecovery
            ? "/?tenant=" + encodeURIComponent(recoveryTenantSlug)
            : ""
        }
      >
        {isCursorRecovery
          ? campusHomeContent.viewLatestUpdates
          : campusHomeContent.error.tryAgain}
      </a>
      {isPublication ? (
        <Link
          className="inline-flex min-h-11 min-w-11 w-fit items-center rounded-sm px-2 text-sm font-semibold text-slate-950 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
          href={publicationReturnHref ?? "/"}
        >
          {campusHomeContent.publicationDetail.backToCampusHome}
        </Link>
      ) : null}
      {feedFailureTenantSlug !== undefined ? (
        <>
          <CampusHomeNavigation
            tenantSlug={feedFailureTenantSlug}
            omitCampusHomeLink
          />
          <StudentUniversitySwitchLink />
          {feedFailureSignOutAction ? (
            <form action={feedFailureSignOutAction}>
              <StudentSignOutSubmit idleLabel={campusHomeContent.signOut} />
            </form>
          ) : null}
        </>
      ) : null}
    </main>
  );
}
