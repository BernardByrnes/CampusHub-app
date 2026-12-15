import "server-only";

import { and, eq, sql } from "drizzle-orm";

import type {
  AtomicPublicationPublishResult,
  AuthorizedPublicationPublishGateway,
} from "@/application/content/publish-publication";
import type { CapabilityAuthorizationRequest } from "@/domain/authorization/capability-authorization";
import { CAPABILITIES } from "@/domain/authorization/capability";
import { parseMfaSessionReference, type MfaSessionReference } from "@/domain/authorization/mfa-session-reference";
import { publications } from "@/server/db/schema/publication";
import { PostgresPrivilegedMutationAuthority } from "./postgres-privileged-mutation-authority";
import type { PublishPublicationInput } from "@/domain/content/publication-publish";
import { isPublication } from "@/domain/content/publication";
import { isUuid } from "@/domain/identifiers/uuid";
import type { CampusHubDatabase } from "@/server/db/client";
import {
  DrizzlePublicationRepository,
  type PublicationPublishAuditWriter,
  type PublicationPublishPreparation,
} from "@/server/repositories/publication-repository";
import { PostgresCapabilityAuthorizer } from "./postgres-capability-authorizer";

export type PostgresAuthorizedPublicationPublishDependencies = Readonly<{
  database: CampusHubDatabase;
  authorizer: PostgresCapabilityAuthorizer;
  auditEvents: PublicationPublishAuditWriter;
  /** The production default verifies the actual PostgreSQL session principal. */
  runtimeDatabaseAuthorityVerifier?: (
    database: Pick<CampusHubDatabase, "execute">,
  ) => Promise<boolean>;
  /** Test-only gate after the Publication lock and before fresh authority time. */
  beforePublish?: () => Promise<void>;
  /** Test-only failure point after the lifecycle mutation, before commit. */
  afterPublishMutation?: () => Promise<void>;
}>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function verifyAuditRuntimeDatabaseAuthority(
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

/**
 * Commit-time Publication publish gateway. Authority, the exact resource
 * lock, the audience confirmation, and the lifecycle update all use one
 * PostgreSQL transaction.
 */
export class PostgresAuthorizedPublicationPublishExecutor
  implements AuthorizedPublicationPublishGateway
{
  public constructor(
    private readonly dependencies: PostgresAuthorizedPublicationPublishDependencies,
  ) {}

  public async publishAuthorizedPublication(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    publicationId: string,
    input: PublishPublicationInput,
    mfaSessionReference: MfaSessionReference,
  ): Promise<AtomicPublicationPublishResult> {
    try {
      if (
        !isUuid(tenantId) ||
        !isUuid(publicationId) ||
        !isRecord(request) ||
        !isRecord(request.actor) ||
        !isRecord(request.scope) ||
        request.scope.tenantId !== tenantId ||
        !isUuid(request.actor.membershipId)
      ) {
        return { outcome: "DENIED", code: "PERMISSION_DENIED" };
      }

      const reference = parseMfaSessionReference(mfaSessionReference);
      if (!reference || reference.identitySubjectId !== request.actor.identitySubjectId) {
        return { outcome: "DENIED", code: "PERMISSION_DENIED" };
      }
      return await this.dependencies.database.transaction(async (transaction) => {
        const repository = new DrizzlePublicationRepository(this.dependencies.database);
        const preparation: { result?: PublicationPublishPreparation } = {};
        const outcome = await new PostgresPrivilegedMutationAuthority().run(transaction, {
          request,
          capability: CAPABILITIES.PUBLICATION_PUBLISH,
          moduleScope: "publication",
          resource: "publication",
          mfaSessionReference: reference,
          prepareResource: async () => {
            const [publication] = await transaction.select().from(publications)
              .where(and(eq(publications.tenantId, tenantId), eq(publications.id, publicationId)))
              .for("update").limit(1);
            if (!publication) return "NOT_FOUND";
            if (publication.version !== input.expectedVersion) return "VERSION_CONFLICT";
            if (publication.lifecycle !== "draft") return "INVALID_STATE";
            if (publication.priority !== "standard") return "PERMISSION_DENIED";
            const verifier = this.dependencies.runtimeDatabaseAuthorityVerifier ?? verifyAuditRuntimeDatabaseAuthority;
            if (!(await verifier(transaction))) return "PERSISTENCE_FAILED";
            await this.dependencies.beforePublish?.();
            preparation.result = await repository.preparePublicationPublishInTransaction(transaction, tenantId, publicationId, input);
            if (!preparation.result.ok) return preparation.result.error === "RECONFIRM_REQUIRED" ? "NOT_READY" : preparation.result.error;
            return true;
          },
          guardedMutation: ({ databaseTime, actorMembershipId }) => {
            if (!preparation.result?.ok) throw new Error("Missing locked publish preparation.");
            return repository.publishPublicationInTransaction(
              transaction, tenantId, publicationId, input, databaseTime, actorMembershipId, this.dependencies.auditEvents, preparation.result,
            );
          },
        });
        if (!outcome.ok) {
          if (outcome.code === "PERSISTENCE_FAILED") throw new Error("Publication publish failed; rolling back.");
          const code = outcome.code === "NOT_READY" && preparation.result?.ok === false && preparation.result.error === "RECONFIRM_REQUIRED"
            ? "RECONFIRM_REQUIRED" : outcome.code;
          return { outcome: "DENIED", code } as const;
        }
        const mutation = outcome.value;
        if (!mutation.ok) {
          // Persistence failures may be reported after a write.
          if (mutation.error === "PERSISTENCE_FAILED") {
            throw new Error("Publication persistence failed; rolling back.");
          }
          return { outcome: "DENIED", code: mutation.error } as const;
        }
        // Validate the success contract before committing business and audit rows.
        if (!isPublication(mutation.publication) ||
            mutation.publication.tenantId !== tenantId ||
            mutation.publication.id !== publicationId ||
            mutation.publication.version !== input.expectedVersion + 1 ||
            mutation.publication.lifecycle !== "published" ||
            mutation.publication.publishAt === null) {
          throw new Error("Invalid persisted Publication result; rolling back.");
        }
        await this.dependencies.afterPublishMutation?.();
        return { outcome: "PUBLISHED", publication: mutation.publication } as const;
      });
    } catch {
      return { outcome: "DENIED", code: "PERSISTENCE_FAILED" };
    }
  }
}
