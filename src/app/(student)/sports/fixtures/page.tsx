import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import { StudentFixturesPage } from "@/components/sports/fixture-surfaces";
import { CampusHomeUnavailableState } from "@/components/campus-home/home-states";
import { StudentSportsReadRetryState } from "@/components/sports/result-surfaces";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import type { FixtureReadResult } from "@/application/sports/list-fixtures";

export const metadata: Metadata = {
  title: "Fixtures | CampusHub",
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
      <CampusHomeUnavailableState />
    );
  }

  let result: FixtureReadResult | null = null;
  let loadFailed = false;
  try {
    const { createListFixturesService } = await import(
      "@/server/sports/create-fixture-services"
    );
    result = await createListFixturesService().listFixtures({
      trustedContext: access.request.context,
      requestedTenantId: access.request.context.tenantId,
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
  if (result.outcome !== "READY") {
    return <CampusHomeUnavailableState />;
  }

  return (
    <StudentFixturesPage
      items={result.items}
      selectedSport={displayFilter(params, "sport")}
      selectedCompetition={displayFilter(params, "competition")}
      selectedTeam={displayFilter(params, "team")}
      tenantSlug={access.tenantSlug}
      tenantDisplayName={access.request.tenantDisplayName}
      tenantTimezone={access.request.tenantTimezone}
    />
  );
}
