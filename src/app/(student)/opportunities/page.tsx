import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { localSaveFixture } from "@/server/opportunities/local-save-fixture";
import { isLocalHostedOpportunityReadMode } from "@/server/opportunities/local-hosted-opportunity-mode";
import { opportunityBoardType } from "@/domain/opportunities/opportunity-search";
import { readStudentOpportunities } from "@/server/opportunities/read-student-opportunities";
import { opportunityListHref } from "@/components/opportunities/opportunity-list-filter";
import { OpportunityCollectionPage, OpportunitiesUnavailable } from "@/components/opportunities/opportunity-surfaces";

export const metadata: Metadata = { title: "Opportunities | CampusHub", robots: { index: false, follow: false } };

export default async function StudentOpportunitiesRoute({ searchParams }: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const query=await searchParams,tenant=query?.tenant;
  const hosted = isLocalHostedOpportunityReadMode();
  const type = opportunityBoardType(query?.type);
  const result = await readStudentOpportunities({
    expectedTenantSlug: typeof tenant === "string" || tenant === undefined ? tenant : "",
    page: { afterId: query?.after ?? null, ...(hosted ? { type } : {}) },
  });
  if (result.status === "AUTH_REQUIRED") redirect("/sign-in");
  if (result.status === "SELECTION_REQUIRED") redirect("/select-university");
  if(result.status==="INVALID_PAGE")return <OpportunitiesUnavailable restartHref={opportunityListHref(result.tenantSlug,query?.type)}/>;
  if (result.status !== "COLLECTION") return <OpportunitiesUnavailable error={result.status === "UNAVAILABLE"} />;
  const hostedReadOnly = "hostedReadOnly" in result && result.hostedReadOnly === true;
  return <OpportunityCollectionPage campus={result} opportunities={result.opportunities} complete={result.complete} pagination={result.pagination}
    {...(hostedReadOnly ? { hostedType: type } : localSaveFixture() ? { showLocalSave: true } : {})} />;
}
