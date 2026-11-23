import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound, redirect } from "next/navigation";

import type {
  CampusHomeDetailResult,
  CampusHomeRequest,
} from "@/application/content/campus-home";

import { CampusHomeErrorState } from "@/components/campus-home/home-states";
import { PublicationDetail } from "@/components/campus-home/publication-detail";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";

export const metadata: Metadata = {
  title: "Publication details | CampusHub",
};

type PublicationDetailPageProps = Readonly<{
  params: Promise<{ publicationId: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}>;

async function loadPublicationDetail(
  trustedRequest: CampusHomeRequest,
  publicationId: string,
): Promise<CampusHomeDetailResult | null> {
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
}

export default async function PublicationDetailPage({
  params,
  searchParams,
}: PublicationDetailPageProps) {
  await connection();

  const query = await searchParams;
  const tenantHint = query?.tenant;
  const access = await resolveStudentHomeContext({
    mode: "current",
    expectedTenantSlug:
      tenantHint === undefined
        ? undefined
        : typeof tenantHint === "string"
          ? tenantHint
          : "",
  });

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
  const result = await loadPublicationDetail(access.request, publicationId);
  if (result === null) {
    return <CampusHomeErrorState surface="publication" />;
  }
  if (result.outcome !== "FOUND") {
    notFound();
  }

  return (
    <PublicationDetail
      tenantSlug={access.tenantSlug}
      tenantDisplayName={access.request.tenantDisplayName}
      publication={result.publication}
    />
  );
}
