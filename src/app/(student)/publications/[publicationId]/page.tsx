import type { Metadata } from "next";
import { cache, type ReactNode } from "react";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";

import type {
  CampusHomeDetailResult,
  CampusHomeRequest,
} from "@/application/content/campus-home";

import { CampusHomeErrorState } from "@/components/campus-home/home-states";
import { campusHomeContent } from "@/components/campus-home/campus-home-content";
import { PublicationDetail } from "@/components/campus-home/publication-detail";
import { browseCampusUpdates, campusUpdatesHref, normalizeCampusUpdatesQuery } from "@/components/campus-home/campus-updates-browse";
import { decodePublicationCursor } from "@/domain/content/publication-collection";
import { isUuid } from "@/domain/identifiers/uuid";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import { localPublicationFixture } from "@/server/publications/local-publication-fixture";
import { PublicationLocalReportForm, type ReportFormState } from "@/components/campus-home/publication-local-report-form";

const publicationDetailsMetadata: Metadata = {
  title: campusHomeContent.publicationDetail.browserTitle,
};

type PublicationDetailPageProps = Readonly<{
  params: Promise<{ publicationId: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}>;

function normalizeTenantHint(
  tenantHint: string | string[] | undefined,
): string | undefined {
  return tenantHint === undefined
    ? undefined
    : typeof tenantHint === "string"
      ? tenantHint
      : "";
}

const resolvePublicationContext = cache(
  (expectedTenantSlug: string | undefined) =>
    resolveStudentHomeContext({ mode: "current", expectedTenantSlug }),
);

const loadPublicationDetail = cache(
  async (
    trustedRequest: CampusHomeRequest,
    publicationId: string,
  ): Promise<CampusHomeDetailResult | null> => {
    try {
      const { createCampusHomeService } = await import(
        "@/server/home/create-campus-home-service"
      );
      return await createCampusHomeService().getDetail({
        ...trustedRequest,
        publicationId,
        now: new Date(),
      });
    } catch {
      return null;
    }
  },
);

export async function generateMetadata({
  params,
  searchParams,
}: PublicationDetailPageProps): Promise<Metadata> {
  await connection();

  const query = await searchParams;
  const access = await resolvePublicationContext(
    normalizeTenantHint(query?.tenant),
  );
  if (access.status !== "READY") {
    return publicationDetailsMetadata;
  }

  const { publicationId } = await params;
  if (!isUuid(publicationId)) {
    return publicationDetailsMetadata;
  }

  const result = await loadPublicationDetail(access.request, publicationId);
  return result?.outcome === "FOUND"
    ? { title: `${result.publication.title} | CampusHub` }
    : publicationDetailsMetadata;
}

export default async function PublicationDetailPage({
  params,
  searchParams,
}: PublicationDetailPageProps) {
  await connection();

  const query = await searchParams;
  const access = await resolvePublicationContext(
    normalizeTenantHint(query?.tenant),
  );

  if (access.status === "AUTH_REQUIRED") {
    redirect("/sign-in");
  }
  if (access.status === "SELECTION_REQUIRED") {
    redirect("/select-university");
  }
  if (access.status === "DENIED") {
    notFound();
  }
  if (access.status !== "READY") {
    return <CampusHomeErrorState surface="publication" />;
  }

  const { publicationId } = await params;
  if (!isUuid(publicationId)) {
    notFound();
  }

  const fromCursor = query?.fromCursor;
  const returnCursor =
    typeof fromCursor === "string" && decodePublicationCursor(fromCursor) !== null
      ? fromCursor
      : undefined;

  const browse = browseCampusUpdates(query?.fromView);
  const publicationQuery = browse ? normalizeCampusUpdatesQuery(query?.fromQ) : "";
  const result = await loadPublicationDetail(access.request, publicationId);
  if (result === null) {
    const publicationReturnHref = campusUpdatesHref(access.tenantSlug, returnCursor, browse, publicationQuery);

    return (
      <CampusHomeErrorState
        surface="publication"
        publicationReturnHref={publicationReturnHref}
      />
    );
  }
  if (result.outcome !== "FOUND") {
    notFound();
  }

  let reportSection: ReactNode = null;
  if (localPublicationFixture()?.reportEnabled) {
    const { readLocalPublicationReport } = await import("@/server/publications/local-publication-report");
    const report = await readLocalPublicationReport(access.tenantSlug,result.publication);
    if (report) {
      const slug=access.tenantSlug, id=publicationId, version=report.version;
      async function submit(_previous: ReportFormState, form: FormData): Promise<ReportFormState> {
        "use server";
        const { submitLocalPublicationReport } = await import("@/server/publications/local-publication-report");
        return submitLocalPublicationReport(slug,id,version,form);
      }
      reportSection=<PublicationLocalReportForm received={report.received} action={submit} />;
    }
  }

  return (
    <PublicationDetail
      tenantSlug={access.tenantSlug}
      tenantDisplayName={access.request.tenantDisplayName}
      tenantTimezone={access.request.tenantTimezone}
      publication={result.publication}
      returnCursor={returnCursor}
      browseUpdates={browse}
      publicationQuery={publicationQuery}
      {...(reportSection ? { reportSection } : {})}
    />
  );
}
