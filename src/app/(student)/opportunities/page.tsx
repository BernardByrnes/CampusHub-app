import type { Metadata } from "next";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import type {OrdinaryBoardResult} from "@/components/opportunities/ordinary-opportunity-list";
import { localSaveFixture } from "@/server/opportunities/local-save-fixture";
import { isLocalHostedOpportunityReadMode } from "@/server/opportunities/local-hosted-opportunity-mode";
import { opportunityBoardType } from "@/domain/opportunities/opportunity-search";
import { readStudentOpportunities,readOrdinaryOpportunityBoard,readOrdinaryOpportunityBoardAction } from "@/server/opportunities/read-student-opportunities";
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
  const expectedTenantSlug=typeof tenant === "string" || tenant === undefined ? tenant : "";
  const result=hosted?await readStudentOpportunities({expectedTenantSlug,page:{afterId:query?.after??null,type}}):
    await readOrdinaryOpportunityBoard({expectedTenantSlug,page:{type:query?.type===undefined||query.type===""?null:query.type,keyword:"",afterId:query?.after??null,beforeId:query?.before??null}});
  if (result.status === "AUTH_REQUIRED") redirect("/sign-in");
  if (result.status === "SELECTION_REQUIRED") redirect("/select-university");
  if(result.status==="INVALID_PAGE")return <OpportunitiesUnavailable restartHref={opportunityListHref(result.tenantSlug,query?.type)}/>;
  if (result.status !== "COLLECTION") return <OpportunitiesUnavailable error={result.status === "UNAVAILABLE"} />;
  const hostedReadOnly = "hostedReadOnly" in result && result.hostedReadOnly === true;
  const boundTenant=result.tenantSlug;
  async function browse(_previous:OrdinaryBoardResult,form:FormData):Promise<OrdinaryBoardResult> {
    "use server";
    return readOrdinaryOpportunityBoardAction(await headers(),boundTenant,form);
  }
  if(hostedReadOnly)return <OpportunityCollectionPage campus={result} opportunities={result.opportunities} complete={result.complete} pagination={result.pagination} hostedType={type}/>;
  if(!result.pagination)return <OpportunitiesUnavailable error/>;
  const initial={filters:{type,keyword:"",afterId:result.pagination.afterId,beforeId:result.pagination.beforeId??null},items:result.opportunities,complete:result.complete,next:result.pagination.nextAfterId,previous:result.pagination.previousBeforeId??null};
  return <OpportunityCollectionPage campus={result} opportunities={result.opportunities} complete={result.complete} pagination={result.pagination} showLocalSave={!!localSaveFixture()} ordinaryBoard={{initial,action:browse}}/>;
}
