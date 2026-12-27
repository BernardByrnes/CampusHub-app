import "server-only";
import { isLocalPublicationRetractionActor } from "@/server/publications/local-publication-fixture";
import {localGovernanceConfigured,localGovernanceFixture} from "@/server/governance/local-governance-fixture";
import {localOpportunityConfigured,localOpportunityFixture} from "@/server/opportunities/local-opportunity-fixture";

import { and, asc, eq } from "drizzle-orm";
import { sql } from "drizzle-orm";

import { CAPABILITIES, type Capability, type CapabilityModuleScope } from "@/domain/authorization/capability";
import { isSponsorshipCapability } from "@/domain/authorization/capability-vocabulary";
import type { CapabilityAuthorizationRequest } from "@/domain/authorization/capability-authorization";
import {
  parseMfaSessionReference,
  type MfaSessionReference,
} from "@/domain/authorization/mfa-session-reference";
import { isUuid } from "@/domain/identifiers/uuid";
import { tenantHasFullFunctionality } from "@/domain/tenancy/tenant";
import type { CampusHubDatabase } from "@/server/db/client";
import { memberships } from "@/server/db/schema/membership";
import { guildTerms, roleGrants } from "@/server/db/schema/governance";
import { tenants, tenantModuleStates } from "@/server/db/schema/tenant";

export type PrivilegedMutationTransactionDatabase = Pick<
  CampusHubDatabase,
  "select" | "execute"
>;

export type PrivilegedMutationDenied = Readonly<{
  ok: false;
  code:
    | "PERMISSION_DENIED"
    | "NOT_FOUND"
    | "VERSION_CONFLICT"
    | "INVALID_STATE"
    | "NOT_READY"
    | "PERSISTENCE_FAILED";
}>;

export type PrivilegedMutationAllowed<T> = Readonly<{
  ok: true;
  value: T;
  actorMembershipId: string;
  databaseTime: Date;
}>;

export type PrivilegedMutationResult<T> =
  | PrivilegedMutationDenied
  | PrivilegedMutationAllowed<T>;

export type PrivilegedMutationAuthorityOptions<T> = Readonly<{
  request: CapabilityAuthorizationRequest;
  capability: Capability;
  moduleScope: CapabilityModuleScope;
  resource: string;
  /**
   * Mandatory for Publication create/edit/publish and admitted local retract, Opportunity manage/publish,
   * exact unexposed Sports result drafts, and Event management. When
   * supplied, it must match the actor and pass the transaction-local MFA
   * proof. Existing Organiser callers retain their previous contract.
   */
  mfaSessionReference?: MfaSessionReference;
  prepareResource: () => Promise<true | PrivilegedMutationDenied["code"]>;
  beforeFinalClockCheck?: () => Promise<void>;
  guardedMutation: (input: Readonly<{ databaseTime: Date; actorMembershipId: string }>) => Promise<T>;
}>;

type AuthorityFacts = Readonly<{
  actorMembershipId: string;
  grantExpiresAt: Date;
  termEndsAt: Date;
}>;

