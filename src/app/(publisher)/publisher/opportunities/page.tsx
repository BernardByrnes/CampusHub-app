import type { Metadata } from "next";
import { connection } from "next/server";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getServerEnv } from "@/server/config/env";
import { isUuid } from "@/domain/identifiers/uuid";
import { isValidTenantSlug } from "@/domain/tenancy/tenant";
import { OpportunityDraftForm, type OpportunityEditorState } from "@/components/publisher/opportunity-draft-form";
import { parseOpportunityDraftForm } from "@/components/publisher/opportunity-draft-fields";
import {localOpportunityConfigured,localOpportunityFixture} from "@/server/opportunities/local-opportunity-fixture";

export const metadata: Metadata = { title: "Manage opportunities | CampusHub", robots: { index: false, follow: false } };
const route = "/publisher/opportunities";
const linkClass = "inline-flex min-h-12 items-center rounded-xl border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2";

function isIsolatedEngineeringWorkspace() {
  if(localOpportunityConfigured())return localOpportunityFixture()!==null;
  try {
    const env = getServerEnv();
    if (env.NODE_ENV === "production" || !env.CAMPUSHUB_AUTH_ENGINEERING_MODE ||
        process.env.CAMPUSHUB_AUTH_TEST_INTEGRATION !== "1" ||
        env.DATABASE_URL !== process.env.CAMPUSHUB_AUTH_TEST_DATABASE_URL ||
        (env.DATABASE_MIGRATION_URL !== undefined && env.DATABASE_MIGRATION_URL !== env.DATABASE_URL)) return false;
    const database = new URL(env.DATABASE_URL);
    const auth = new URL(env.CAMPUSHUB_AUTH_URL ?? "");
    return database.hostname === "127.0.0.1" && database.port === "55435" &&
      database.pathname === "/campushub_auth_test" && ["127.0.0.1", "localhost"].includes(auth.hostname);
  } catch { return false; }
}

function Unavailable() {
  return <main className="mx-auto max-w-2xl px-4 py-12 text-slate-950">
    <h1 className="text-3xl font-semibold">Opportunity management unavailable</h1>
    <p className="mt-3 text-slate-600">This workspace requires an authorized Publisher session and the selected university.</p>
    <div className="mt-6 flex flex-wrap gap-3"><Link className={linkClass} href="/sign-in">Sign in</Link><Link className={linkClass} href="/">CampusHub home</Link></div>
  </main>;
}

export default async function PublisherOpportunitiesRoute({ searchParams }: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  if (!isIsolatedEngineeringWorkspace()) return <Unavailable />;
  const tenantSlug = (await cookies()).get("campushub-selected-tenant")?.value;
  if (!tenantSlug || !isValidTenantSlug(tenantSlug)) return <Unavailable />;
  const params = await searchParams;
  const draftId = params?.draft;
  const afterId = params?.after;
  const create = params?.create;
    if(localOpportunityFixture()&&create!==undefined)return <Unavailable />;
  if ((draftId !== undefined && (typeof draftId !== "string" || !isUuid(draftId))) ||
      (afterId !== undefined && (typeof afterId !== "string" || !isUuid(afterId))) ||
      (create !== undefined && create !== "1") ||
      [draftId, afterId, create].filter(value => value !== undefined).length > 1) return <Unavailable />;
  const { readPublisherOpportunityDrafts } = await import("@/server/opportunities/publisher-opportunity-drafts");
  const result = await readPublisherOpportunityDrafts(await headers(), tenantSlug, draftId, afterId);
  if (result.status === "LIST" && create === undefined && draftId === undefined) {
    return <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 text-slate-950 sm:px-8">
      <Link href="/" className="inline-flex min-h-12 items-center text-sm font-semibold underline">CampusHub home</Link>
      <header className="mb-6 mt-4 flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Manage opportunities</h1><p className="mt-2 text-sm text-slate-600">{localOpportunityFixture()?"Edit the exact prepared fictional drafts. Changes require current checks again.":"Create and edit drafts for your university."}</p></div>
        {localOpportunityFixture()?<Link href={"/publisher/opportunity-review?tenant="+encodeURIComponent(tenantSlug)} className={linkClass}>Opportunity review</Link>:<Link href={route + "?create=1"} className="inline-flex min-h-12 items-center rounded-xl bg-slate-950 px-5 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2">New opportunity</Link>}
      </header>
      <h2 className="mb-4 text-xl font-semibold">Drafts</h2>
      {result.drafts.length === 0 ? <p className="rounded-xl border border-slate-200 bg-white p-5 text-slate-600">{afterId ? "No older drafts on this page." : "No ordinary opportunity drafts yet."}</p> :
        <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
          {result.drafts.map(draft => <li key={draft.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="min-w-0 flex-1"><p className="text-sm capitalize text-slate-600">{draft.type.replaceAll("_", " ")} · Version {draft.version}</p>
              <h3 className="mt-1 text-lg font-semibold wrap-anywhere">{draft.title}</h3>
            </div>
            <Link className={linkClass} href={route + "?draft=" + encodeURIComponent(draft.id)} aria-label={"Edit " + draft.title}>Edit draft</Link>
          </li>)}
        </ul>}
      {(afterId || result.nextAfterId) && <nav aria-label="Draft pages" className="mt-4 flex flex-wrap gap-3">
        {afterId && <Link href={route} className={linkClass}>Latest drafts</Link>}
        {result.nextAfterId && <Link href={route + "?after=" + encodeURIComponent(result.nextAfterId)} className={linkClass}>Older drafts</Link>}
      </nav>}
    </main>;
  }
  if (!(create === "1" && result.status === "LIST") && !(draftId && result.status === "FOUND" && result.id === draftId)) return <Unavailable />;
  const editId = result.status === "FOUND" ? result.id : undefined;
  const version = result.status === "FOUND" ? result.version : undefined;
  async function save(_previous: OpportunityEditorState, form: FormData): Promise<OpportunityEditorState> {
    "use server";
    if (!isIsolatedEngineeringWorkspace() || (await cookies()).get("campushub-selected-tenant")?.value !== tenantSlug || !tenantSlug) redirect(route);
    const parsed = parseOpportunityDraftForm(form, editId !== undefined);
    if (!parsed) return "invalid";
    if (editId !== undefined && (parsed.expectedVersion !== version || version === undefined)) return "conflict";
    const { savePublisherOpportunityDraft } = await import("@/server/opportunities/publisher-opportunity-drafts");
    const outcome = await savePublisherOpportunityDraft(await headers(), tenantSlug,
      editId === undefined ? { kind: "create" } : { kind: "edit", opportunityId: editId, expectedVersion: version! }, parsed.input);
    if (outcome.outcome === "SAVED") redirect(route);
    if (outcome.code === "PERMISSION_DENIED") redirect(route);
    if (outcome.code === "NOT_READY") return editId ? "conflict" : "invalid";
    return "failed";
  }
  return <main className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
    <Link href={route} className="inline-flex min-h-12 items-center text-sm font-semibold underline">Back to opportunities</Link>
    <OpportunityDraftForm key={tenantSlug + ":" + (editId ?? "new")} draft={result.status === "FOUND" ? result.draft : undefined} version={version} action={save} />
  </main>;
}
