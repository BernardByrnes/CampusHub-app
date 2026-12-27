import Link from "next/link";
import { PublisherListedItems } from "./publisher-listed-items";
import { StudentSessionActions } from "@/components/auth/student-session-actions";
import type { OrdinaryDraftSummary } from "@/server/publications/read-ordinary-publication-drafts";

/** The same signed shared-device escape on authorized Publisher list and editor. */
export function PublicationWorkspaceContext({ tenantDisplayName }: Readonly<{ tenantDisplayName: string }>) {
  return <div role="group" aria-label="Publisher university and session" className="mb-4 flex min-w-0 flex-wrap items-end justify-between gap-3">
    <div className="min-w-0">
      <Link href="/" prefetch={false} className="inline-flex min-h-11 items-center text-sm font-semibold text-slate-700 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2">CampusHub home</Link>
      <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-slate-600">Selected university</p>
      <p className="mt-1 wrap-anywhere text-base font-semibold text-slate-950">{tenantDisplayName}</p>
    </div>
    <StudentSessionActions />
  </div>;
}

export function PublicationManagementPage({ drafts, nextAfterId, isOlderPage, tenantDisplayName, localLifecycle = false, published, retractEnabled = false }: {
  tenantDisplayName: string;
  drafts: OrdinaryDraftSummary[];
  nextAfterId: string | null;
  isOlderPage: boolean;
  localLifecycle?: boolean;
  retractEnabled?: boolean;
  published?: readonly { id:string; title:string; version:number; authorOfficeLabel:string }[];
}) {
  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 text-slate-950 sm:px-8">
      <header className="mb-8 border-b border-slate-200 pb-6">
        <PublicationWorkspaceContext tenantDisplayName={tenantDisplayName} />
        <p className="mt-5 text-xs font-semibold uppercase tracking-widest text-slate-600">Publisher workspace</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight wrap-anywhere sm:text-4xl">Publications</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600">Manage ordinary campus notices and news drafts in one place. Drafts are not visible to students.</p>
        {localLifecycle && <Link href="/publisher/publications?new=1" prefetch={false}
          className="mt-4 inline-flex min-h-12 items-center rounded-xl bg-slate-950 px-4 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950">Create publication</Link>}
      </header>
      <section aria-labelledby="drafts-heading">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 id="drafts-heading" className="text-xl font-semibold">Drafts</h2>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-medium text-slate-700">{drafts.length}{nextAfterId ? "+" : ""} shown</span>
        </div>
        {drafts.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8">
            <h3 className="font-semibold">{isOlderPage ? "No older drafts on this page" : "No ordinary drafts yet"}</h3>
            <p className="mt-2 text-sm text-slate-600">{isOlderPage ? "Drafts may have changed. Return to the latest drafts to continue." : "Notices and news that are ready for this draft editor will appear here."}</p>
          </div>
        ) : (
          <PublisherListedItems label="Find listed drafts" fields="listed title, office or notice/news type" items={drafts.map(draft => ({
              id: draft.id, visibleFields: [draft.title, draft.authorOfficeLabel, draft.type], row: (
              <li key={draft.id} className="flex min-w-0 flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
                <div className="min-w-0 w-full sm:flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1">{draft.type === "notice" ? "Notice" : "News"}</span>
                    <span>Draft · Version {draft.version}</span>
                  </div>
                  <h3 className="mt-2 wrap-anywhere text-lg font-semibold">{draft.title}</h3>
                  <p className="mt-1 wrap-anywhere text-sm text-slate-600">{draft.authorOfficeLabel}</p>
                </div>
                <div className="flex min-w-0 max-w-full flex-wrap gap-2">
                  <Link href={`/publisher/publications?draft=${encodeURIComponent(draft.id)}`} prefetch={false} aria-label={`Edit ${draft.title}`} className="inline-flex min-h-12 max-w-full items-center justify-center rounded-xl border border-slate-300 px-4 text-sm font-semibold wrap-anywhere hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2">Edit draft</Link>
                  {localLifecycle && <Link href={`/publisher/publications?preview=${encodeURIComponent(draft.id)}`} prefetch={false} aria-label={`Preview ${draft.title}`} className="inline-flex min-h-12 max-w-full items-center justify-center rounded-xl border border-slate-300 px-4 text-sm font-semibold wrap-anywhere hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2">Preview to publish</Link>}
                </div>
              </li>
            ) }))} />
        )}
        {(isOlderPage || nextAfterId) && <nav aria-label="Draft pages" className="mt-4 flex flex-wrap gap-3">
          {isOlderPage && <Link href="/publisher/publications" prefetch={false} className="inline-flex min-h-12 items-center rounded-xl border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50 focus-visible:outline-2">Latest drafts</Link>}
          {nextAfterId && <Link href={`/publisher/publications?after=${encodeURIComponent(nextAfterId)}`} prefetch={false} className="inline-flex min-h-12 items-center rounded-xl border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50 focus-visible:outline-2">Older drafts</Link>}
        </nav>}
        <p className="mt-6 rounded-xl border border-slate-200 p-4 text-sm leading-6 text-slate-600">{localLifecycle
          ? "Fictional local publication exercise. Create an ordinary notice or news draft, review its saved version, and publish it only to the isolated university's members."
          : "New draft creation requires approved office attribution. Publishing, scheduling and audience targeting are not available in this engineering view."}</p>
      </section>
      {published !== undefined && <section aria-labelledby="published-heading" className="mt-10">
        <h2 id="published-heading" className="mb-4 text-xl font-semibold">Published notices and news</h2>
        {published.length===0 ? <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600">There are no current ordinary publications from this fictional office.</p> :
        <PublisherListedItems label="Find listed publications" fields="listed title or office" items={published.map(item => ({
             id:item.id, visibleFields:[item.title,item.authorOfficeLabel], row:<li key={item.id} className="flex min-w-0 flex-col items-start justify-between gap-4 p-5 sm:flex-row sm:items-center">
            <div className="min-w-0 w-full sm:flex-1"><p className="text-xs font-semibold text-slate-600">Published · Version {item.version}</p><h3 className="mt-2 wrap-anywhere text-lg font-semibold">{item.title}</h3><p className="mt-1 wrap-anywhere text-sm text-slate-600">{item.authorOfficeLabel}</p></div>
            <div className="flex min-w-0 max-w-full flex-wrap gap-2">
            <Link href={`/publisher/publications?correct=${encodeURIComponent(item.id)}`} prefetch={false} aria-label={`Correct ${item.title}`} className="inline-flex min-h-12 max-w-full items-center justify-center rounded-xl border border-slate-300 px-4 text-sm font-semibold wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2">Correct publication</Link>
              {retractEnabled&&<Link href={`/publisher/publications?retract=${encodeURIComponent(item.id)}`} prefetch={false} aria-label={`Review retraction of ${item.title}`} className="inline-flex min-h-12 max-w-full items-center justify-center rounded-xl border border-red-800 px-4 text-sm font-semibold text-red-800 wrap-anywhere focus-visible:outline-2 focus-visible:outline-offset-2">Review retraction</Link>}
            </div>
          </li>}))} />}
      </section>}
    </main>
  );
}

export function PublicationManagementUnavailable() {
  return <main className="mx-auto max-w-2xl px-4 py-12 text-slate-950">
    <h1 className="text-3xl font-semibold">Publications unavailable</h1>
    <p className="mt-3 text-slate-600">This workspace requires an authorized Publisher session and the selected university.</p>
    <Link href="/sign-in" className="mt-6 inline-flex min-h-12 items-center font-semibold underline">Sign in</Link>
    <Link href="/" className="ml-5 inline-flex min-h-12 items-center font-semibold underline">CampusHub home</Link>
  </main>;
}
