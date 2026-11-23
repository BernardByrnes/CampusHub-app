import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import type {
  CampusHomeFeedResult,
  CampusHomeRequest,
} from "@/application/content/campus-home";

import { CampusHomePage } from "@/components/campus-home/campus-home-page";
import {
  CampusHomeErrorState,
  CampusHomeUnavailableState,
} from "@/components/campus-home/home-states";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";

export const metadata: Metadata = {
  title: "Campus Home | CampusHub",
};

type StudentHomePageProps = Readonly<{
  searchParams?: Promise<
    Record<string, string | string[] | undefined>
  >;
}>;

function cursorFromSearchParams(
  searchParams: Record<string, string | string[] | undefined> | undefined,
): string | null {
  const value = searchParams?.cursor;
  return typeof value === "string" ? value : null;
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

async function loadCampusHomeFeed(
  trustedRequest: CampusHomeRequest,
  searchParams: StudentHomePageProps["searchParams"],
): Promise<CampusHomeFeedResult | null> {
  try {
    const { createCampusHomeService } = await import(
      "@/server/home/create-campus-home-service"
    );
    return await createCampusHomeService().getFeed({
      ...trustedRequest,
      cursor: cursorFromSearchParams(await searchParams),
      now: new Date(),
    });
  } catch {
    return null;
  }
}

export default async function StudentHomePage({
  searchParams,
}: StudentHomePageProps) {
  await connection();

  const query = await searchParams;
  const access = await resolveStudentHomeContext({
    mode: "current",
    expectedTenantSlug: tenantHintFromSearchParams(query),
  });

  if (access.status === "AUTH_REQUIRED") {
    redirect("/sign-in");
  }
  if (access.status === "SELECTION_REQUIRED") {
    redirect("/select-university");
  }
  if (access.status !== "READY") {
    return access.status === "UNAVAILABLE" ? (
      <CampusHomeErrorState />
    ) : (
      <CampusHomeUnavailableState />
    );
  }

  const result = await loadCampusHomeFeed(access.request, searchParams);
  if (result === null || result.outcome !== "READY") {
    return <CampusHomeErrorState />;
  }

  return (
    <CampusHomePage
      tenantSlug={access.tenantSlug}
      tenantDisplayName={result.tenantDisplayName}
      items={result.items}
      nextCursor={result.nextCursor}
    />
  );
}
