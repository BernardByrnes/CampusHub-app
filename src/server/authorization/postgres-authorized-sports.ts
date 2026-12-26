import "server-only";

import { sql } from "drizzle-orm";

import type {
  AuthorizedSportsManagementGateway,
} from "@/application/sports/manage-sports";
import { CAPABILITIES } from "@/domain/authorization/capability";
import type { CapabilityAuthorizationRequest } from "@/domain/authorization/capability-authorization";
import { parseResultDraftCommand, type Result } from "@/domain/sports/results";
import { parseLocalResultLifecycleCommand } from "@/domain/sports/local-result-lifecycle";
import { localSportsLifecycleFixture } from "@/server/sports/local-sports-lifecycle-fixture";
import { parseMfaSessionReference } from "@/domain/authorization/mfa-session-reference";
import type {
  DeactivateCompetitionInput,
  DeactivateSportInput,
  DeactivateTeamInput,
} from "@/domain/sports/sports";
import type {
  CreateFixtureInput,
  PostponeFixtureInput,
  TransitionFixtureInput,
  UpdateFixtureInput,
} from "@/domain/sports/fixtures";
import type {
  CorrectResultInput,
  CreateResultInput,
  PublishResultInput,
  UpdateResultDraftInput,
} from "@/domain/sports/results";
import {
  FIXTURE_AUDIT_EVENT_TYPES,
  type FixtureAuditEventFacts,
  type FixtureAuditEventType,
  SPORTS_AUDIT_EVENT_TYPES,
  type SportsAuditEventFacts,
  type SportsAuditEventType,
  RESULT_AUDIT_EVENT_TYPES,
  normalizeResultAuditEventFacts,
  type ResultAuditEventFacts,
  type ResultAuditEventType,
} from "@/domain/audit/audit-event";
import { isUuid } from "@/domain/identifiers/uuid";
import type { CampusHubDatabase } from "@/server/db/client";
import type {
  AuditEventTransactionDatabase,
  DrizzleAuditEventRepository,
} from "@/server/repositories/audit-event-repository";
import {
  DrizzleFixtureRepository,
  type FixtureMutationResult,
  type FixtureRepositoryTransactionDatabase,
} from "@/server/repositories/fixture-repository";
import {
  DrizzleCompetitionRepository,
  type CompetitionRepositoryTransactionDatabase,
  type CompetitionMutationResult,
} from "@/server/repositories/competition-repository";
import {
  DrizzleSportRepository,
  type SportMutationResult,
  type SportRepositoryTransactionDatabase,
} from "@/server/repositories/sport-repository";
import {
  DrizzleTeamRepository,
  type TeamMutationResult,
  type TeamRepositoryTransactionDatabase,
} from "@/server/repositories/team-repository";
import {
  DrizzleResultRepository,
  prepareResultDraftInTransaction,
  prepareLocalResultLifecycleInTransaction,
  type ResultMutationResult,
  type ResultRepositoryTransactionDatabase,
} from "@/server/repositories/result-repository";
import { PostgresCapabilityAuthorizer } from "./postgres-capability-authorizer";
import { PostgresPrivilegedMutationAuthority, type PrivilegedMutationDenied } from "./postgres-privileged-mutation-authority";

type SportsTransactionDatabase =
  & SportRepositoryTransactionDatabase
  & CompetitionRepositoryTransactionDatabase
  & TeamRepositoryTransactionDatabase
  & FixtureRepositoryTransactionDatabase
  & ResultRepositoryTransactionDatabase
  & AuditEventTransactionDatabase;

type SportsGatewayResult =
  | SportMutationResult
  | CompetitionMutationResult
  | TeamMutationResult
  | FixtureMutationResult
  | ResultMutationResult;

