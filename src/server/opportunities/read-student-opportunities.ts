import "server-only";

import { readActiveOpportunityCollection, readOpportunityDetail } from "@/application/opportunities/read-opportunity";
import type { CampusHomeRequest } from "@/application/content/campus-home";
import type { resolveStudentHomeContext } from "@/server/context/student-home-context";
import { isUuid } from "@/domain/identifiers/uuid";
import { parseOpportunityBoardFilter } from "@/domain/opportunities/opportunity-search";
import { isLocalHostedOpportunityReadMode } from "./local-hosted-opportunity-mode";
import { readHostedStudentProofContract } from "@/server/config/hosted-read-proof-contract";
import { getServerEnv } from "@/server/config/env";
import { isValidTenantSlug } from "@/domain/tenancy/tenant";

type Query = Readonly<{ expectedTenantSlug?: string; opportunityId?: string; page?:Readonly<{afterId:unknown;type?:unknown;keyword?:unknown;beforeId?:unknown}> }>;
type ContextResolver = typeof resolveStudentHomeContext;
type CollectionReader = typeof readActiveOpportunityCollection;
type DetailReader = typeof readOpportunityDetail;
type Readers = Readonly<{
  collection(scope: Parameters<CollectionReader>[0]): ReturnType<CollectionReader>;
  detail(scope: Parameters<DetailReader>[0]): ReturnType<DetailReader>;
}>;
type Dependencies = Readonly<{ resolveContext: ContextResolver; createReaders(): Promise<Readers> }>;

async function createReaders(scopedAudience?: CampusHomeRequest["sameRequestAudienceReader"]): Promise<Readers> {
  const [{ db }, repository, { DrizzleMembershipRepository }] = await Promise.all([
    import("@/server/db/client"),
    import("@/server/repositories/opportunity-repository"),
    import("@/server/repositories/membership-repository"),
  ]);
  const memberships = new DrizzleMembershipRepository(db);
  const findMembershipAudienceFacts = (tenantId: string, membershipId: string) =>
    scopedAudience ? scopedAudience.findMembershipAudienceFactsByIdForTenant(tenantId, membershipId) :
      memberships.findMembershipAudienceFactsByIdForTenant(tenantId, membershipId);
  return {
    collection: scope => readActiveOpportunityCollection(scope, {
      readPage: (tenantId, limit, after,filter) => repository.readActiveOpportunityCandidatePage(db, tenantId, limit, after,filter),
      findCandidate: (tenantId,id) => repository.findOpportunityReadCandidate(db,tenantId,id),
      resolveBoundary: (tenantId,id,version)=>repository.resolveActiveOpportunityBoundary(db,tenantId,id,version),
      findMembershipAudienceFacts,
    }),
    detail: scope => readOpportunityDetail(scope, {
      findCandidate: (tenantId, id) => repository.findOpportunityReadCandidate(db, tenantId, id),
      findMembershipAudienceFacts,
    }),
  };
}


/** Bounded Home projection from the same fresh trusted request, local learner proof only.
 * This helper is not a route and must never receive client-supplied context.
 */
export async function readHostedOpportunityHomePreview(request: CampusHomeRequest, loadReaders: typeof createReaders = createReaders) {
  if (!isLocalHostedOpportunityReadMode()) return null;
  const {context,tenantFacts,sameRequestAudienceReader}=request;
  if (!isUuid(context.tenantId)||!isUuid(context.membershipId)||context.tenantId!==tenantFacts.tenantId||
      context.tenantStatus!=="active"||tenantFacts.tenantStatus!=="active"||context.membershipStatus!=="verified"||
      !sameRequestAudienceReader) return null;
  try{
    const readers=await loadReaders(sameRequestAudienceReader);
    const result=await readers.collection({tenantId:context.tenantId,viewer:{kind:"membership",context},tenantFacts,page:{afterId:null}});
    if(result.outcome!=="FOUND"||result.nextAfterId===undefined)return null;
    const item=result.opportunities[0];
    return item&&item.state==="active"?item:null;
  }catch{return null;}
}

/** Only authenticated, selected-Tenant student context can reach readers.
 * Query fields are hints/identifiers, never identity or authority. */
export async function readStudentOpportunities(query: Query, dependencies?: Dependencies) {
  return readScopedStudentOpportunities(query,dependencies,false);
}

/** Ordinary Board, never an admission extension of the hosted fictional POST.
 * Reuses fresh selected-Tenant identity and verified ordinary Membership. */
export async function readOrdinaryOpportunityBoard(query: Readonly<{expectedTenantSlug?:string;page:Readonly<{type:unknown;keyword:unknown;afterId:unknown;beforeId:unknown}>}>, dependencies?:Dependencies) {
  if(isLocalHostedOpportunityReadMode() || process.env.CAMPUSHUB_HOSTED_TEST_MODE || readHostedStudentProofContract(process.env))return {status:"DENIED"} as const;
  return readScopedStudentOpportunities(query,dependencies,true);
}

