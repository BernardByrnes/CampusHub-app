import "server-only";

import { and, eq } from "drizzle-orm";

import type {
  AtomicPublicationDraftEditResult,
  AuthorizedPublicationDraftEditGateway,
} from "@/application/content/edit-publication-draft";
import { CAPABILITIES } from "@/domain/authorization/capability";
import type { CapabilityAuthorizationRequest } from "@/domain/authorization/capability-authorization";
import {
  parseMfaSessionReference,
  type MfaSessionReference,
} from "@/domain/authorization/mfa-session-reference";
import type { UpdatePublicationDraftInput } from "@/domain/content/publication-draft-edit";
import { isUuid } from "@/domain/identifiers/uuid";
import { publications } from "@/server/db/schema/publication";
import { DrizzlePublicationRepository } from "@/server/repositories/publication-repository";
import type { CampusHubDatabase } from "@/server/db/client";
import { PostgresCapabilityAuthorizer } from "./postgres-capability-authorizer";
import {
  PostgresPrivilegedMutationAuthority,
  type PrivilegedMutationDenied,
} from "./postgres-privileged-mutation-authority";

export type PostgresAuthorizedPublicationDraftEditDependencies = Readonly<{
  database: CampusHubDatabase;
  authorizer: PostgresCapabilityAuthorizer;
  authority?: PostgresPrivilegedMutationAuthority;
  /** Test-only gate after the Publication lock and before fresh authority time. */
  beforeUpdate?: () => Promise<void>;
}>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function mapDeniedCode(
  code: PrivilegedMutationDenied["code"],
): Extract<AtomicPublicationDraftEditResult, { outcome: "DENIED" }>["code"] {
  switch (code) {
    case "PERMISSION_DENIED":
    case "NOT_FOUND":
    case "VERSION_CONFLICT":
    case "INVALID_STATE":
      return code;
    default:
      return "PERSISTENCE_FAILED";
  }
}

/**
 * Commit-time ordinary Publication draft-edit gateway. Authority rows, the
 * explicit Publication module state, exact MFA session, and the exact
 * Tenant-bound Publication row are locked in canonical order in one
 * transaction before the database-clock finalization and version-guarded
 * update.
 */
export class PostgresAuthorizedPublicationDraftEditExecutor
  implements AuthorizedPublicationDraftEditGateway
{
  public constructor(
    private readonly dependencies: PostgresAuthorizedPublicationDraftEditDependencies,
  ) {}

  public async editAuthorizedPublication(
    request: CapabilityAuthorizationRequest,
    tenantId: string,
    publicationId: string,
    input: UpdatePublicationDraftInput,
    mfaSessionReference: MfaSessionReference,
  ): Promise<AtomicPublicationDraftEditResult> {
    try {
      if (
        !isUuid(tenantId) ||
        !isUuid(publicationId) ||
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
          capability: CAPABILITIES.PUBLICATION_EDIT,
          moduleScope: "publication",
          resource: "publication",
          mfaSessionReference: parsedMfaReference,
          prepareResource: async () => {
            const rows = await transaction
              .select()
              .from(publications)
              .where(
                and(
                  eq(publications.tenantId, tenantId),
                  eq(publications.id, publicationId),
                ),
              )
              .for("update")
              .limit(1);
            const publication = rows[0];
            if (publication === undefined) {
              return "NOT_FOUND";
            }
            if (publication.version !== input.expectedVersion) {
              return "VERSION_CONFLICT";
            }
            if (publication.lifecycle !== "draft") {
              return "INVALID_STATE";
            }
            await this.dependencies.beforeUpdate?.();
            return true;
          },
          guardedMutation: () =>
            new DrizzlePublicationRepository().updatePublicationDraftInTransaction(
              transaction,
              tenantId,
              publicationId,
              input,
            ),
        });
        if (!outcome.ok) {
          const code = mapDeniedCode(outcome.code);
          if (code === "PERSISTENCE_FAILED") {
            throw new Error("Publication edit failed; rolling back transaction.");
          }
          return { outcome: "DENIED", code } as const;
        }
        const mutation = outcome.value;
        // The repository may report a mapping failure after the UPDATE.
        // Always roll back when its persistence result is unsuccessful.
        if (!mutation.ok) {
          throw new Error("Publication edit returned no valid row; rolling back transaction.");
        }
        return { outcome: "UPDATED", publication: mutation.publication } as const;
      });
    } catch {
      return { outcome: "DENIED", code: "PERSISTENCE_FAILED" };
    }
  }
}