export type PostgresAuthorizedSportsManagementDependencies = Readonly<{
  database: CampusHubDatabase;
  authorizer: PostgresCapabilityAuthorizer;
  auditEvents: Pick<
    DrizzleAuditEventRepository,
    "appendSportsMutationInTransaction"
  > &
    Partial<
      Pick<DrizzleAuditEventRepository, "appendFixtureMutationInTransaction">
    > &
    Partial<
      Pick<DrizzleAuditEventRepository, "appendResultMutationInTransaction">
    >;
  /** The production default verifies the actual PostgreSQL session principal. */
  runtimeDatabaseAuthorityVerifier?: (
    database: Pick<CampusHubDatabase, "execute">,
  ) => Promise<boolean>;
  /** Test-only pause after authority locks and before the final fresh check. */
  beforeMutation?: () => Promise<void>;
  /** Test-only failure point after the mutation and audit append, before commit. */
  afterMutation?: () => Promise<void>;
  sportsRepository?: DrizzleSportRepository;
  competitionRepository?: DrizzleCompetitionRepository;
  teamRepository?: DrizzleTeamRepository;
  fixtureRepository?: DrizzleFixtureRepository;
  resultRepository?: DrizzleResultRepository;
}>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function verifySportsAuditRuntimeDatabaseAuthority(
  database: Pick<CampusHubDatabase, "execute">,
): Promise<boolean> {
  try {
    const result = await database.execute(sql`
      with recursive effective_authority_closure(oid) as (
        select role.oid
        from pg_roles as role
        where role.rolname = current_user
           or pg_has_role(session_user::name, role.oid, 'USAGE')
           or pg_has_role(session_user::name, role.oid, 'SET')
        union
        select membership.roleid
        from pg_auth_members as membership
        join effective_authority_closure as controlled
          on controlled.oid = membership.member
        where membership.admin_option
           or membership.set_option
           or membership.inherit_option
      )
      select (
        runtime_role.rolsuper = false
        and runtime_role.rolcreaterole = false
        and current_user = session_user
        and audit_table.relowner <> runtime_role.oid
        and has_table_privilege(current_user, 'public.audit_events', 'SELECT')
        and has_table_privilege(current_user, 'public.audit_events', 'INSERT')
        and not has_table_privilege(current_user, 'public.audit_events', 'UPDATE')
        and not has_any_column_privilege(current_user, 'public.audit_events', 'UPDATE')
        and not has_any_column_privilege(current_user, 'public.audit_events', 'REFERENCES')
        and not has_table_privilege(current_user, 'public.audit_events', 'DELETE')
        and not has_table_privilege(current_user, 'public.audit_events', 'TRUNCATE')
        and not has_table_privilege(current_user, 'public.audit_events', 'REFERENCES')
        and not has_table_privilege(current_user, 'public.audit_events', 'TRIGGER')
        and not exists (
          select 1
          from effective_authority_closure as authority
          join pg_roles as authority_role
            on authority_role.oid = authority.oid
          where authority_role.rolsuper
             or authority_role.rolcreaterole
             or authority_role.rolname = 'campushub_audit_owner'
             or authority_role.oid = audit_table.relowner
             or has_table_privilege(authority_role.rolname, 'public.audit_events', 'UPDATE')
             or has_any_column_privilege(authority_role.rolname, 'public.audit_events', 'UPDATE')
             or has_any_column_privilege(authority_role.rolname, 'public.audit_events', 'REFERENCES')
             or has_table_privilege(authority_role.rolname, 'public.audit_events', 'DELETE')
             or has_table_privilege(authority_role.rolname, 'public.audit_events', 'TRUNCATE')
             or has_table_privilege(authority_role.rolname, 'public.audit_events', 'TRIGGER')
             or has_table_privilege(authority_role.rolname, 'public.audit_events', 'REFERENCES')
             or has_schema_privilege(authority_role.rolname, 'public', 'CREATE')
        )
        and not has_schema_privilege(current_user, 'public', 'CREATE')
      ) as allowed
      from pg_roles as runtime_role
      join pg_namespace as audit_namespace
        on audit_namespace.nspname = 'public'
      join pg_class as audit_table
        on audit_table.relnamespace = audit_namespace.oid
       and audit_table.relname = 'audit_events'
       and audit_table.relkind = 'r'
      where runtime_role.rolname = current_user
    `);
    const row = result.rows[0] as { allowed?: unknown } | undefined;
    return row?.allowed === true;
  } catch {
    return false;
  }
}

function isAuthorizedGatewayRequest(
  request: CapabilityAuthorizationRequest,
  tenantId: string,
  resource: "sport" | "competition" | "team" | "fixture" | "result",
): boolean {
  return (
    isRecord(request) &&
    isRecord(request.actor) &&
    isRecord(request.scope) &&
    request.actor.membershipId !== undefined &&
    isUuid(request.actor.membershipId) &&
    request.actor.tenantId === tenantId &&
    request.scope.tenantId === tenantId &&
    request.capability === CAPABILITIES.SPORT_MANAGE &&
    request.scope.module === "sports" &&
    request.scope.resource === resource
  );
}

function denied(): Readonly<{ ok: false; error: "PERMISSION_DENIED" }> {
  return { ok: false, error: "PERMISSION_DENIED" };
}

function persistenceFailure(): Readonly<{
  ok: false;
  error: "PERSISTENCE_FAILED";
}> {
  return { ok: false, error: "PERSISTENCE_FAILED" };
}

function sportsAuditEventType(
  resource: "sport" | "competition" | "team",
  action: "created" | "changed" | "deactivated",
): SportsAuditEventType {
  const eventType = resource + "." + action;
  return SPORTS_AUDIT_EVENT_TYPES.includes(eventType as SportsAuditEventType)
    ? (eventType as SportsAuditEventType)
    : (() => {
        throw new Error("Unsupported Sports audit event.");
      })();
}

