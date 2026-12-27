import type { Metadata } from "next";
import { connection } from "next/server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PublicationDraftForm, type DraftEditorState } from "@/components/publisher/publication-draft-form";
import { PublicationManagementPage, PublicationManagementUnavailable, PublicationWorkspaceContext } from "@/components/publisher/publication-management-page";
import { getServerEnv } from "@/server/config/env";
import { PublicationLocalPreview, type PreviewState } from "@/components/publisher/publication-local-preview";
import { PublicationRetractionForm, type RetractionState } from "@/components/publisher/publication-local-retraction-form";
import { PublicationCorrectionForm, type RevisionState } from "@/components/publisher/publication-local-correction-form";
import { localPublicationFixture } from "@/server/publications/local-publication-fixture";
import { isUuid } from "@/domain/identifiers/uuid";
import { parseReuseDraftVersion } from "@/components/publisher/publication-draft-fields";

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
  const afterId = params?.after;
  const newDraft = params?.new;
  const previewId = params?.preview;
  const reuseId = params?.reuse;
  const reuseVersion = parseReuseDraftVersion(params?.version);
  const correctId = params?.correct;
  const retractId = params?.retract;
  if ([draftId, afterId, newDraft, previewId, correctId, retractId, reuseId].filter(value => value !== undefined).length > 1 ||
      (draftId !== undefined && (typeof draftId !== "string" || !isUuid(draftId))) ||
      (afterId !== undefined && (typeof afterId !== "string" || !isUuid(afterId))) ||
      (previewId !== undefined && (typeof previewId !== "string" || !isUuid(previewId))) ||
      (correctId !== undefined && (typeof correctId !== "string" || !isUuid(correctId))) ||
      (retractId !== undefined && (typeof retractId !== "string" || !isUuid(retractId))) ||
      (reuseId !== undefined && (typeof reuseId !== "string" || !isUuid(reuseId) || reuseVersion === null)) ||
      (reuseId === undefined && params?.version !== undefined) ||
      (newDraft !== undefined && newDraft !== "1")) return <PublicationManagementUnavailable />;

  const { readOrdinaryPublicationDrafts } = await import("@/server/publications/read-ordinary-publication-drafts");
  const fixturePublisher = localPublicationFixture()
    ? await (await import("@/server/publications/local-publication-publishing")).getLocalPublicationPublisher(await headers(), selectedTenant)
    : null;
  if ((newDraft !== undefined || previewId !== undefined || correctId !== undefined || retractId !== undefined || reuseId !== undefined) && !fixturePublisher) return <PublicationManagementUnavailable />;
  const correctionEnabled=!!fixturePublisher&&localPublicationFixture()?.revisionEnabled===true;
  if(correctId!==undefined&&!correctionEnabled)return <PublicationManagementUnavailable />;

  const retractMode=correctionEnabled&&localPublicationFixture()?.retractionEnabled===true;
  if(retractId!==undefined&&!retractMode)return <PublicationManagementUnavailable />;
  if(typeof retractId==="string"&&retractMode){
    const service=await import("@/server/publications/local-publication-retraction");
    const notice=await service.readLocalRetractionPreview(await headers(),selectedTenant,retractId);
    if(!notice)return <PublicationManagementUnavailable />;
    const workspace=await readOrdinaryPublicationDrafts(await headers(),selectedTenant);
    if(workspace.status!=="LIST")return <PublicationManagementUnavailable />;
    const slug=selectedTenant,id=notice.id,version=notice.version;
    async function retract(_previous:RetractionState,form:FormData):Promise<RetractionState>{
      "use server";
      if(!isIsolatedEngineeringWorkspace()||(await cookies()).get("campushub-selected-tenant")?.value!==slug)redirect("/publisher/publications");
      const outcome=await (await import("@/server/publications/local-publication-retraction")).retractLocalPublishedPublication(await headers(),slug,id,version,form);
      if(outcome==="saved")redirect("/publisher/publications");
      return outcome;
    }
    return <main className="mx-auto max-w-4xl px-4 pt-6 pb-10"><PublicationWorkspaceContext tenantDisplayName={workspace.tenantDisplayName}/>
      <Link href="/publisher/publications" prefetch={false} className="inline-flex min-h-12 items-center text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2">Back to publications</Link>
      <PublicationRetractionForm key={id+":"+version} notice={notice} action={retract}/>
    </main>;
  }

  if(typeof correctId==="string"&&correctionEnabled) {
    const {readLocalPublishedPublications}=await import("@/server/publications/local-publication-correction");
    const current=await readLocalPublishedPublications(await headers(),selectedTenant,correctId);
    const notice=current?.items[0];
    if(!notice)return <PublicationManagementUnavailable />;
    const workspace=await readOrdinaryPublicationDrafts(await headers(),selectedTenant);
    if(workspace.status!=="LIST")return <PublicationManagementUnavailable />;
    const slug=selectedTenant,id=correctId,version=notice.version;
    async function correct(_previous:RevisionState,form:FormData):Promise<RevisionState>{
      "use server";
      if(!isIsolatedEngineeringWorkspace()||(await cookies()).get("campushub-selected-tenant")?.value!==slug)redirect("/publisher/publications");
      const {correctLocalPublishedPublication}=await import("@/server/publications/local-publication-correction");
      const outcome=await correctLocalPublishedPublication(await headers(),slug,id,version,form);
      if(outcome==="saved")redirect("/publisher/publications");
      if(outcome==="invalid"||outcome==="stale"||outcome==="unchanged")return outcome;
      return "failed";
    }
    return <main className="mx-auto max-w-4xl px-4 pt-6 pb-10"><PublicationWorkspaceContext tenantDisplayName={workspace.tenantDisplayName}/>
      <Link href="/publisher/publications" prefetch={false} className="inline-flex min-h-12 items-center text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2">Back to publications</Link>
      <PublicationCorrectionForm notice={notice} action={correct}/>
    </main>;
  }

  if ((newDraft === "1" || typeof reuseId === "string") && fixturePublisher) {
    const reuseTarget = typeof reuseId === "string" && reuseVersion !== null ? { id: reuseId, version: reuseVersion } : null;
    const reuse = reuseTarget
      ? await (await import("@/server/publications/local-publication-publishing")).readLocalReusablePublicationDraft(await headers(), selectedTenant, reuseTarget.id, reuseTarget.version)
      : null;
    if (reuseTarget && !reuse) return <PublicationManagementUnavailable />;
    const workspace = reuse ? null : await readOrdinaryPublicationDrafts(await headers(), selectedTenant);
    if (!reuse && workspace?.status !== "LIST") return <PublicationManagementUnavailable />;
    const tenantDisplayName = reuse?.tenantDisplayName ?? (workspace?.status === "LIST" ? workspace.tenantDisplayName : "");
    const slug = selectedTenant;
    async function create(_previous: DraftEditorState, form: FormData): Promise<DraftEditorState> {
      "use server";
      if (!isIsolatedEngineeringWorkspace() ||
          (await cookies()).get("campushub-selected-tenant")?.value !== slug) redirect("/publisher/publications");
      const current = await (await import("@/server/publications/local-publication-publishing")).getLocalPublicationPublisher(await headers(), slug);
      if (!current) redirect("/publisher/publications");
      if (reuseTarget) {
        const currentReuse = await (await import("@/server/publications/local-publication-publishing")).readLocalReusablePublicationDraft(await headers(), slug, reuseTarget.id, reuseTarget.version);
        if (!currentReuse) redirect("/publisher/publications");
      }
      const { saveOrdinaryPublicationDraft } = await import("@/server/publications/save-ordinary-publication-draft");
      const outcome = await saveOrdinaryPublicationDraft(await headers(), slug, { kind: "create", authorOfficeLabel: current.plan.officeLabel }, form);
      if (outcome.outcome === "CREATED") redirect("/publisher/publications");
      if (outcome.outcome === "DENIED" && outcome.code === "INVALID_INPUT") return "invalid";
      return "failed";
    }
    return <main className="mx-auto max-w-4xl px-4 pt-6">
      <PublicationWorkspaceContext tenantDisplayName={tenantDisplayName} />
      <Link href="/publisher/publications" prefetch={false} className="inline-flex min-h-12 items-center text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2">Back to publications</Link>
      <PublicationDraftForm key={reuseTarget ? `reuse:${slug}:${reuseTarget.id}:${reuseTarget.version}` : `new:${slug}`} authorOfficeLabel={fixturePublisher.plan.officeLabel} {...(reuse ? {reusedContent:reuse.content} : {})} action={create} />
    </main>;
  }

  if (typeof previewId === "string" && fixturePublisher) {
    const { readLocalPublicationPreview } = await import("@/server/publications/local-publication-publishing");
    const preview = await readLocalPublicationPreview(await headers(), selectedTenant, previewId);
    if (!preview) return <PublicationManagementUnavailable />;
    const slug = selectedTenant, id = previewId, version = preview.draft.version, count = preview.count;
    async function publish(_previous: PreviewState, form: FormData): Promise<PreviewState> {
      "use server";
      if (!isIsolatedEngineeringWorkspace() ||
          (await cookies()).get("campushub-selected-tenant")?.value !== slug) redirect("/publisher/publications");
      for (const key of form.keys()) if (key !== "confirm" && !key.startsWith("$ACTION_")) return "invalid";
      if (form.getAll("confirm").length !== 1 || form.get("confirm") !== "yes") return "invalid";
      const { publishLocalOrdinaryPublication } = await import("@/server/publications/local-publication-publishing");
      const outcome = await publishLocalOrdinaryPublication(await headers(), slug, id, version, count);
      if (outcome.outcome === "PUBLISHED") redirect("/publications/" + encodeURIComponent(id) + "?tenant=" + encodeURIComponent(slug));
      if (outcome.code === "VERSION_CONFLICT" || outcome.code === "RECONFIRM_REQUIRED") return "conflict";
      return "failed";
    }
    return <main className="mx-auto max-w-4xl px-4 pt-6 pb-10">
      <PublicationWorkspaceContext tenantDisplayName={preview.tenantDisplayName} />
      <Link href="/publisher/publications" prefetch={false} className="inline-flex min-h-12 items-center text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2">Back to publications</Link>
      <PublicationLocalPreview draft={preview.draft} recipientCount={preview.count} action={publish} />
    </main>;
  }

  const result = await readOrdinaryPublicationDrafts(await headers(), selectedTenant, draftId, afterId);
  if (result.status === "LIST") {
    const published=correctionEnabled?await (await import("@/server/publications/local-publication-correction")).readLocalPublishedPublications(await headers(),selectedTenant):null;
    const retractEnabled=!!published&&retractMode&&await (await import("@/server/publications/local-publication-retraction")).canRetractLocalPublications(await headers(),selectedTenant);
    return <PublicationManagementPage retractEnabled={retractEnabled} key={`${selectedTenant}:${afterId ?? "latest"}`} tenantDisplayName={result.tenantDisplayName} drafts={result.drafts} nextAfterId={result.nextAfterId} isOlderPage={afterId !== undefined} {...(fixturePublisher ? { localLifecycle: true } : {})} {...(published?{published:published.items}:{})} />;
  }
  if (result.status !== "FOUND" || draftId === undefined) return <PublicationManagementUnavailable />;
  const publicationId = draftId;
  const tenantSlug = selectedTenant;
  const reusable = fixturePublisher && result.draft.authorOfficeLabel === fixturePublisher.plan.officeLabel
    ? await (await import("@/server/publications/local-publication-publishing")).readLocalReusablePublicationDraft(await headers(), tenantSlug, publicationId, result.draft.version)
    : null;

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
    {reusable && <div className="mb-3 rounded-lg border border-slate-200 bg-white px-3 pb-2">
      <Link href={`/publisher/publications?reuse=${encodeURIComponent(publicationId)}&version=${result.draft.version}`} prefetch={false} className="inline-flex min-h-12 items-center text-sm font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2">Reuse as new draft</Link>
      <p className="text-sm text-slate-600">Uses the last saved version, not unsaved edits.</p>
    </div>}
    <PublicationDraftForm key={`${tenantSlug}:${publicationId}`} authorOfficeLabel={result.draft.authorOfficeLabel} draft={result.draft} action={save} />
  </main>;
}
