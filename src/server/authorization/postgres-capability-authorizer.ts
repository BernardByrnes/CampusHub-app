import "server-only";

import { and, asc, eq, gt, isNull, lte } from "drizzle-orm";

import type {
  MembershipContextReader,
  TenantContextReader,
} from "@/application/context/context-readers";
import {
  parseAssuranceLevel,
} from "@/domain/authorization/assurance-level";
import {
  CAPABILITIES,
  parseCapability,
  parseCapabilityModuleScope,
} from "@/domain/authorization/capability";
import {
  isCapabilityAuthorizationDecision,
  type CapabilityAuthorizationRequest,
  type CapabilityAuthorizer,
} from "@/domain/authorization/capability-authorization";
import type { MfaSessionReference } from "@/domain/authorization/mfa-session-reference";
import { isUuid } from "@/domain/identifiers/uuid";
import { parseMembershipLifecycle } from "@/domain/membership/membership";
import { tenantHasFullFunctionality } from "@/domain/tenancy/tenant";
import type { CampusHubDatabase } from "@/server/db/client";
import { memberships } from "@/server/db/schema/membership";
import { guildTerms, roleGrants } from "@/server/db/schema/governance";
import { publications } from "@/server/db/schema/publication";
import { tenants } from "@/server/db/schema/tenant";
import type { GuildTermAuthorizationReader } from "@/server/repositories/guild-term-repository";
import type { RoleGrantAuthorizationReader } from "@/server/repositories/role-grant-repository";
import { PostgresPrivilegedMutationAuthority } from "./postgres-privileged-mutation-authority";

export type CapabilityClock = Readonly<{
  now(): Date;
}>;

export type PostgresCapabilityAuthorizerDependencies = Readonly<{
  tenants: Pick<TenantContextReader, "findTenantById">;
  memberships: Pick<MembershipContextReader, "findMembershipByIdForTenant">;
  guildTerms: GuildTermAuthorizationReader;
  roleGrants: RoleGrantAuthorizationReader;
  clock?: CapabilityClock;
}>;

type CapabilityTransactionDatabase = Pick<
  CampusHubDatabase,
  "select" | "execute"
>;

type SupportedPublicationCapability =
  | typeof CAPABILITIES.PUBLICATION_CREATE
  | typeof CAPABILITIES.PUBLICATION_EDIT
  | typeof CAPABILITIES.PUBLICATION_PUBLISH;

export type PublicationEditTransactionDecision =
  | Readonly<{ allowed: true }>
  | Readonly<{
      allowed: false;
      code:
        | "PERMISSION_DENIED"
        | "NOT_FOUND"
        | "VERSION_CONFLICT"
        | "INVALID_STATE";
    }>;

export type SportManageTransactionDecision =
  | Readonly<{ allowed: true }>
  | Readonly<{ allowed: false; code: "PERMISSION_DENIED" }>;