function sportAuditFacts(
  action: "created" | "changed" | "deactivated",
  sport: SportMutationResult & { ok: true },
): SportsAuditEventFacts {
  return {
    action,
    name: sport.sport.name,
    status: sport.sport.status,
    version: sport.sport.version,
    sportId: null,
    campusId: null,
    tableMode: null,
  };
}

function competitionAuditFacts(
  action: "created" | "changed" | "deactivated",
  competition: CompetitionMutationResult & { ok: true },
): SportsAuditEventFacts {
  return {
    action,
    name: competition.competition.name,
    status: competition.competition.status,
    version: competition.competition.version,
    sportId: competition.competition.sportId,
    campusId: competition.competition.campusId,
    tableMode: competition.competition.tableMode,
  };
}

function teamAuditFacts(
  action: "created" | "changed" | "deactivated",
  team: TeamMutationResult & { ok: true },
): SportsAuditEventFacts {
  return {
    action,
    name: team.team.name,
    status: team.team.status,
    version: team.team.version,
    sportId: team.team.sportId,
    campusId: null,
    tableMode: null,
  };
}

function fixtureAuditEventType(
  action: FixtureAuditEventFacts["action"],
): FixtureAuditEventType {
  const eventType = "fixture." + action;
  return FIXTURE_AUDIT_EVENT_TYPES.includes(eventType as FixtureAuditEventType)
    ? (eventType as FixtureAuditEventType)
    : (() => {
        throw new Error("Unsupported Fixture audit event.");
      })();
}

function fixtureAuditFacts(
  result: FixtureMutationResult & { ok: true },
  action: FixtureAuditEventFacts["action"],
): FixtureAuditEventFacts {
  const fixture = result.fixture;
  return {
    action,
    state: fixture.state,
    version: fixture.version,
    competitionId: fixture.competitionId,
    homeTeamId: fixture.homeTeamId,
    awayTeamId: fixture.awayTeamId,
    campusId: fixture.campusId,
    startsAt: fixture.startsAt.toISOString(),
    venue: fixture.venue,
    reason: fixture.reason,
  };
}

function resultAuditEventType(
  action: ResultAuditEventFacts["action"],
): ResultAuditEventType {
  const eventType = "result." + action;
  return RESULT_AUDIT_EVENT_TYPES.includes(eventType as ResultAuditEventType)
    ? (eventType as ResultAuditEventType)
    : (() => {
        throw new Error("Unsupported Result audit event.");
      })();
}

function resultAuditFacts(
  result: ResultMutationResult & { ok: true },
  action: ResultAuditEventFacts["action"],
): ResultAuditEventFacts {
  const aggregate = result.result;
  const revision = result.revision;
  const homeScore = revision?.homeScore ?? aggregate.draftHomeScore;
  const awayScore = revision?.awayScore ?? aggregate.draftAwayScore;
  if (homeScore === null || awayScore === null) {
    throw new Error("Result audit facts require scores.");
  }
  return {
    action,
    lifecycle: aggregate.lifecycle,
    version: aggregate.version,
    fixtureId: aggregate.fixtureId,
    revisionNumber: revision?.revisionNumber ?? null,
    homeScore,
    awayScore,
    correctionReason: revision?.correctionReason ?? null,
  };
}

