import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { localSaveFixture } from "@/server/opportunities/local-save-fixture";
import { readStudentOpportunities } from "@/server/opportunities/read-student-opportunities";
import { OpportunityCollectionPage, OpportunitiesUnavailable } from "@/components/opportunities/opportunity-surfaces";

export const metadata: Metadata = { title: "Opportunities | CampusHub", robots: { index: false, follow: false } };

export default async function StudentOpportunitiesRoute({ searchParams }: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const tenant = (await searchParams)?.tenant;
  const result = await readStudentOpportunities({ expectedTenantSlug: typeof tenant === "string" || tenant === undefined ? tenant : "" });
  if (result.status === "AUTH_REQUIRED") redirect("/sign-in");
  if (result.status === "SELECTION_REQUIRED") redirect("/select-university");
  if (result.status !== "COLLECTION") return <OpportunitiesUnavailable error={result.status === "UNAVAILABLE"} />;
  return <OpportunityCollectionPage campus={result} opportunities={result.opportunities} complete={result.complete} {...(localSaveFixture()?{showLocalSave:true}:{})} />;
}
