import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { localSaveFixture } from "@/server/opportunities/local-save-fixture";
import { readStudentOpportunities } from "@/server/opportunities/read-student-opportunities";
import { opportunityListHref } from "@/components/opportunities/opportunity-list-filter";
import { OpportunityDetailPage, OpportunitiesUnavailable } from "@/components/opportunities/opportunity-surfaces";

export const metadata: Metadata = { title: "Opportunity details | CampusHub", robots: { index: false, follow: false } };

export default async function StudentOpportunityDetailRoute({ params, searchParams }: {
  params: Promise<{ opportunityId: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const query=await searchParams,tenant=query?.tenant;
  const { opportunityId } = await params;
  const result = await readStudentOpportunities({ opportunityId, expectedTenantSlug: typeof tenant === "string" || tenant === undefined ? tenant : "" });
  if (result.status === "AUTH_REQUIRED") redirect("/sign-in");
  if (result.status === "SELECTION_REQUIRED") redirect("/select-university");
  if (result.status !== "DETAIL") return <OpportunitiesUnavailable error={result.status === "UNAVAILABLE"} />;
  const hostedReadOnly = "hostedReadOnly" in result && result.hostedReadOnly === true;
  const saveControl = !hostedReadOnly && localSaveFixture() && result.opportunity.state === "active" ? await (await import("@/server/opportunities/local-save")).readLocalSaveControl(result.tenantSlug, opportunityId) : null;
  const listHref=opportunityListHref(result.tenantSlug,query?.type,query?.after,hostedReadOnly?undefined:query?.before);
  return <OpportunityDetailPage campus={result} opportunity={result.opportunity} hostedReadOnly={hostedReadOnly} backPageHref={listHref!==opportunityListHref(result.tenantSlug)?listHref:undefined} reportControl={!hostedReadOnly&&process.env.CAMPUSHUB_LOCAL_SERIOUS_REPORT_PHASE==="fictional-v1"&&result.opportunity.state==="active"?await (await import("@/components/opportunities/serious-report-panels")).SeriousOpportunityReport({tenant:result.tenantSlug,id:opportunityId}):null} {...(saveControl?{saveControl}:{})} />;
}
