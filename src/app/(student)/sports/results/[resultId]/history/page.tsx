import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import {
  StudentResultHistoryPage,
  StudentSportsReadRetryState,
  StudentSportsUnavailableState,
} from "@/components/sports/result-surfaces";
import { studentSportsContent } from "@/components/sports/student-sports-content";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import type { StudentResultHistoryPageReadResult } from "@/application/sports/list-results";
import { parseResultRevisionBoundary } from "@/domain/sports/results";
import { parseSportName } from "@/domain/sports/sports";
import { isUuid } from "@/domain/identifiers/uuid";

export const metadata: Metadata = {
  title: `${studentSportsContent.results.historyHeading} | CampusHub`,
};

type StudentSportsSearchParams = Record<
  string,
  string | string[] | undefined
>;

type ResultHistoryPageProps = Readonly<{
  params: Promise<{ resultId: string }>;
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

function returnFilter(value: string | string[] | undefined): string | undefined {
  return typeof value === "string"
    ? parseSportName(value.trim()) ?? undefined
    : undefined;
}

function returnFiltersFromSearchParams(
  params: StudentSportsSearchParams | undefined,
): Readonly<{ sport?: string; competition?: string; team?: string; teamId?: string }> {
  return {
    sport: returnFilter(params?.sport),
    competition: returnFilter(params?.competition),
    team: returnFilter(params?.team),
    ...(isUuid(params?.teamId)?{teamId:params.teamId.toLowerCase()}:{}),
  };
}

function returnCursorFromSearchParams(
  value: string | string[] | undefined,
): string | undefined {
  if (typeof value !== "string" || value.length > 47) return undefined;
  const separator = value.indexOf(".");
  if (separator === -1 || separator !== value.lastIndexOf(".")) return undefined;

  const resultId = value.slice(0, separator);
  const revisionBoundary = value.slice(separator + 1);
  return isUuid(resultId) && parseResultRevisionBoundary(revisionBoundary) !== null
    ? value
    : undefined;
}

export default async function StudentResultHistoryRoute({
  params,
  searchParams,
}: ResultHistoryPageProps) {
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
      <StudentSportsReadRetryState surface="Correction history" />
    ) : (
      <StudentSportsUnavailableState surface="Correction history" />
    );
  }

  const { resultId } = await params;
  if (!isUuid(resultId)) {
    return <StudentSportsUnavailableState surface="Correction history" />;
  }
  const returnCursor = returnCursorFromSearchParams(query?.fromCursor);
  const hasBefore = query?.before !== undefined;
  const before = hasBefore
    ? parseResultRevisionBoundary(query?.before)
    : undefined;
  if (hasBefore && before === null) {
    return (
      <StudentResultHistoryPage
        tenantSlug={access.tenantSlug}
        tenantDisplayName={access.request.tenantDisplayName}
        tenantTimezone={access.request.tenantTimezone}
        resultId={resultId}
        resultLabel={studentSportsContent.results.historySubtitle}
        returnFilters={returnFiltersFromSearchParams(query)}
        returnCursor={returnCursor}
        history={[]}
        hasEarlier={false}
        hasLatest={true}
        invalidBoundary={true}
      />
    );
  }

  let history: StudentResultHistoryPageReadResult | null = null;
  let loadFailed = false;
  try {
    const { ListResultsService } = await import(
      "@/application/sports/list-results"
    );
    const { DrizzleResultRepository } = await import("@/server/repositories/result-repository");
    const service = new ListResultsService({
      results: new DrizzleResultRepository(),
    });
    history = await service.listCorrectionHistoryPage({
      trustedContext: access.request.context,
      requestedTenantId: access.request.context.tenantId,
      resultId,
      before,
    });
  } catch {
    loadFailed = true;
  }

  if (loadFailed || history === null) {
    return (
      <StudentSportsReadRetryState
        surface="Correction history"
        returnToResultsTenantSlug={access.tenantSlug}
      />
    );
  }
  if (history.outcome === "DENIED" && history.code === "PERSISTENCE_FAILED") {
    return (
      <StudentSportsReadRetryState
        surface="Correction history"
        returnToResultsTenantSlug={access.tenantSlug}
      />
    );
  }
  if (history.outcome !== "HISTORY_PAGE") {
    return <StudentSportsUnavailableState surface="Correction history" />;
  }

  return (
    <StudentResultHistoryPage
      tenantSlug={access.tenantSlug}
      tenantDisplayName={access.request.tenantDisplayName}
      tenantTimezone={access.request.tenantTimezone}
      resultId={resultId}
      resultLabel={studentSportsContent.results.historySubtitle}
      returnFilters={returnFiltersFromSearchParams(query)}
      returnCursor={returnCursor}
      history={history.items}
      hasEarlier={history.hasEarlier}
      hasLatest={history.hasLatest}
    />
  );
}
