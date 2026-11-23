import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";

import {
  CampusHomeUnavailableState,
} from "@/components/campus-home/home-states";
import {
  StudentResultHistoryPage,
  StudentSportsReadRetryState,
} from "@/components/sports/result-surfaces";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import type { StudentResultHistoryPageReadResult } from "@/application/sports/list-results";
import { parseResultRevisionBoundary } from "@/domain/sports/results";

export const metadata: Metadata = {
  title: "Correction history | CampusHub",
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
      <CampusHomeUnavailableState />
    );
  }

  const { resultId } = await params;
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
        resultLabel="Published Result correction history"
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
    return <StudentSportsReadRetryState surface="Correction history" />;
  }
  if (history.outcome === "DENIED" && history.code === "PERSISTENCE_FAILED") {
    return <StudentSportsReadRetryState surface="Correction history" />;
  }
  if (history.outcome !== "HISTORY_PAGE") {
    return <CampusHomeUnavailableState />;
  }

  return (
    <StudentResultHistoryPage
      tenantSlug={access.tenantSlug}
      tenantDisplayName={access.request.tenantDisplayName}
      tenantTimezone={access.request.tenantTimezone}
      resultId={resultId}
      resultLabel="Published Result correction history"
      history={history.items}
      hasEarlier={history.hasEarlier}
      hasLatest={history.hasLatest}
    />
  );
}
