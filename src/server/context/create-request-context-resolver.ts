import "server-only";

import {
  RequestContextService,
  type ResolveRequestContextDependencies,
} from "@/application/context/resolve-request-context";
import type { RequestContextResolver } from "@/server/context/request-context";
import { DrizzleMembershipRepository } from "@/server/repositories/membership-repository";
import { DrizzleTenantRepository } from "@/server/repositories/tenant-repository";
import {localRosterClaimConfigured} from "@/server/membership/local-roster-claim-mode";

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
  if(!localRosterClaimConfigured())return resolver;
  return {async resolve(identity,hint){
    const result=await resolver.resolve(identity,hint);
    if(!result.resolved)return result;
    const {localRosterClaimContextCode}=await import("@/server/membership/local-roster-claim-status");
    const code=await localRosterClaimContextCode(result.context);
    return code?{resolved:false,code}:result;
  }};
}