/** Same ordinary scope check before private server-action dispatch. */
export async function readOrdinaryOpportunityBoardAction(requestHeaders:Headers, tenant:string, form:FormData, dependencies?:Dependencies) {
  const { parseOrdinaryOpportunityBoardForm }=await import("@/domain/opportunities/ordinary-board");
  let origin:string;
  try{const url=getServerEnv().CAMPUSHUB_AUTH_URL;if(!url)return null;origin=new URL(url).origin;}catch{return null;}
  if(!isValidTenantSlug(tenant)||requestHeaders.get("host")!==new URL(origin).host||requestHeaders.get("origin")!==origin)return null;
  const filters=parseOrdinaryOpportunityBoardForm(form);
  if(!filters)return {message:"invalid" as const};
  const result=await readOrdinaryOpportunityBoard({expectedTenantSlug:tenant,page:{type:filters.type,keyword:filters.keyword,afterId:filters.afterId,beforeId:filters.beforeId}},dependencies);
  if(result.status==="INVALID_PAGE")return {message:"page_changed" as const};
  if(result.status!=="COLLECTION"||!result.pagination||result.tenantSlug!==tenant||"hostedReadOnly" in result)return null;
  return {filters,items:result.opportunities,complete:result.complete,next:result.pagination.nextAfterId,previous:result.pagination.previousBeforeId??null};
}

async function readScopedStudentOpportunities(query:Query,dependencies:Dependencies|undefined,ordinaryBoard:boolean) {
  try {
    const hostedReadOnly = isLocalHostedOpportunityReadMode();
    if (!hostedReadOnly && !ordinaryBoard && (query.page?.type !== undefined || query.page?.keyword !== undefined || query.page?.beforeId!==undefined)) return {status:"DENIED"} as const;
    const resolveContext = dependencies?.resolveContext ?? (await import("@/server/context/student-home-context")).resolveStudentHomeContext;
    const contextQuery = { mode: "current" as const, expectedTenantSlug: query.expectedTenantSlug };
    const access = hostedReadOnly
      ? await resolveContext(contextQuery, undefined, { localHostedReadOnly: true })
      : await resolveContext(contextQuery);
    if (access.status !== "READY") return { status: access.status } as const;
    const { context, tenantFacts, tenantDisplayName, tenantTimezone } = access.request;
    if (!isUuid(context.tenantId) || !isUuid(context.membershipId) ||
        context.tenantId !== tenantFacts.tenantId || context.tenantStatus !== "active" ||
        tenantFacts.tenantStatus !== "active" || context.membershipStatus !== "verified" ||
        (query.expectedTenantSlug !== undefined && access.tenantSlug !== query.expectedTenantSlug)) {
      return { status: "DENIED" } as const;
    }
    if (query.opportunityId !== undefined && !isUuid(query.opportunityId)) return { status: "NOT_FOUND" } as const;
    const display = { tenantSlug: access.tenantSlug, tenantDisplayName, tenantTimezone };
    const board = (hostedReadOnly||ordinaryBoard) && query.page !== undefined
      ? parseOpportunityBoardFilter(query.page.type === undefined ? null : query.page.type, query.page.keyword === undefined ? "" : query.page.keyword)
      : undefined;
    if (board === null) return { status: "INVALID_PAGE", ...display } as const;
    if(query.page!==undefined&&query.page.afterId!==null&&!isUuid(query.page.afterId))return { status:"INVALID_PAGE",...display } as const;
    const afterId=query.page!==undefined&&isUuid(query.page.afterId)?query.page.afterId.toLowerCase():null;
    const rawBefore=query.page?.beforeId;
    if(ordinaryBoard&&rawBefore!==null&&rawBefore!==undefined&&(!isUuid(rawBefore)||afterId!==null))return {status:"INVALID_PAGE",...display} as const;
    const beforeId=ordinaryBoard&&isUuid(rawBefore)?rawBefore.toLowerCase():null;
    const readers = dependencies ? await dependencies.createReaders() : await createReaders(hostedReadOnly ? access.request.sameRequestAudienceReader : undefined);
    const scope = { tenantId: context.tenantId, viewer: { kind: "membership" as const, context }, tenantFacts };
    if (query.opportunityId !== undefined) {
      const result = await readers.detail({ ...scope, opportunityId: query.opportunityId });
      if (result.outcome !== "FOUND" || result.opportunity.id !== query.opportunityId) return { status: "NOT_FOUND" } as const;
      if (hostedReadOnly) {
        const { id, type, title, description, providerName, eligibility, deadline, state } = result.opportunity;
        return { status: "DETAIL", ...display, hostedReadOnly: true, opportunity: { id, type, title, description, providerName, eligibility, deadline, state } } as const;
      }
      return { status: "DETAIL", ...display, opportunity: result.opportunity } as const;
    }
    // Home only needs its first eligible highlight. Use the same bounded,
    // database-scoped first page as the board, even without an explicit page.
    const explicitPage = query.page !== undefined;
    const result = await readers.collection({ ...scope, page: { afterId, ...(board ? { filter: board } : {}),...(ordinaryBoard?{includePrevious:true as const,...(beforeId?{beforeId}:{})}:{}) } });
    if (result.outcome !== "FOUND") return explicitPage && (afterId !== null||beforeId!==null)
      ? { status: "INVALID_PAGE", ...display } as const
      : { status: "DENIED" } as const;
    if (result.nextAfterId === undefined) return { status: "UNAVAILABLE" } as const;
    return {
      status: "COLLECTION", ...display, opportunities: result.opportunities,
      complete: result.complete && (explicitPage || result.nextAfterId === null),
      ...(hostedReadOnly ? { hostedReadOnly: true as const } : {}),
      ...(explicitPage ? { pagination: { afterId, nextAfterId: result.nextAfterId,...(ordinaryBoard?{beforeId,previousBeforeId:result.previousBeforeId??null}:{}) } } : {}),
    } as const;
  } catch {
    return { status: "UNAVAILABLE" } as const;
  }
}
