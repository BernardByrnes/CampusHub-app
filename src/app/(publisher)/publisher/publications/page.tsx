import type { Metadata } from "next";
import { connection } from "next/server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PublicationDraftForm, type DraftEditorState } from "@/components/publisher/publication-draft-form";
import { PublicationManagementPage, PublicationManagementUnavailable, PublicationWorkspaceContext } from "@/components/publisher/publication-management-page";
import { getServerEnv } from "@/server/config/env";
import { isUuid } from "@/domain/identifiers/uuid";

export const metadata: Metadata = { title: "Publications | CampusHub", robots: { index: false, follow: false } };

function isIsolatedEngineeringWorkspace(): boolean {
  try {
    const env = getServerEnv();
    if (env.NODE_ENV === "production" || !env.CAMPUSHUB_AUTH_ENGINEERING_MODE ||
        process.env.CAMPUSHUB_AUTH_TEST_INTEGRATION !== "1" ||
        env.DATABASE_URL !== process.env.CAMPUSHUB_AUTH_TEST_DATABASE_URL) return false;
    const database = new URL(env.DATABASE_URL);
    const auth = new URL(env.CAMPUSHUB_AUTH_URL ?? "");
    return ["127.0.0.1", "localhost"].includes(database.hostname) &&
      /(?:^|[_-])auth[_-]test$/i.test(database.pathname.slice(1)) &&
      ["127.0.0.1", "localhost"].includes(auth.hostname);
  } catch {
    return false;
  }
}

/** Local engineering candidate only. Both rendering and action independently
 * verify the dedicated test target; this is not production Publisher activation. */
export default async function PublisherPublicationsRoute({ searchParams }: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  if (!isIsolatedEngineeringWorkspace()) return <PublicationManagementUnavailable />;
  const selectedTenant = (await cookies()).get("campushub-selected-tenant")?.value;
  if (!selectedTenant) return <PublicationManagementUnavailable />;
  const params = await searchParams;
  const draftId = params?.draft;
  if (draftId !== undefined && (typeof draftId !== "string" || !isUuid(draftId))) return <PublicationManagementUnavailable />;
  const afterId = params?.after;
  if (afterId !== undefined && (typeof afterId !== "string" || !isUuid(afterId) || draftId !== undefined)) return <PublicationManagementUnavailable />;
  const { readOrdinaryPublicationDrafts } = await import("@/server/publications/read-ordinary-publication-drafts");
  const result = await readOrdinaryPublicationDrafts(await headers(), selectedTenant, draftId, afterId);
  if (result.status === "LIST") return <PublicationManagementPage tenantDisplayName={result.tenantDisplayName} drafts={result.drafts} nextAfterId={result.nextAfterId} isOlderPage={afterId !== undefined} />;
  if (result.status !== "FOUND" || draftId === undefined) return <PublicationManagementUnavailable />;
  const publicationId = draftId;
  const tenantSlug = selectedTenant;

  async function save(_previous: DraftEditorState, form: FormData): Promise<DraftEditorState> {
    "use server";
    if (!isIsolatedEngineeringWorkspace() ||
        (await cookies()).get("campushub-selected-tenant")?.value !== tenantSlug) redirect("/publisher/publications");
    const { saveOrdinaryPublicationDraft } = await import("@/server/publications/save-ordinary-publication-draft");
    const outcome = await saveOrdinaryPublicationDraft(await headers(), tenantSlug, { kind: "edit", publicationId }, form);
    if (outcome.outcome === "UPDATED") redirect("/publisher/publications");
    if (outcome.outcome !== "DENIED") return "failed";
    if (outcome.code === "VERSION_CONFLICT") return "conflict";
    if (outcome.code === "INVALID_INPUT") return "invalid";
    if (outcome.code === "PERSISTENCE_FAILED") return "failed";
    // Lost authority or a non-editable resource: leave the private editor.
    redirect("/publisher/publications");

  }

  return <main className="mx-auto max-w-4xl px-4 pt-6">
    <PublicationWorkspaceContext tenantDisplayName={result.tenantDisplayName} />
    <p className="mb-2 text-sm leading-6 text-slate-600">Save draft changes before switching universities or signing out.</p>
    <Link href="/publisher/publications" prefetch={false} className="inline-flex min-h-12 items-center text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2">Back to publications</Link>
    <PublicationDraftForm key={`${tenantSlug}:${publicationId}`} authorOfficeLabel={result.draft.authorOfficeLabel} draft={result.draft} action={save} />
  </main>;
}
