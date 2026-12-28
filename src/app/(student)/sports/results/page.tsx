import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import {
  StudentResultsPage,
  StudentSportsReadRetryState,
  StudentSportsUnavailableState,
} from "@/components/sports/result-surfaces";
import { studentSportsContent } from "@/components/sports/student-sports-content";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import type { StudentResultPageReadResult } from "@/application/sports/list-results";
import { isUuid } from "@/domain/identifiers/uuid";

export const metadata: Metadata = {
  title: `${studentSportsContent.results.heading} | CampusHub`,
};

type StudentSportsSearchParams = Record<
  string,
  string | string[] | undefined
>;

type ResultPageProps = Readonly<{
  searchParams?: Promise<StudentSportsSearchParams>;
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

export default async function StudentResultsRoute({ searchParams }: ResultPageProps) {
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
      <StudentSportsReadRetryState surface="Results" />
    ) : (
      <StudentSportsUnavailableState surface="Results" />
    );
  }

  let result: StudentResultPageReadResult | null = null;
  let loadFailed = false;
  try {
    const { ListResultsService } = await import(
      "@/application/sports/list-results"
    );
    const { DrizzleResultRepository } = await import("@/server/repositories/result-repository");
    const service = new ListResultsService({ results: new DrizzleResultRepository() });
    result = await service.listStudentResultPage({
      trustedContext: access.request.context,
      requestedTenantId: access.request.context.tenantId,
      cursor: params?.cursor,
      filters: {
        sportName: params?.sport,
        competitionName: params?.competition,
        teamName: params?.team,
        ...(params?.teamId!==undefined?{teamId:params.teamId}:{}),
      },
    });
  } catch {
    loadFailed = true;
  }

  if (loadFailed || result === null) {
    return <StudentSportsReadRetryState surface="Results" />;
  }
  if (result.outcome === "DENIED" && result.code === "PERSISTENCE_FAILED") {
    return <StudentSportsReadRetryState surface="Results" />;
  }
  if (result.outcome === "INVALID_CURSOR") {
    return (
      <StudentResultsPage
        items={[]}
        selectedSport={displayFilter(params, "sport")}
        selectedCompetition={displayFilter(params, "competition")}
        selectedTeam={displayFilter(params, "team")}
        selectedTeamId={isUuid(params?.teamId)?params.teamId.toLowerCase():undefined}
        tenantSlug={access.tenantSlug}
        tenantDisplayName={access.request.tenantDisplayName}
        tenantTimezone={access.request.tenantTimezone}
        hasLatest={true}
        invalidPage={true}
      />
    );
  }
  if (result.outcome === "DENIED" && result.code === "INVALID_INPUT") {
    return (
      <StudentResultsPage
        items={[]}
        invalidRequest={true}
        tenantSlug={access.tenantSlug}
        tenantDisplayName={access.request.tenantDisplayName}
        tenantTimezone={access.request.tenantTimezone}
      />
    );
  }
  if (result.outcome !== "READY") {
    return <StudentSportsUnavailableState surface="Results" />;
  }

  return (
    <StudentResultsPage
      items={result.items}
      selectedSport={displayFilter(params, "sport")}
      selectedCompetition={displayFilter(params, "competition")}
      selectedTeam={displayFilter(params, "team")}
        selectedTeamId={isUuid(params?.teamId)?params.teamId.toLowerCase():undefined}
      tenantSlug={access.tenantSlug}
      tenantDisplayName={access.request.tenantDisplayName}
      tenantTimezone={access.request.tenantTimezone}
      nextCursor={result.nextCursor}
      returnCursor={
        typeof params?.cursor === "string" ? params.cursor : undefined
      }
      hasLatest={params?.cursor !== undefined}
    />
  );
}
