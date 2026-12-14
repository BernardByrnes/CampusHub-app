import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import { StudentFixturesPage } from "@/components/sports/fixture-surfaces";
import {
  StudentSportsReadRetryState,
  StudentSportsUnavailableState,
} from "@/components/sports/result-surfaces";
import { studentSportsContent } from "@/components/sports/student-sports-content";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import type { StudentFixturePageReadResult } from "@/application/sports/list-fixtures";

export const metadata: Metadata = {
  title: `${studentSportsContent.fixtures.heading} | CampusHub`,
};

type StudentSportsSearchParams = Record<
  string,
  string | string[] | undefined
>;

type FixturePageProps = Readonly<{
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}>;

function tenantHintFromSearchParams(
  params: StudentSportsSearchParams | undefined,
): string | undefined {
  const value = params?.tenant;
  if (value === undefined) {
    return undefined;
  }
  return typeof value === "string" ? value : "";
}

function displayFilter(
  params: StudentSportsSearchParams | undefined,
  key: string,
): string | undefined {
  const value = params?.[key];
  if (typeof value !== "string") {
    return undefined;
  }
  const normalized = value.trim();
  return normalized.length === 0 ? undefined : normalized;
}

export default async function StudentFixturesRoute({ searchParams }: FixturePageProps) {
  await connection();
  const params = await searchParams;
  const access = await resolveStudentHomeContext({
    mode: "current",
    expectedTenantSlug: tenantHintFromSearchParams(params),
  });

  if (access.status === "AUTH_REQUIRED") {
    redirect("/sign-in");
  }
  if (access.status === "SELECTION_REQUIRED") {
    redirect("/select-university");
  }
  if (access.status !== "READY") {
    return access.status === "UNAVAILABLE" ? (
      <StudentSportsReadRetryState surface="Fixtures" />
    ) : (
      <StudentSportsUnavailableState surface="Fixtures" />
    );
  }

  let result: StudentFixturePageReadResult | null = null;
  let loadFailed = false;
  try {
    const { createListFixturesService } = await import(
      "@/server/sports/create-fixture-services"
    );
    result = await createListFixturesService().listStudentFixturePage({
      trustedContext: access.request.context,
      requestedTenantId: access.request.context.tenantId,
      cursor: params?.cursor,
      filters: {
        sportName: params?.sport,
        competitionName: params?.competition,
        teamName: params?.team,
        state: params?.state,
      },
    });
  } catch {
    loadFailed = true;
  }

  if (loadFailed || result === null) {
    return <StudentSportsReadRetryState surface="Fixtures" />;
  }
  if (result.outcome === "DENIED" && result.code === "PERSISTENCE_FAILED") {
    return <StudentSportsReadRetryState surface="Fixtures" />;
  }
  if (result.outcome === "DENIED" && result.code === "INVALID_INPUT") {
    return (
      <StudentFixturesPage
        items={[]}
        invalidRequest
        tenantSlug={access.tenantSlug}
        tenantDisplayName={access.request.tenantDisplayName}
        tenantTimezone={access.request.tenantTimezone}
      />
    );
  }
  if (result.outcome === "INVALID_CURSOR") {
    return (
      <StudentFixturesPage
        items={[]}
        selectedSport={displayFilter(params, "sport")}
        selectedCompetition={displayFilter(params, "competition")}
        selectedTeam={displayFilter(params, "team")}
        selectedState={displayFilter(params, "state")}
        invalidCursor
        continuationPage
        tenantSlug={access.tenantSlug}
        tenantDisplayName={access.request.tenantDisplayName}
        tenantTimezone={access.request.tenantTimezone}
      />
    );
  }
  if (result.outcome !== "READY") {
    return <StudentSportsUnavailableState surface="Fixtures" />;
  }

  return (
    <StudentFixturesPage
      items={result.items}
      selectedSport={displayFilter(params, "sport")}
      selectedCompetition={displayFilter(params, "competition")}
      selectedTeam={displayFilter(params, "team")}
      selectedState={displayFilter(params, "state")}
      nextCursor={result.nextCursor}
      currentCursor={
        typeof params?.cursor === "string" ? params.cursor : undefined
      }
      continuationPage={params?.cursor !== undefined}
      tenantSlug={access.tenantSlug}
      tenantDisplayName={access.request.tenantDisplayName}
      tenantTimezone={access.request.tenantTimezone}
    />
  );
}
