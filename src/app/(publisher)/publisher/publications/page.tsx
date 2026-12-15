import type { Metadata } from "next";
import { connection } from "next/server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PublicationDraftForm } from "@/components/publisher/publication-draft-form";
import { PublicationManagementPage, PublicationManagementUnavailable } from "@/components/publisher/publication-management-page";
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
  const { readOrdinaryPublicationDrafts } = await import("@/server/publications/read-ordinary-publication-drafts");
  const result = await readOrdinaryPublicationDrafts(await headers(), selectedTenant, draftId);
  if (result.status === "LIST") return <PublicationManagementPage drafts={result.drafts} hasMore={result.hasMore} />;
  if (result.status !== "FOUND" || draftId === undefined) return <PublicationManagementUnavailable />;
  const publicationId = draftId;
  const tenantSlug = selectedTenant;

  async function save(form: FormData) {
    "use server";
    if (!isIsolatedEngineeringWorkspace() ||
        (await cookies()).get("campushub-selected-tenant")?.value !== tenantSlug) redirect("/publisher/publications");
    const { saveOrdinaryPublicationDraft } = await import("@/server/publications/save-ordinary-publication-draft");
    const outcome = await saveOrdinaryPublicationDraft(await headers(), tenantSlug, { kind: "edit", publicationId }, form);
    if (outcome.outcome === "UPDATED") redirect("/publisher/publications");
    const error = outcome.outcome === "DENIED" && outcome.code === "VERSION_CONFLICT" ? "conflict" : "failed";
    redirect(`/publisher/publications?draft=${encodeURIComponent(publicationId)}&error=${error}`);
  }

  const errorMessage = params?.error === "conflict"
    ? "This draft has changed. Review the current saved version before editing again."
    : params?.error === "failed" ? "Your changes were not saved. Review the draft and try again." : undefined;
  return <main className="mx-auto max-w-4xl px-4 pt-6">
    <Link href="/publisher/publications" className="inline-flex min-h-12 items-center text-sm font-semibold underline">Back to publications</Link>
    <PublicationDraftForm authorOfficeLabel={result.draft.authorOfficeLabel} draft={result.draft} action={save} errorMessage={errorMessage} />
  </main>;
}