export class PostgresAuthorizedSportsManagementExecutor
  implements AuthorizedSportsManagementGateway
{
  public constructor(
    private readonly dependencies: PostgresAuthorizedSportsManagementDependencies,
  ) {}

  private async execute<T extends SportsGatewayResult>(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    resource: "sport" | "competition" | "team" | "fixture" | "result",
    mutation: (
      transaction: SportsTransactionDatabase,
      actorMembershipId: string,
      occurredAt: Date,
    ) => Promise<T>,
  ): Promise<T> {
    if (
      !isUuid(tenantId) ||
      !isAuthorizedGatewayRequest(request, tenantId, resource)
    ) {
      return denied() as T;
    }

    try {
      return await this.dependencies.database.transaction(async (transaction) => {
        const authorizationTimestamp: { value?: Date } = {};
        const decision =
          await this.dependencies.authorizer.authorizeSportManageInTransaction(
            transaction,
            request,
            this.dependencies.beforeMutation,
            (checkedAt) => {
              authorizationTimestamp.value = checkedAt;
            },
          );
        if (!decision.allowed) {
          return denied() as T;
        }

        const occurredAt = authorizationTimestamp.value;
        const actorMembershipId = request.actor.membershipId;
        if (
          !isUuid(actorMembershipId) ||
          !(occurredAt instanceof Date) ||
          Number.isNaN(occurredAt.getTime())
        ) {
          return persistenceFailure() as T;
        }

        const runtimeAuthorityIsSafe =
          this.dependencies.runtimeDatabaseAuthorityVerifier !== undefined
            ? await this.dependencies.runtimeDatabaseAuthorityVerifier(transaction)
            : await verifySportsAuditRuntimeDatabaseAuthority(transaction);
        if (!runtimeAuthorityIsSafe) {
          return persistenceFailure() as T;
        }

        const result = await mutation(transaction, actorMembershipId, occurredAt);
        if (result.ok) {
          await this.dependencies.afterMutation?.();
        }
        return result;
      });
    } catch {
      return persistenceFailure() as T;
    }
  }

  private async appendSportAudit(
    transaction: SportsTransactionDatabase,
    actorMembershipId: string,
    occurredAt: Date,
    result: SportMutationResult & { ok: true },
    action: "created" | "changed" | "deactivated",
  ): Promise<void> {
    await this.dependencies.auditEvents.appendSportsMutationInTransaction(
      transaction,
      {
        tenantId: result.sport.tenantId,
        actorMembershipId,
        resourceType: "sport",
        resourceId: result.sport.id,
        resourceVersion: result.sport.version,
        occurredAt,
        eventType: sportsAuditEventType("sport", action),
        eventFacts: sportAuditFacts(action, result),
      },
    );
  }

  private async appendCompetitionAudit(
    transaction: SportsTransactionDatabase,
    actorMembershipId: string,
    occurredAt: Date,
    result: CompetitionMutationResult & { ok: true },
    action: "created" | "changed" | "deactivated",
  ): Promise<void> {
    await this.dependencies.auditEvents.appendSportsMutationInTransaction(
      transaction,
      {
        tenantId: result.competition.tenantId,
        actorMembershipId,
        resourceType: "competition",
        resourceId: result.competition.id,
        resourceVersion: result.competition.version,
        occurredAt,
        eventType: sportsAuditEventType("competition", action),
        eventFacts: competitionAuditFacts(action, result),
      },
    );
  }

  private async appendTeamAudit(
    transaction: SportsTransactionDatabase,
    actorMembershipId: string,
    occurredAt: Date,
    result: TeamMutationResult & { ok: true },
    action: "created" | "changed" | "deactivated",
  ): Promise<void> {
    await this.dependencies.auditEvents.appendSportsMutationInTransaction(
      transaction,
      {
        tenantId: result.team.tenantId,
        actorMembershipId,
        resourceType: "team",
        resourceId: result.team.id,
        resourceVersion: result.team.version,
        occurredAt,
        eventType: sportsAuditEventType("team", action),
        eventFacts: teamAuditFacts(action, result),
      },
    );
  }

  private async appendFixtureAudit(
    transaction: SportsTransactionDatabase,
    actorMembershipId: string,
    occurredAt: Date,
    result: FixtureMutationResult & { ok: true },
    action: FixtureAuditEventFacts["action"],
  ): Promise<void> {
    const auditEvents = this.dependencies.auditEvents;
    const append = auditEvents.appendFixtureMutationInTransaction;
    if (append === undefined) {
      throw new Error("Fixture audit append is not configured.");
    }
    await append.call(auditEvents, transaction, {
      tenantId: result.fixture.tenantId,
      actorMembershipId,
      resourceType: "fixture",
      resourceId: result.fixture.id,
      resourceVersion: result.fixture.version,
      occurredAt,
      eventType: fixtureAuditEventType(action),
      eventFacts: fixtureAuditFacts(result, action),
    });
  }

  private async appendResultAudit(
    transaction: SportsTransactionDatabase,
    actorMembershipId: string,
    occurredAt: Date,
    result: ResultMutationResult & { ok: true },
    action: ResultAuditEventFacts["action"],
  ): Promise<void> {
    const auditEvents = this.dependencies.auditEvents;
    const append = auditEvents.appendResultMutationInTransaction;
    if (append === undefined) {
      throw new Error("Result audit append is not configured.");
    }
    await append.call(auditEvents, transaction, {
      tenantId: result.result.tenantId,
      actorMembershipId,
      resourceId: result.result.id,
      resourceVersion: result.result.version,
      occurredAt,
      eventType: resultAuditEventType(action),
      eventFacts: resultAuditFacts(result, action),
    });
  }

  public async createSport(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    input: Parameters<DrizzleSportRepository["createSportInTransaction"]>[2],
  ): Promise<SportMutationResult> {
    return this.execute(request, tenantId, "sport", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.sportsRepository ?? new DrizzleSportRepository()
      ).createSportInTransaction(transaction, tenantId, input);
      if (result.ok) {
        await this.appendSportAudit(
          transaction,
          actorMembershipId,
          occurredAt,
          result,
          "created",
        );
      }
      return result;
    });
  }

  public async updateSport(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    sportId: string,
    input: Parameters<DrizzleSportRepository["updateSportInTransaction"]>[3],
  ): Promise<SportMutationResult> {
    return this.execute(request, tenantId, "sport", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.sportsRepository ?? new DrizzleSportRepository()
      ).updateSportInTransaction(transaction, tenantId, sportId, input);
      if (result.ok) {
        await this.appendSportAudit(
          transaction,
          actorMembershipId,
          occurredAt,
          result,
          "changed",
        );
      }
      return result;
    });
  }

  public async deactivateSport(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    sportId: string,
    input: DeactivateSportInput,
  ): Promise<SportMutationResult> {
    return this.execute(request, tenantId, "sport", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.sportsRepository ?? new DrizzleSportRepository()
      ).deactivateSportInTransaction(
        transaction,
        tenantId,
        sportId,
        input.expectedVersion,
      );
      if (result.ok) {
        await this.appendSportAudit(
          transaction,
          actorMembershipId,
          occurredAt,
          result,
          "deactivated",
        );
      }
      return result;
    });
  }

  public async createCompetition(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    input: Parameters<
      DrizzleCompetitionRepository["createCompetitionInTransaction"]
    >[2],
  ): Promise<CompetitionMutationResult> {
    return this.execute(request, tenantId, "competition", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.competitionRepository ??
        new DrizzleCompetitionRepository()
      ).createCompetitionInTransaction(transaction, tenantId, input);
      if (result.ok) {
        await this.appendCompetitionAudit(
          transaction,
          actorMembershipId,
          occurredAt,
          result,
          "created",
        );
      }
      return result;
    });
  }

  public async updateCompetition(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    competitionId: string,
    input: Parameters<
      DrizzleCompetitionRepository["updateCompetitionInTransaction"]
    >[3],
  ): Promise<CompetitionMutationResult> {
    return this.execute(request, tenantId, "competition", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.competitionRepository ??
        new DrizzleCompetitionRepository()
      ).updateCompetitionInTransaction(
        transaction,
        tenantId,
        competitionId,
        input,
      );
      if (result.ok) {
        await this.appendCompetitionAudit(
          transaction,
          actorMembershipId,
          occurredAt,
          result,
          "changed",
        );
      }
      return result;
    });
  }

  public async deactivateCompetition(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    competitionId: string,
    input: DeactivateCompetitionInput,
  ): Promise<CompetitionMutationResult> {
    return this.execute(request, tenantId, "competition", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.competitionRepository ??
        new DrizzleCompetitionRepository()
      ).deactivateCompetitionInTransaction(
        transaction,
        tenantId,
        competitionId,
        input.expectedVersion,
      );
      if (result.ok) {
        await this.appendCompetitionAudit(
          transaction,
          actorMembershipId,
          occurredAt,
          result,
          "deactivated",
        );
      }
      return result;
    });
  }

  public async createTeam(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    input: Parameters<DrizzleTeamRepository["createTeamInTransaction"]>[2],
  ): Promise<TeamMutationResult> {
    return this.execute(request, tenantId, "team", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.teamRepository ?? new DrizzleTeamRepository()
      ).createTeamInTransaction(transaction, tenantId, input);
      if (result.ok) {
        await this.appendTeamAudit(
          transaction,
          actorMembershipId,
          occurredAt,
          result,
          "created",
        );
      }
      return result;
    });
  }

  public async updateTeam(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    teamId: string,
    input: Parameters<DrizzleTeamRepository["updateTeamInTransaction"]>[3],
  ): Promise<TeamMutationResult> {
    return this.execute(request, tenantId, "team", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.teamRepository ?? new DrizzleTeamRepository()
      ).updateTeamInTransaction(transaction, tenantId, teamId, input);
      if (result.ok) {
        await this.appendTeamAudit(
          transaction,
          actorMembershipId,
          occurredAt,
          result,
          "changed",
        );
      }
      return result;
    });
  }

  public async deactivateTeam(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    teamId: string,
    input: DeactivateTeamInput,
  ): Promise<TeamMutationResult> {
    return this.execute(request, tenantId, "team", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.teamRepository ?? new DrizzleTeamRepository()
      ).deactivateTeamInTransaction(
        transaction,
        tenantId,
        teamId,
        input.expectedVersion,
      );
      if (result.ok) {
        await this.appendTeamAudit(
          transaction,
          actorMembershipId,
          occurredAt,
          result,
          "deactivated",
        );
      }
      return result;
    });
  }

  public async createFixture(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    input: CreateFixtureInput,
  ): Promise<FixtureMutationResult> {
    return this.execute(request, tenantId, "fixture", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.fixtureRepository ?? new DrizzleFixtureRepository()
      ).createFixtureInTransaction(transaction, tenantId, input);
      if (result.ok) {
        await this.appendFixtureAudit(transaction, actorMembershipId, occurredAt, result, "created");
      }
      return result;
    });
  }

  public async updateFixture(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    fixtureId: string,
    input: UpdateFixtureInput,
  ): Promise<FixtureMutationResult> {
    return this.execute(request, tenantId, "fixture", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.fixtureRepository ?? new DrizzleFixtureRepository()
      ).updateFixtureInTransaction(transaction, tenantId, fixtureId, input);
      if (result.ok) {
        await this.appendFixtureAudit(transaction, actorMembershipId, occurredAt, result, "changed");
      }
      return result;
    });
  }

  public async postponeFixture(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    fixtureId: string,
    input: PostponeFixtureInput,
  ): Promise<FixtureMutationResult> {
    return this.execute(request, tenantId, "fixture", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.fixtureRepository ?? new DrizzleFixtureRepository()
      ).postponeFixtureInTransaction(transaction, tenantId, fixtureId, input);
      if (result.ok) {
        await this.appendFixtureAudit(transaction, actorMembershipId, occurredAt, result, "postponed");
      }
      return result;
    });
  }

  public async cancelFixture(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    fixtureId: string,
    input: TransitionFixtureInput,
  ): Promise<FixtureMutationResult> {
    return this.execute(request, tenantId, "fixture", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.fixtureRepository ?? new DrizzleFixtureRepository()
      ).cancelFixtureInTransaction(transaction, tenantId, fixtureId, input);
      if (result.ok) {
        await this.appendFixtureAudit(transaction, actorMembershipId, occurredAt, result, "cancelled");
      }
      return result;
    });
  }

  public async completeFixture(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    fixtureId: string,
    input: TransitionFixtureInput,
  ): Promise<FixtureMutationResult> {
    return this.execute(request, tenantId, "fixture", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.fixtureRepository ?? new DrizzleFixtureRepository()
      ).completeFixtureInTransaction(transaction, tenantId, fixtureId, input);
      if (result.ok) {
        await this.appendFixtureAudit(transaction, actorMembershipId, occurredAt, result, "completed");
      }
      return result;
    });
  }

  public async abandonFixture(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    fixtureId: string,
    input: TransitionFixtureInput,
  ): Promise<FixtureMutationResult> {
    return this.execute(request, tenantId, "fixture", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.fixtureRepository ?? new DrizzleFixtureRepository()
      ).abandonFixtureInTransaction(transaction, tenantId, fixtureId, input);
      if (result.ok) {
        await this.appendFixtureAudit(transaction, actorMembershipId, occurredAt, result, "abandoned");
      }
      return result;
    });
  }

  public async createResult(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    input: CreateResultInput,
  ): Promise<ResultMutationResult> {
    return this.execute(request, tenantId, "result", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.resultRepository ?? new DrizzleResultRepository()
      ).createResultInTransaction(transaction, tenantId, input);
      if (result.ok) {
        await this.appendResultAudit(
          transaction,
          actorMembershipId,
          occurredAt,
          result,
          "draft_created",
        );
      }
      return result;
    });
  }

  public async updateResultDraft(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    resultId: string,
    input: UpdateResultDraftInput,
  ): Promise<ResultMutationResult> {
    return this.execute(request, tenantId, "result", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.resultRepository ?? new DrizzleResultRepository()
      ).updateDraftResultInTransaction(transaction, tenantId, resultId, input);
      if (result.ok) {
        await this.appendResultAudit(
          transaction,
          actorMembershipId,
          occurredAt,
          result,
          "draft_changed",
        );
      }
      return result;
    });
  }

  public async publishResult(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    resultId: string,
    input: PublishResultInput,
  ): Promise<ResultMutationResult> {
    return this.execute(request, tenantId, "result", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.resultRepository ?? new DrizzleResultRepository()
      ).publishResultInTransaction(
        transaction,
        tenantId,
        resultId,
        input,
        actorMembershipId,
        occurredAt,
      );
      if (result.ok) {
        await this.appendResultAudit(
          transaction,
          actorMembershipId,
          occurredAt,
          result,
          "published",
        );
      }
      return result;
    });
  }

  public async correctResult(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    resultId: string,
    input: CorrectResultInput,
  ): Promise<ResultMutationResult> {
    return this.execute(request, tenantId, "result", async (
      transaction,
      actorMembershipId,
      occurredAt,
    ) => {
      const result = await (
        this.dependencies.resultRepository ?? new DrizzleResultRepository()
      ).correctResultInTransaction(
        transaction,
        tenantId,
        resultId,
        input,
        actorMembershipId,
        occurredAt,
      );
      if (result.ok) {
        await this.appendResultAudit(
          transaction,
          actorMembershipId,
          occurredAt,
          result,
          "corrected",
        );
      }
      return result;
    });
  }
}

