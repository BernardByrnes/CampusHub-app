import "server-only";

import {
  RequestContextService,
  type ResolveRequestContextDependencies,
} from "@/application/context/resolve-request-context";
import type { RequestContextResolver } from "@/server/context/request-context";
import { DrizzleMembershipRepository } from "@/server/repositories/membership-repository";
import { DrizzleTenantRepository } from "@/server/repositories/tenant-repository";
import {localRosterClaimConfigured} from "@/server/membership/local-roster-claim-mode";
import {localAffiliationConfigured} from "@/server/membership/local-affiliation-fixture";

/**
 * Wires the provider-neutral application seam to PostgreSQL repositories.
 * Authentication/session resolution remains a separate, deferred boundary.
 */
export function createRequestContextResolver(): RequestContextResolver {
  const dependencies: ResolveRequestContextDependencies = {
    tenants: new DrizzleTenantRepository(),
    memberships: new DrizzleMembershipRepository(),
  };

  const resolver=new RequestContextService(dependencies);
  const claim=localRosterClaimConfigured(),affiliation=localAffiliationConfigured();
  if(!claim&&!affiliation)return resolver;
  return {async resolve(identity,hint){
    const result=await resolver.resolve(identity,hint);
    if(!result.resolved)return result;
    const code=claim?await (await import("@/server/membership/local-roster-claim-status")).localRosterClaimContextCode(result.context):await (await import("@/server/membership/local-affiliation-currentness")).localAffiliationContextCode(result.context);
    return code?{resolved:false,code}:result;
  }};
}