type PublicationMutationTransactionOptions = Readonly<{
  publicationId?: string;
  expectedVersion?: number;
  beforeFinalCheck?: () => Promise<void>;
  afterFinalCheck?: (checkedAt: Date) => void;
}>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidDate(value: unknown): value is Date {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

function isPositiveVersion(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1;
}

function isSupportedPublicationCapability(
  value: unknown,
): value is SupportedPublicationCapability {
  return (
    value === CAPABILITIES.PUBLICATION_CREATE ||
    value === CAPABILITIES.PUBLICATION_EDIT ||
    value === CAPABILITIES.PUBLICATION_PUBLISH
  );
}

function isSupportedSportsResource(value: unknown): boolean {
  return (
    value === undefined ||
    value === "sport" ||
    value === "competition" ||
    value === "team" ||
    value === "fixture" ||
    value === "result"
  );
}

function isAuthorizationRequest(
  value: unknown,
): value is CapabilityAuthorizationRequest {
  if (
    !isRecord(value) ||
    !isRecord(value.actor) ||
    !isRecord(value.context) ||
    !isRecord(value.scope)
  ) {
    return false;
  }

  return (
    isNonEmptyString(value.actor.identitySubjectId) &&
    isUuid(value.actor.tenantId) &&
    isUuid(value.actor.membershipId) &&
    parseCapability(value.capability) !== null &&
    isUuid(value.scope.tenantId) &&
    parseCapabilityModuleScope(value.scope.module) !== null &&
    (value.scope.resource === undefined || isNonEmptyString(value.scope.resource)) &&
    tenantHasFullFunctionality(value.context.tenantStatus) &&
    parseMembershipLifecycle(value.context.membershipStatus) !== null &&
    parseAssuranceLevel(value.context.assuranceLevel) !== null
  );
}

/**
 * Current production capability path for Membership-backed Tenant actors.
 * Every decision reloads authoritative lifecycle, term, membership and grant
 * state; no request snapshot or cache is treated as permission.
 */
export class PostgresCapabilityAuthorizer implements CapabilityAuthorizer {
  public constructor(
    private readonly dependencies: PostgresCapabilityAuthorizerDependencies,
  ) {}

  public async authorize(
    request: CapabilityAuthorizationRequest,
  ): Promise<Readonly<{ allowed: true }> | Readonly<{ allowed: false }>> {
    try {
      if (!isAuthorizationRequest(request)) {
        return { allowed: false };
      }

      const capability = request.capability;
      const publicationRequest =
        isSupportedPublicationCapability(capability) &&
        request.scope.module === "publication" &&
        (request.scope.resource === undefined ||
          request.scope.resource === "publication");
      const sportsRequest =
        capability === CAPABILITIES.SPORT_MANAGE &&
        request.scope.module === "sports" &&
        isSupportedSportsResource(request.scope.resource);
      const eventRequest =
        capability === CAPABILITIES.EVENT_MANAGE &&
        request.scope.module === "event" &&
        request.scope.resource === "event";
      if (
        (!publicationRequest && !sportsRequest && !eventRequest) ||
        request.actor.tenantId !== request.scope.tenantId
      ) {
        return { allowed: false };
      }
      const moduleScope = sportsRequest
        ? "sports"
        : eventRequest
          ? "event"
          : "publication";

      const membershipId = request.actor.membershipId;
      if (membershipId === undefined) {
        return { allowed: false };
      }

      const now = this.dependencies.clock?.now() ?? new Date();
      if (!isValidDate(now)) {
        return { allowed: false };
      }

      const tenant = await this.dependencies.tenants.findTenantById(
        request.scope.tenantId,
      );
      if (
        tenant === null ||
        tenant.id !== request.scope.tenantId ||
        !tenantHasFullFunctionality(tenant.status)
      ) {
        return { allowed: false };
      }

      const membership =
        await this.dependencies.memberships.findMembershipByIdForTenant(
          tenant.id,
          membershipId,
        );
      if (
        membership === null ||
        membership.id !== membershipId ||
        membership.tenantId !== tenant.id ||
        membership.identitySubjectId !== request.actor.identitySubjectId ||
        // Current Membership-backed Publication authority accepts only the
        // conservative verified-Membership subset. This is not the permanent
        // privileged-principal model; OD-02/OD-03 and Product §11.3 remain.
        membership.lifecycle !== "verified"
      ) {
        return { allowed: false };
      }

      const term =
        await this.dependencies.guildTerms.findActiveGuildTermForTenant(
          tenant.id,
          now,
        );
      if (
        term === null ||
        term.tenantId !== tenant.id ||
        term.status !== "active" ||
        now < term.startsAt ||
        now >= term.endsAt
      ) {
        return { allowed: false };
      }

      const grant =
        await this.dependencies.roleGrants.findCapabilityGrantForTenant({
          tenantId: tenant.id,
          guildTermId: term.id,
          membershipId: membership.id,
          capability,
          moduleScope,
          now,
          termEndsAt: term.endsAt,
        });
      if (
        grant === null ||
        grant.tenantId !== tenant.id ||
        grant.guildTermId !== term.id ||
        grant.membershipId !== membership.id ||
        grant.capability !== capability ||
        grant.moduleScope !== moduleScope ||
        grant.revokedAt !== null ||
        grant.expiresAt <= now ||
        grant.expiresAt > term.endsAt
      ) {
        return { allowed: false };
      }

      const decision: Readonly<{ allowed: true }> = { allowed: true };
      return isCapabilityAuthorizationDecision(decision)
        ? decision
        : { allowed: false };
    } catch {
      return { allowed: false };
    }
  }

  /**
   * Shared commit-time authority evaluator for the currently supported
   * Publication mutations. When a target is supplied, the Publication lock
   * is acquired after the authority locks and before the fresh check.
   */
  private async authorizePublicationMutationInTransaction(
    database: CapabilityTransactionDatabase,
    request: CapabilityAuthorizationRequest,
    expectedCapability: SupportedPublicationCapability,
    options: PublicationMutationTransactionOptions = {},
  ): Promise<PublicationEditTransactionDecision> {
    try {
      const isPublicationTransition =
        expectedCapability === CAPABILITIES.PUBLICATION_EDIT ||
        expectedCapability === CAPABILITIES.PUBLICATION_PUBLISH;
      if (
        !isAuthorizationRequest(request) ||
        request.capability !== expectedCapability ||
        request.scope.module !== "publication" ||
        (request.scope.resource !== undefined &&
          request.scope.resource !== "publication") ||
        request.actor.tenantId !== request.scope.tenantId ||
        request.actor.membershipId === undefined ||
        (isPublicationTransition &&
          (!isUuid(options.publicationId) ||
            !isPositiveVersion(options.expectedVersion)))
      ) {
        return { allowed: false, code: "PERMISSION_DENIED" };
      }

      const initialNow = this.dependencies.clock?.now() ?? new Date();
      if (!isValidDate(initialNow)) {
        return { allowed: false, code: "PERMISSION_DENIED" };
      }

      const tenantRows = await database
        .select()
        .from(tenants)
        .where(eq(tenants.id, request.scope.tenantId))
        .for("update")
        .limit(1);
      const tenant = tenantRows[0];
      if (
        tenant === undefined ||
        tenant.id !== request.scope.tenantId ||
        !tenantHasFullFunctionality(tenant.status)
      ) {
        return { allowed: false, code: "PERMISSION_DENIED" };
      }

      const membershipRows = await database
        .select()
        .from(memberships)
        .where(
          and(
            eq(memberships.tenantId, tenant.id),
            eq(memberships.id, request.actor.membershipId),
          ),
        )
        .for("update")
        .limit(1);
      const membership = membershipRows[0];
      if (
        membership === undefined ||
        membership.tenantId !== tenant.id ||
        membership.id !== request.actor.membershipId ||
        membership.identitySubjectId !== request.actor.identitySubjectId ||
        // Keep the current conservative verified-Membership subset narrow;
        // privileged identity and non-student principal semantics remain
        // gated by OD-02/OD-03 and Product §11.3.
        membership.lifecycle !== "verified"
      ) {
        return { allowed: false, code: "PERMISSION_DENIED" };
      }

      const termRows = await database
        .select()
        .from(guildTerms)
        .where(
          and(
            eq(guildTerms.tenantId, tenant.id),
            eq(guildTerms.status, "active"),
            lte(guildTerms.startsAt, initialNow),
            gt(guildTerms.endsAt, initialNow),
          ),
        )
        .orderBy(asc(guildTerms.id))
        .for("update")
        .limit(1);
      const term = termRows[0];
      if (
        term === undefined ||
        term.tenantId !== tenant.id ||
        term.status !== "active" ||
        initialNow < term.startsAt ||
        initialNow >= term.endsAt
      ) {
        return { allowed: false, code: "PERMISSION_DENIED" };
      }

      const grantRows = await database
        .select()
        .from(roleGrants)
        .where(
          and(
            eq(roleGrants.tenantId, tenant.id),
            eq(roleGrants.guildTermId, term.id),
            eq(roleGrants.membershipId, membership.id),
            eq(roleGrants.capability, expectedCapability),
            eq(roleGrants.moduleScope, "publication"),
            isNull(roleGrants.revokedAt),
            gt(roleGrants.expiresAt, initialNow),
            lte(roleGrants.expiresAt, term.endsAt),
          ),
        )
        .orderBy(asc(roleGrants.createdAt), asc(roleGrants.id))
        .for("update");

      const currentGrant = grantRows.find(
        (grant) =>
          grant.tenantId === tenant.id &&
          grant.guildTermId === term.id &&
          grant.membershipId === membership.id &&
          grant.capability === expectedCapability &&
          grant.moduleScope === "publication" &&
          grant.revokedAt === null &&
          grant.expiresAt > initialNow &&
          grant.expiresAt <= term.endsAt,
      );

      if (currentGrant === undefined) {
        return { allowed: false, code: "PERMISSION_DENIED" };
      }

      if (isPublicationTransition) {
        const publicationRows = await database
          .select()
          .from(publications)
          .where(
            and(
              eq(publications.tenantId, request.scope.tenantId),
              eq(publications.id, options.publicationId!),
            ),
          )
          .for("update")
          .limit(1);
        const publication = publicationRows[0];

        if (publication === undefined) {
          return { allowed: false, code: "NOT_FOUND" };
        }
        if (publication.version !== options.expectedVersion) {
          return { allowed: false, code: "VERSION_CONFLICT" };
        }
        if (publication.lifecycle !== "draft") {
          return { allowed: false, code: "INVALID_STATE" };
        }
        if (
          expectedCapability === CAPABILITIES.PUBLICATION_PUBLISH &&
          publication.priority === "priority"
        ) {
          // This manual transition is intentionally standard-only. The
          // separate Priority capability remains a future product path and
          // must not turn this gateway into a Priority publish surface.
          return { allowed: false, code: "PERMISSION_DENIED" };
        }
      }

      // The mutation hook runs after the Publication lock; the fresh
      // authority check is therefore immediately before the guarded write.
      await options.beforeFinalCheck?.();

      const finalNow = this.dependencies.clock?.now() ?? new Date();
      if (!isValidDate(finalNow)) {
        return { allowed: false, code: "PERMISSION_DENIED" };
      }

      const authorityIsCurrent =
        term.status === "active" &&
        finalNow >= term.startsAt &&
        finalNow < term.endsAt &&
        currentGrant.revokedAt === null &&
        currentGrant.expiresAt > finalNow &&
        currentGrant.expiresAt <= term.endsAt;
      if (!authorityIsCurrent) {
        return { allowed: false, code: "PERMISSION_DENIED" };
      }

      options.afterFinalCheck?.(finalNow);
      return { allowed: true };
    } catch {
      return { allowed: false, code: "PERMISSION_DENIED" };
    }
  }

  /**
   * Authoritative commit-time check for ordinary Publication creation. The
   * caller must invoke this with the transaction that will perform the
   * Publication INSERT. The shared PMAFB boundary requires the explicit
   * Publication module row and server-owned exact MFA session reference.
   */
  public async authorizePublicationCreateInTransaction(
    database: CapabilityTransactionDatabase,
    request: CapabilityAuthorizationRequest,
    mfaSessionReference: MfaSessionReference,
    beforeFinalCheck?: () => Promise<void>,
  ): Promise<Readonly<{ allowed: true }> | Readonly<{ allowed: false }>> {
    const outcome = await new PostgresPrivilegedMutationAuthority().run(
      database,
      {
        request,
        capability: CAPABILITIES.PUBLICATION_CREATE,
        moduleScope: "publication",
        resource: "publication",
        mfaSessionReference,
        prepareResource: async () => {
          await beforeFinalCheck?.();
          return true;
        },
        guardedMutation: async () => true,
      },
    );
    return outcome.ok ? { allowed: true } : { allowed: false };
  }

  /**
   * Authoritative commit-time check for an ordinary draft Publication edit.
   * The exact Tenant-bound Publication is locked after the shared authority
   * rows and MFA session, and before the final fresh database-time check.
   */
  public async authorizePublicationEditInTransaction(
    database: CapabilityTransactionDatabase,
    request: CapabilityAuthorizationRequest,
    mfaSessionReference: MfaSessionReference,
    publicationId: string,
    expectedVersion: number,
    beforeFinalCheck?: () => Promise<void>,
  ): Promise<PublicationEditTransactionDecision> {
    if (!isUuid(publicationId) || !isPositiveVersion(expectedVersion)) {
      return { allowed: false, code: "PERMISSION_DENIED" };
    }
    const outcome = await new PostgresPrivilegedMutationAuthority().run(
      database,
      {
        request,
        capability: CAPABILITIES.PUBLICATION_EDIT,
        moduleScope: "publication",
        resource: "publication",
        mfaSessionReference,
        prepareResource: async () => {
          const publicationRows = await database
            .select()
            .from(publications)
            .where(
              and(
                eq(publications.tenantId, request.scope.tenantId),
                eq(publications.id, publicationId),
              ),
            )
            .for("update")
            .limit(1);
          const publication = publicationRows[0];
          if (publication === undefined) {
            return "NOT_FOUND";
          }
          if (publication.version !== expectedVersion) {
            return "VERSION_CONFLICT";
          }
          if (publication.lifecycle !== "draft") {
            return "INVALID_STATE";
          }
          await beforeFinalCheck?.();
          return true;
        },
        guardedMutation: async () => true,
      },
    );
    if (outcome.ok) {
      return { allowed: true };
    }
    switch (outcome.code) {
      case "NOT_FOUND":
      case "VERSION_CONFLICT":
      case "INVALID_STATE":
        return { allowed: false, code: outcome.code };
      default:
        return { allowed: false, code: "PERMISSION_DENIED" };
    }
  }

  /**
   * Authoritative commit-time check for a manual Publication publish. The
   * exact Tenant-bound Publication is locked after the authority rows and
   * before the final fresh time check.
   */
  public async authorizePublicationPublishInTransaction(
    database: CapabilityTransactionDatabase,
    request: CapabilityAuthorizationRequest,
    publicationId: string,
    expectedVersion: number,
    beforeFinalCheck?: () => Promise<void>,
    afterFinalCheck?: (checkedAt: Date) => void,
  ): Promise<PublicationEditTransactionDecision> {
    return this.authorizePublicationMutationInTransaction(
      database,
      request,
      CAPABILITIES.PUBLICATION_PUBLISH,
      {
        publicationId,
        expectedVersion,
        beforeFinalCheck,
        afterFinalCheck,
      },
    );
  }

  /**
   * Authoritative commit-time check for Sports configuration. It deliberately
   * accepts only the single sport.manage capability in the Sports module and
   * reloads the same Tenant, Membership, Guild Term, and RoleGrant facts as
   * the other privileged mutation gateways.
   */
  public async authorizeSportManageInTransaction(
    database: CapabilityTransactionDatabase,
    request: CapabilityAuthorizationRequest,
    beforeFinalCheck?: () => Promise<void>,
    afterFinalCheck?: (checkedAt: Date) => void,
  ): Promise<SportManageTransactionDecision> {
    try {
      if (
        !isAuthorizationRequest(request) ||
        request.capability !== CAPABILITIES.SPORT_MANAGE ||
        request.scope.module !== "sports" ||
        !isSupportedSportsResource(request.scope.resource) ||
        request.actor.tenantId !== request.scope.tenantId ||
        request.actor.membershipId === undefined
      ) {
        return { allowed: false, code: "PERMISSION_DENIED" };
      }

      const initialNow = this.dependencies.clock?.now() ?? new Date();
      if (!isValidDate(initialNow)) {
        return { allowed: false, code: "PERMISSION_DENIED" };
      }

      const tenantRows = await database
        .select()
        .from(tenants)
        .where(eq(tenants.id, request.scope.tenantId))
        .for("update")
        .limit(1);
      const tenant = tenantRows[0];
      if (
        tenant === undefined ||
        tenant.id !== request.scope.tenantId ||
        !tenantHasFullFunctionality(tenant.status)
      ) {
        return { allowed: false, code: "PERMISSION_DENIED" };
      }

      const membershipRows = await database
        .select()
        .from(memberships)
        .where(
          and(
            eq(memberships.tenantId, tenant.id),
            eq(memberships.id, request.actor.membershipId),
          ),
        )
        .for("update")
        .limit(1);
      const membership = membershipRows[0];
      if (
        membership === undefined ||
        membership.tenantId !== tenant.id ||
        membership.id !== request.actor.membershipId ||
        membership.identitySubjectId !== request.actor.identitySubjectId ||
        membership.lifecycle !== "verified"
      ) {
        return { allowed: false, code: "PERMISSION_DENIED" };
      }

      const termRows = await database
        .select()
        .from(guildTerms)
        .where(
          and(
            eq(guildTerms.tenantId, tenant.id),
            eq(guildTerms.status, "active"),
            lte(guildTerms.startsAt, initialNow),
            gt(guildTerms.endsAt, initialNow),
          ),
        )
        .orderBy(asc(guildTerms.id))
        .for("update")
        .limit(1);
      const term = termRows[0];
      if (
        term === undefined ||
        term.tenantId !== tenant.id ||
        term.status !== "active" ||
        initialNow < term.startsAt ||
        initialNow >= term.endsAt
      ) {
        return { allowed: false, code: "PERMISSION_DENIED" };
      }

      const grantRows = await database
        .select()
        .from(roleGrants)
        .where(
          and(
            eq(roleGrants.tenantId, tenant.id),
            eq(roleGrants.guildTermId, term.id),
            eq(roleGrants.membershipId, membership.id),
            eq(roleGrants.capability, CAPABILITIES.SPORT_MANAGE),
            eq(roleGrants.moduleScope, "sports"),
            isNull(roleGrants.revokedAt),
            gt(roleGrants.expiresAt, initialNow),
            lte(roleGrants.expiresAt, term.endsAt),
          ),
        )
        .orderBy(asc(roleGrants.createdAt), asc(roleGrants.id))
        .for("update");
      const currentGrant = grantRows.find(
        (grant) =>
          grant.tenantId === tenant.id &&
          grant.guildTermId === term.id &&
          grant.membershipId === membership.id &&
          grant.capability === CAPABILITIES.SPORT_MANAGE &&
          grant.moduleScope === "sports" &&
          grant.revokedAt === null &&
          grant.expiresAt > initialNow &&
          grant.expiresAt <= term.endsAt,
      );
      if (currentGrant === undefined) {
        return { allowed: false, code: "PERMISSION_DENIED" };
      }

      await beforeFinalCheck?.();

      const finalNow = this.dependencies.clock?.now() ?? new Date();
      if (
        !isValidDate(finalNow) ||
        term.status !== "active" ||
        finalNow < term.startsAt ||
        finalNow >= term.endsAt ||
        currentGrant.revokedAt !== null ||
        currentGrant.expiresAt <= finalNow ||
        currentGrant.expiresAt > term.endsAt
      ) {
        return { allowed: false, code: "PERMISSION_DENIED" };
      }

      afterFinalCheck?.(finalNow);
      return { allowed: true };
    } catch {
      return { allowed: false, code: "PERMISSION_DENIED" };
    }
  }
}
