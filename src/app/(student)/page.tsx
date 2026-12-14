import { cache } from "react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import type {
  CampusHomeFeedResult,
  CampusHomeRequest,
} from "@/application/content/campus-home";
import { decodePublicationCursor } from "@/domain/content/publication-collection";

import { CampusHomePage } from "@/components/campus-home/campus-home-page";
import { campusHomeContent } from "@/components/campus-home/campus-home-content";
import {
  CampusHomeErrorState,
  CampusHomeUnavailableState,
} from "@/components/campus-home/home-states";
import { signOutAction } from "@/server/auth/actions";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";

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

const resolveCampusHomeContext = cache((expectedTenantSlug: string | undefined) =>
  resolveStudentHomeContext({
    mode: "current",
    expectedTenantSlug,
  }),
);

const loadCampusHomeFeed = cache(
  async (
    trustedRequest: CampusHomeRequest,
    cursor: string | null,
  ): Promise<CampusHomeFeedResult | null> => {
    try {
      const { createCampusHomeService } = await import(
        "@/server/home/create-campus-home-service"
      );
      return await createCampusHomeService().getFeed({
        ...trustedRequest,
        cursor,
        now: new Date(),
      });
    } catch {
      return null;
    }
  },
);

export async function generateMetadata({
  searchParams,
}: StudentHomePageProps): Promise<Metadata> {
  await connection();
  const query = await searchParams;
  const cursor = query?.cursor;
  const title = campusHomeContent.campus.browserTitle;
  if (!isPublicationCursor(cursor)) return { title };

  const access = await resolveCampusHomeContext(
    tenantHintFromSearchParams(query),
  );
  if (access.status !== "READY") return { title };

  const result = await loadCampusHomeFeed(access.request, cursor);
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

  const result = await loadCampusHomeFeed(access.request, cursor ?? null);
  if (result === null || result.outcome !== "READY") {
    return (
      <CampusHomeErrorState
        feedFailureTenantSlug={access.tenantSlug}
        feedFailureSignOutAction={signOutAction}
      />
    );
  }

  return (
    <CampusHomePage
      tenantSlug={access.tenantSlug}
      tenantDisplayName={result.tenantDisplayName}
      tenantTimezone={access.request.tenantTimezone}
      items={result.items}
      nextCursor={result.nextCursor}
      returnCursor={cursor ?? undefined}
    />
  );
}