/** Unexposed private score-draft candidate. Legacy Sports transport remains
 * disconnected. Only a trusted server-resolved request and exact current MFA
 * reference may enter; the actual A6 restricted database guard is mandatory. */
export class PostgresAuthorizedResultDraftExecutor {
  constructor(
    private readonly database: Pick<CampusHubDatabase, "transaction">,
    private readonly audit: DrizzleAuditEventRepository,
  ) {}

  async saveDraft(
    request: CapabilityAuthorizationRequest, tenantId: string, command: unknown, mfaSessionReference: unknown,
  ): Promise<Readonly<{ outcome: "SAVED"; result: Result }> | Readonly<{ outcome: "DENIED"; code: PrivilegedMutationDenied["code"] }>> {
    let denial: PrivilegedMutationDenied["code"] = "PERSISTENCE_FAILED";
    try {
      const mfa = parseMfaSessionReference(mfaSessionReference);
      if (!isUuid(tenantId) || request?.actor?.tenantId !== tenantId ||
          request?.scope?.tenantId !== tenantId || !isUuid(request.actor.membershipId) ||
          request.capability !== CAPABILITIES.SPORT_MANAGE || request.scope.module !== "sports" ||
          request.scope.resource !== "result" || !mfa || mfa.identitySubjectId !== request.actor.identitySubjectId) {
        return { outcome: "DENIED", code: "PERMISSION_DENIED" };
      }
      const target = parseResultDraftCommand(command);
      if (!target) return { outcome: "DENIED", code: "NOT_READY" };
      const trustedRequest: CapabilityAuthorizationRequest = {
        actor: { ...request.actor }, context: { ...request.context }, capability: CAPABILITIES.SPORT_MANAGE,
        scope: { tenantId, module: "sports", resource: "result" },
      };
      return await this.database.transaction(async tx => {
        let prepared: Awaited<ReturnType<typeof prepareResultDraftInTransaction>> | null = null;
        const outcome = await new PostgresPrivilegedMutationAuthority().run<Result>(tx, {
          request: trustedRequest, capability: CAPABILITIES.SPORT_MANAGE, moduleScope: "sports", resource: "result", mfaSessionReference: mfa,
          prepareResource: async () => {
            // Keep the real existing verifier. No test hook or SET ROLE is
            // accepted. Recheck after resource waits, before PMAFB's final clock.
            if (!(await verifySportsAuditRuntimeDatabaseAuthority(tx))) return "PERSISTENCE_FAILED";
            prepared = await prepareResultDraftInTransaction(tx, tenantId, target);
            if (!prepared.ok) return prepared.code;
            if (!(await verifySportsAuditRuntimeDatabaseAuthority(tx))) return "PERSISTENCE_FAILED";
            return true;
          },
          guardedMutation: async ({ databaseTime, actorMembershipId }) => {
            if (!prepared?.ok || actorMembershipId !== trustedRequest.actor.membershipId) throw new Error("Missing exact draft authority.");
            const result = await prepared.write(tx, databaseTime);
            if (result.draftHomeScore === null || result.draftAwayScore === null) throw new Error("Missing draft scores.");
            const action = target.kind === "create" ? "draft_created" : "draft_changed";
            const eventType = action === "draft_created" ? "result.draft_created" : "result.draft_changed";
            const eventFacts: ResultAuditEventFacts = {
              action, lifecycle: "draft", version: result.version, fixtureId: result.fixtureId,
              revisionNumber: null, homeScore: result.draftHomeScore, awayScore: result.draftAwayScore, correctionReason: null,
            };
            const event = await this.audit.appendResultMutationInTransaction(tx, {
              tenantId, actorMembershipId, resourceId: result.id, resourceVersion: result.version,
              occurredAt: databaseTime, eventType, eventFacts,
            });
            const returnedFacts = normalizeResultAuditEventFacts(event.eventFacts, eventType);
            if (!isUuid(event.id) || event.tenantId !== tenantId || event.actorMembershipId !== actorMembershipId ||
                event.resourceType !== "result" || event.resourceId !== result.id || event.resourceVersion !== result.version ||
                event.eventType !== eventType || !(event.occurredAt instanceof Date) || event.occurredAt.getTime() !== databaseTime.getTime() ||
                !returnedFacts || JSON.stringify(returnedFacts) !== JSON.stringify(eventFacts)) {
              throw new Error("Result draft audit did not return the exact committed facts.");
            }
            return result;
          },
        });
        if (!outcome.ok) {
          denial = outcome.code;
          throw new Error("Result draft denied; roll back any partial operation.");
        }
        return { outcome: "SAVED", result: outcome.value } as const;
      });
    } catch {
      return { outcome: "DENIED", code: denial };
    }
  }
}


