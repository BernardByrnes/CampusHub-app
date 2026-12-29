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
import { readHostedStudentProofContract } from "@/server/config/hosted-read-proof-contract";
import { localPublicationFixture } from "@/server/publications/local-publication-fixture";
import {headers} from "next/headers";
import Link from "next/link";
import {localModerationFixture} from "@/server/publications/local-moderation-fixture";
import {LocalModerationForm,type State} from "@/components/campus-home/local-moderation-form";
import {localModerationFields} from "@/domain/content/local-moderation";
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

const resolvePublicationContext = cache((expectedTenantSlug: string | undefined) => {
  const input={mode:"current" as const,expectedTenantSlug};
  return readHostedStudentProofContract(process.env)?resolveStudentHomeContext(input,undefined,{localHostedReadOnly:true}):resolveStudentHomeContext(input);
});

const loadPublicationDetail = cache(
  async (
    trustedRequest: CampusHomeRequest,
    publicationId: string,
  ): Promise<CampusHomeDetailResult | null> => {
    try {
      const { createCampusHomeService } = await import(
        "@/server/home/create-campus-home-service"
      );
      return await createCampusHomeService(trustedRequest).getDetail({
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

  const hostedProof=readHostedStudentProofContract(process.env);
  let reportSection: ReactNode = null;
  if(!hostedProof&&localModerationFixture()){
    const report=await (await import("@/server/publications/local-moderation")).readLocalModerationNotice(await headers(),access.tenantSlug,publicationId);
    if(report){
      const tenant=access.tenantSlug,id=publicationId,version=report.version;
      async function submitNotice(_previous:State,form:FormData):Promise<State>{
        "use server";
        const v=localModerationFields(form,["reason","note"]);if(!v)return "invalid";
        return (await import("@/server/publications/local-moderation")).actLocalModeration(await headers(),{kind:"notice",tenant,publication:id,version,reason:v.reason,note:v.note.trim()||null});
      }
      reportSection=<section aria-labelledby="moderation-report-heading" className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:p-6"><h2 id="moderation-report-heading" className="mb-3 text-xl font-semibold">Report publication</h2><p className="mb-3 text-sm">Fictional local report. Never include personal details.</p>{report.status?<p role="status">{report.status==="closed"?"Your report was closed.":"Your report was received and is pending review."}</p>:<LocalModerationForm mode="notice" action={submitNotice}/>}<Link href={"/my-reports?tenant="+encodeURIComponent(tenant)} className="mt-3 inline-flex min-h-11 items-center font-semibold underline">My reports</Link></section>;
    }
  } else if (!hostedProof&&localPublicationFixture()?.reportEnabled) {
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
      {...(hostedProof?{hostedReadOnly:hostedProof.mode}:{})}
      {...(reportSection ? { reportSection } : {})}
    />
  );
}