function isValidDate(value: unknown): value is Date {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

async function lockMfaSession(
  database: PrivilegedMutationTransactionDatabase,
  reference: MfaSessionReference,
): Promise<boolean> {
  try {
    const { lockCurrentMfaSessionInTransaction } = await import(
      "@/server/auth/auth"
    );
    return await lockCurrentMfaSessionInTransaction(database, reference);
  } catch {
    return false;
  }
}

async function databaseClock(
  database: Pick<CampusHubDatabase, "execute">,
): Promise<Date | null> {
  try {
    const result = await database.execute(
      sql`select clock_timestamp() as database_time`,
    );
    const value = (result.rows[0] as { database_time?: unknown } | undefined)
      ?.database_time;
    if (value instanceof Date) {
      return isValidDate(value) ? value : null;
    }
    if (typeof value === "string" || typeof value === "number") {
      const parsed = new Date(value);
      return isValidDate(parsed) ? parsed : null;
    }
    return null;
  } catch {
    return null;
  }
}

function validRequest(
  request: CapabilityAuthorizationRequest,
  capability: Capability,
  moduleScope: CapabilityModuleScope,
  resource: string,
): boolean {
  return (
    request.capability === capability &&
    request.scope.module === moduleScope &&
    request.scope.resource === resource &&
    resource.trim().length > 0 &&
    request.actor.tenantId === request.scope.tenantId &&
    isUuid(request.actor.tenantId) &&
    isUuid(request.actor.membershipId) &&
    typeof request.actor.identitySubjectId === "string" &&
    request.actor.identitySubjectId.trim().length > 0
  );
}

/**
 * Commit-time Privileged Mutation Authority Freshness Boundary (PMAFB).
 *
 * The API deliberately does not return a reusable permit. It locks the
 * authority rows, lets the caller lock and validate its resource, re-reads
 * those authority rows and PostgreSQL clock_timestamp(), then compares the
 * fresh clock with the earliest grant/term expiry before invoking the guarded
 * mutation while every lock remains held by the caller's transaction.
 */
export class PostgresPrivilegedMutationAuthority {
  public constructor() {}

  public async run<T>(
    database: PrivilegedMutationTransactionDatabase,
    options: PrivilegedMutationAuthorityOptions<T>,
  ): Promise<PrivilegedMutationResult<T>> {
    try {
      // Dormant Sponsor capability labels must never fall into the generic
      // PMAFB path before the separately reviewed real authority implementation.
      if (isSponsorshipCapability(options.capability)) {
        return { ok: false, code: "PERMISSION_DENIED" };
      }
      if (
        !validRequest(
          options.request,
          options.capability,
          options.moduleScope,
          options.resource,
        )
      ) {
        return { ok: false, code: "PERMISSION_DENIED" };
      }

      const retractionMutation = options.capability === CAPABILITIES.PUBLICATION_RETRACT;
      // Dormant vocabulary has no generic path. Only the exact admitted
      // fictional actor can enter the mandatory canonical publication branch.
      if (retractionMutation && !isLocalPublicationRetractionActor(options.request.actor)) {
        return { ok: false, code: "PERMISSION_DENIED" };
      }
      const publicationMutation =
        retractionMutation || options.capability === CAPABILITIES.PUBLICATION_CREATE ||
        options.capability === CAPABILITIES.PUBLICATION_EDIT ||
          options.capability === CAPABILITIES.PUBLICATION_PUBLISH;
      if(publicationMutation&&localGovernanceConfigured()){
          const actor=options.request.actor;
          if(retractionMutation||!localGovernanceFixture()?.plans.some(p=>p.tenantId===actor.tenantId&&p.delegateSubjectId===actor.identitySubjectId&&p.delegateMembershipId===actor.membershipId))return {ok:false,code:"PERMISSION_DENIED"};
        }
        const opportunityMutation =
        options.capability === CAPABILITIES.OPPORTUNITY_MANAGE ||
        options.capability === CAPABILITIES.OPPORTUNITY_PUBLISH;
      if(opportunityMutation&&localOpportunityConfigured()){
          const a=options.request.actor,p=localOpportunityFixture()?.plans.find(p=>p.tenantId===a.tenantId);
          const issuer=!!p&&p.publisherSubjectId===a.identitySubjectId&&p.publisherMembershipId===a.membershipId;
          const admin=!!p&&p.adminSubjectId===a.identitySubjectId&&p.adminMembershipId===a.membershipId;
          if(!p||(!issuer&&!admin)||options.capability===CAPABILITIES.OPPORTUNITY_MANAGE&&!issuer)return {ok:false,code:"PERMISSION_DENIED"};
        }
        const sportsResultMutation = options.capability === CAPABILITIES.SPORT_MANAGE;
      const eventMutation = options.capability === CAPABILITIES.EVENT_MANAGE;
      if (eventMutation &&
          (options.moduleScope !== "event" || options.resource !== "event")) {
        return { ok: false, code: "PERMISSION_DENIED" };
      }
      if (sportsResultMutation &&
          (options.moduleScope !== "sports" || options.resource !== "result")) {
        return { ok: false, code: "PERMISSION_DENIED" };
      }
      if (opportunityMutation &&
          (options.moduleScope !== "opportunity" || options.resource !== "opportunity")) {
        return { ok: false, code: "PERMISSION_DENIED" };
      }
      // Draft callers cannot weaken this authority by omitting a security flag
      // or supplying a different module/resource.
      if (publicationMutation &&
          (options.moduleScope !== "publication" || options.resource !== "publication")) {
        return { ok: false, code: "PERMISSION_DENIED" };
      }
      const parsedMfaReference =
        options.mfaSessionReference === undefined
          ? null
          : parseMfaSessionReference(options.mfaSessionReference);
      if (
        ((publicationMutation || opportunityMutation || sportsResultMutation || eventMutation) && parsedMfaReference === null) ||
        (options.mfaSessionReference !== undefined &&
          (parsedMfaReference === null ||
            parsedMfaReference.identitySubjectId !==
              options.request.actor.identitySubjectId))
      ) {
        return { ok: false, code: "PERMISSION_DENIED" };
      }
      const mfaReference = parsedMfaReference;
      // Privileged Event, Opportunity and Sports result mutations use the same explicit-state gate.
      // This does not introduce optional-module configuration or change student reads.
      const requireEnabledModuleState = publicationMutation || opportunityMutation || sportsResultMutation || eventMutation;

      const initialAuthority = await this.lockAndReadAuthority(
        database,
        options.request,
        options.capability,
        options.moduleScope,
        requireEnabledModuleState,
        mfaReference,
      );
      if (initialAuthority === null) {
        return { ok: false, code: "PERMISSION_DENIED" };
      }

      const prepared = await options.prepareResource();
      if (prepared !== true) {
        return { ok: false, code: prepared };
      }

      const finalAuthority = await this.lockAndReadAuthority(
        database,
        options.request,
        options.capability,
        options.moduleScope,
        requireEnabledModuleState,
        mfaReference,
      );
      if (
        finalAuthority === null ||
        finalAuthority.actorMembershipId !== initialAuthority.actorMembershipId
      ) {
        return { ok: false, code: "PERMISSION_DENIED" };
      }

      await options.beforeFinalClockCheck?.();
      let finalTime = await databaseClock(database);
      if (finalTime === null) {
        return { ok: false, code: "PERMISSION_DENIED" };
      }
      const earliestApplicableExpiry = Math.min(
        finalAuthority.grantExpiresAt.getTime(),
        finalAuthority.termEndsAt.getTime(),
      );
      if (finalTime.getTime() >= earliestApplicableExpiry) {
        return { ok: false, code: "PERMISSION_DENIED" };
      }
      if (mfaReference !== null) {
        // Repeat the exact-session MFA proof after the finalization hook and
        // then re-read the database clock so both the session and grant/term
        // expiries are current immediately before the guarded mutation.
        if (!(await lockMfaSession(database, mfaReference))) {
          return { ok: false, code: "PERMISSION_DENIED" };
        }
        const postMfaTime = await databaseClock(database);
        if (postMfaTime === null) {
          return { ok: false, code: "PERMISSION_DENIED" };
        }
        if (postMfaTime.getTime() >= earliestApplicableExpiry) {
          return { ok: false, code: "PERMISSION_DENIED" };
        }
        finalTime = postMfaTime;
      }

      let value: T;
      try {
        value = await options.guardedMutation({
          databaseTime: finalTime,
          actorMembershipId: finalAuthority.actorMembershipId,
        });
      } catch {
        return { ok: false, code: "PERSISTENCE_FAILED" };
      }
      return {
        ok: true,
        value,
        actorMembershipId: finalAuthority.actorMembershipId,
        databaseTime: finalTime,
      };
    } catch {
      return { ok: false, code: "PERMISSION_DENIED" };
    }
  }

  private async lockAndReadAuthority(
    database: PrivilegedMutationTransactionDatabase,
    request: CapabilityAuthorizationRequest,
    capability: Capability,
    moduleScope: CapabilityModuleScope,
    requireEnabledModuleState: boolean,
    mfaReference: MfaSessionReference | null,
  ): Promise<AuthorityFacts | null> {
    if (request.actor.membershipId === undefined) {
      return null;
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
      return null;
    }

    // Canonical authority order after Tenant: module state, Membership,
    // Guild Term, applicable grants, then assurance/MFA rows.
    if (requireEnabledModuleState) {
      const moduleStateRows = await database
        .select()
        .from(tenantModuleStates)
        .where(
          and(
            eq(tenantModuleStates.tenantId, tenant.id),
            eq(tenantModuleStates.module, moduleScope),
          ),
        )
        .for("share")
        .limit(1);
      const moduleState = moduleStateRows[0];
      if (
        moduleState === undefined ||
        moduleState.tenantId !== tenant.id ||
        moduleState.module !== moduleScope ||
        moduleState.enabled !== true ||
        moduleState.version < 1
      ) {
        return null;
      }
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
      membership.identitySubjectId !== request.actor.identitySubjectId ||
      membership.lifecycle !== "verified"
    ) {
      return null;
    }

    // Fresh database clock after Tenant/module/Membership lock waits.
    const databaseTime = await databaseClock(database);
    if (databaseTime === null) {
      return null;
    }

    const termRows = await database
      .select()
      .from(guildTerms)
      .where(
        and(
          eq(guildTerms.tenantId, tenant.id),
          eq(guildTerms.status, "active"),
        ),
      )
      .orderBy(asc(guildTerms.tenantId), asc(guildTerms.id))
      .for("update");
    const activeTerms = termRows.filter(
      (term) =>
        term.startsAt <= databaseTime &&
        databaseTime < term.endsAt &&
        term.status === "active",
    );
    if (activeTerms.length !== 1) {
      return null;
    }
    const term = activeTerms[0];

    const grantRows = await database
      .select()
      .from(roleGrants)
      .where(
        and(
          eq(roleGrants.tenantId, tenant.id),
          eq(roleGrants.guildTermId, term.id),
          eq(roleGrants.membershipId, membership.id),
          eq(roleGrants.capability, capability),
          eq(roleGrants.moduleScope, moduleScope),
        ),
      )
      .orderBy(asc(roleGrants.tenantId), asc(roleGrants.id))
      .for("update");
    const localOpportunityRole=localOpportunityConfigured()&&(capability===CAPABILITIES.OPPORTUNITY_MANAGE||capability===CAPABILITIES.OPPORTUNITY_PUBLISH)
      ?(localOpportunityFixture()?.plans.some(p=>p.tenantId===tenant.id&&p.adminSubjectId===membership.identitySubjectId&&p.adminMembershipId===membership.id)?"guild_administrator":"publisher"):null;
    const validGrants = grantRows.filter(
      (grant) =>
        grant.revokedAt === null &&
        grant.expiresAt > databaseTime &&
        grant.expiresAt <= term.endsAt,
    );
    if (validGrants.length !== 1 || (localOpportunityRole!==null&&validGrants[0]?.role!==localOpportunityRole) ||
        ((capability === CAPABILITIES.PUBLICATION_RETRACT || (localGovernanceConfigured() && (capability===CAPABILITIES.PUBLICATION_CREATE||capability===CAPABILITIES.PUBLICATION_EDIT||capability===CAPABILITIES.PUBLICATION_PUBLISH))) && validGrants[0]?.role !== "publisher")) {
      return null;
    }

    if (
      mfaReference !== null &&
      !(await lockMfaSession(database, mfaReference))
    ) {
      return null;
    }

    return {
      actorMembershipId: membership.id,
      grantExpiresAt: validGrants[0]!.expiresAt,
      termEndsAt: term.endsAt,
    };
  }
}