/** Narrow fictional ordinary final-score lifecycle. The disconnected legacy
 * transport is not used. Exact fixture boundary complements actual existing
 * SPORT_MANAGE authority; repository and A6 write within that one transaction. */
export class PostgresAuthorizedLocalResultLifecycleExecutor {
  constructor(
    private readonly database:Pick<CampusHubDatabase,"transaction">,
    private readonly audit:DrizzleAuditEventRepository,
  ){}
  async apply(request:CapabilityAuthorizationRequest,tenantId:string,fixtureId:string,command:unknown,mfaSessionReference:unknown):
    Promise<Readonly<{outcome:"SAVED";result:Result}>|Readonly<{outcome:"UNCHANGED"}>|Readonly<{outcome:"DENIED";code:PrivilegedMutationDenied["code"]}>>{
    let denial:PrivilegedMutationDenied["code"]="PERSISTENCE_FAILED",unchanged=false;
    try{
      const fixture=localSportsLifecycleFixture(),plan=fixture?.plans.find(p=>p.tenantId===tenantId&&p.fixtureId===fixtureId&&
        p.publisherId===request?.actor?.identitySubjectId&&p.publisherMembershipId===request?.actor?.membershipId);
      const mfa=parseMfaSessionReference(mfaSessionReference),target=parseLocalResultLifecycleCommand(command);
      if(!plan||!mfa||!target||request.actor.tenantId!==tenantId||request.scope.tenantId!==tenantId||
        request.capability!==CAPABILITIES.SPORT_MANAGE||request.scope.module!=="sports"||request.scope.resource!=="result"||
        mfa.identitySubjectId!==request.actor.identitySubjectId)return {outcome:"DENIED",code:"PERMISSION_DENIED"};
      return await this.database.transaction(async tx=>{
        let prepared:Awaited<ReturnType<typeof prepareLocalResultLifecycleInTransaction>>|null=null;
        const outcome=await new PostgresPrivilegedMutationAuthority().run<Result>(tx,{
          request,capability:CAPABILITIES.SPORT_MANAGE,moduleScope:"sports",resource:"result",mfaSessionReference:mfa,
          prepareResource:async()=>{
            if(!(await verifySportsAuditRuntimeDatabaseAuthority(tx)))return "PERSISTENCE_FAILED";
            prepared=await prepareLocalResultLifecycleInTransaction(tx,tenantId,fixtureId,target);
            if(!prepared.ok){unchanged=prepared.unchanged===true;return prepared.code}
            if(!(await verifySportsAuditRuntimeDatabaseAuthority(tx)))return "PERSISTENCE_FAILED";
            return true;
          },
          guardedMutation:async({databaseTime,actorMembershipId})=>{
            if(!prepared?.ok||actorMembershipId!==plan.publisherMembershipId)throw Error("Missing exact prepared result.");
            const repo=new DrizzleResultRepository(),previous=prepared.result;
            const result=target.kind==="publish"?
              await repo.publishResultInTransaction(tx,tenantId,target.resultId,{expectedVersion:target.expectedVersion},actorMembershipId,databaseTime):
              await repo.correctResultInTransaction(tx,tenantId,target.resultId,{expectedVersion:target.expectedVersion,homeScore:target.homeScore,awayScore:target.awayScore,reason:target.reason},actorMembershipId,databaseTime);
            if(!result.ok||!result.revision)throw Error("Result lifecycle did not persist.");
            const current=result.result,revision=result.revision,revisionNumber=target.kind==="publish"?1:(prepared.previousRevision?.revisionNumber??0)+1;
            const home=target.kind==="publish"?previous.draftHomeScore:target.homeScore,away=target.kind==="publish"?previous.draftAwayScore:target.awayScore;
            if(current.id!==target.resultId||current.tenantId!==tenantId||current.fixtureId!==fixtureId||
              current.lifecycle!=="published"||current.version!==target.expectedVersion+1||current.currentRevisionNumber!==revisionNumber||
              current.draftHomeScore!==null||current.draftAwayScore!==null||revision.tenantId!==tenantId||revision.resultId!==current.id||
              revision.revisionNumber!==revisionNumber||revision.homeScore!==home||revision.awayScore!==away||
              revision.actorMembershipId!==actorMembershipId||revision.correctionReason!==(target.kind==="publish"?null:target.reason)||
              revision.createdAt.getTime()!==databaseTime.getTime())throw Error("Result revision did not persist exactly.");
            const action=target.kind==="publish"?"published":"corrected";
            const eventType=resultAuditEventType(action),eventFacts=resultAuditFacts(result,action);
            const event=await this.audit.appendResultMutationInTransaction(tx,{tenantId,actorMembershipId,resourceId:current.id,
              resourceVersion:current.version,occurredAt:databaseTime,eventType,eventFacts});
            const returned=normalizeResultAuditEventFacts(event.eventFacts,eventType);
            if(!isUuid(event.id)||event.tenantId!==tenantId||event.actorMembershipId!==actorMembershipId||
               event.resourceType!=="result"||event.resourceId!==current.id||event.resourceVersion!==current.version||
               event.eventType!==eventType||event.occurredAt.getTime()!==databaseTime.getTime()||
               !returned||JSON.stringify(returned)!==JSON.stringify(eventFacts))throw Error("Result lifecycle audit did not persist exactly.");
            return current;
          },
        });
        if(!outcome.ok){denial=outcome.code;throw Error("Result lifecycle denied; roll back all partial operations.")}
        return {outcome:"SAVED",result:outcome.value} as const;
      });
    }catch{return unchanged?{outcome:"UNCHANGED"}:{outcome:"DENIED",code:denial}}
  }
}
