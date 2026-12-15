import "server-only";

import type {
  AtomicPublicationCreateResult,
  AuthorizedPublicationCreateGateway,
} from "@/application/content/create-publication";
import { CAPABILITIES } from "@/domain/authorization/capability";
import type { CapabilityAuthorizationRequest } from "@/domain/authorization/capability-authorization";
import {
  parseMfaSessionReference,
  type MfaSessionReference,
} from "@/domain/authorization/mfa-session-reference";
import type { CanonicalPublicationDraftInput } from "@/domain/content/publication-draft";
import { isUuid } from "@/domain/identifiers/uuid";
import { DrizzlePublicationRepository } from "@/server/repositories/publication-repository";
import type { CampusHubDatabase } from "@/server/db/client";
import { PostgresCapabilityAuthorizer } from "./postgres-capability-authorizer";
import { PostgresPrivilegedMutationAuthority } from "./postgres-privileged-mutation-authority";

export type PostgresAuthorizedPublicationCreateDependencies = Readonly<{
  database: CampusHubDatabase;
  authorizer: PostgresCapabilityAuthorizer;
  authority?: PostgresPrivilegedMutationAuthority;
  /** Test-only gate used after locking and before the final freshness check. */
  beforeInsert?: () => Promise<void>;
}>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * Commit-time ordinary Publication draft-create gateway. The shared PMAFB
 * boundary locks Tenant, the explicit Publication module state, Membership,
 * Guild Term, applicable grants, and the exact MFA session before the
 * database-clock finalization and same-transaction Publication INSERT.
 */
export class PostgresAuthorizedPublicationCreateExecutor
  implements AuthorizedPublicationCreateGateway
{
  public constructor(
    private readonly dependencies: PostgresAuthorizedPublicationCreateDependencies,
  ) {}

  public async createAuthorizedPublication(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    input: CanonicalPublicationDraftInput,
    mfaSessionReference: MfaSessionReference,
  ): Promise<AtomicPublicationCreateResult> {
    try {
      if (
        !isUuid(tenantId) ||
        !isRecord(request) ||
        !isRecord(request.actor) ||
        !isRecord(request.scope) ||
        request.scope.tenantId !== tenantId ||
        request.actor.tenantId !== tenantId
      ) {
        return { outcome: "DENIED", code: "PERMISSION_DENIED" };
      }
      const parsedMfaReference = parseMfaSessionReference(mfaSessionReference);
      if (
        parsedMfaReference === null ||
        typeof request.actor.identitySubjectId !== "string" ||
        parsedMfaReference.identitySubjectId !== request.actor.identitySubjectId
      ) {
        return { outcome: "DENIED", code: "PERMISSION_DENIED" };
      }

      const authority =
        this.dependencies.authority ?? new PostgresPrivilegedMutationAuthority();
      return await this.dependencies.database.transaction(async (transaction) => {
        const outcome = await authority.run(transaction, {
          request,
          capability: CAPABILITIES.PUBLICATION_CREATE,
          moduleScope: "publication",
          resource: "publication",
          mfaSessionReference: parsedMfaReference,
          prepareResource: async () => {
            await this.dependencies.beforeInsert?.();
            return true;
          },
          guardedMutation: () =>
            new DrizzlePublicationRepository().createPublicationDraftInTransaction(
              transaction,
              tenantId,
              input,
            ),
        });
        if (!outcome.ok) {
          if (outcome.code === "PERMISSION_DENIED") {
            return { outcome: "DENIED", code: "PERMISSION_DENIED" } as const;
          }
          throw new Error("Publication create failed; rolling back transaction.");
        }
        // A result-mapping failure can occur after a successful INSERT.
        // Returning a denial here would incorrectly commit the write.
        if (outcome.value === null) {
          throw new Error("Publication create returned no valid row; rolling back transaction.");
        }
        return { outcome: "CREATED", publication: outcome.value } as const;
      });
    } catch {
      return { outcome: "DENIED", code: "PERSISTENCE_FAILED" };
    }
  }
}
