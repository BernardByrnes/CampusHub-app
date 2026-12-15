import Link from "next/link";
import type { OrdinaryDraftSummary } from "@/server/publications/read-ordinary-publication-drafts";

export function PublicationManagementPage({ drafts, nextAfterId, isOlderPage }: {
  drafts: OrdinaryDraftSummary[];
  nextAfterId: string | null;
  isOlderPage: boolean;
}) {
  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 py-8 text-slate-950 sm:px-8">
      <header className="mb-8 border-b border-slate-200 pb-6">
        <Link href="/" className="inline-flex min-h-11 items-center text-sm font-semibold text-slate-600 underline-offset-4 hover:underline">CampusHub home</Link>
        <p className="mt-5 text-xs font-semibold uppercase tracking-widest text-slate-600">Publisher workspace</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Publications</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-slate-600">Manage ordinary campus notices and news drafts in one place. Drafts are not visible to students.</p>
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
          <ul className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white">
            {drafts.map(draft => (
              <li key={draft.id} className="flex flex-wrap items-center justify-between gap-4 p-5 sm:flex-nowrap">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1">{draft.type === "notice" ? "Notice" : "News"}</span>
                    <span>Draft · Version {draft.version}</span>
                  </div>
                  <h3 className="mt-2 wrap-anywhere text-lg font-semibold">{draft.title}</h3>
                  <p className="mt-1 wrap-anywhere text-sm text-slate-600">{draft.authorOfficeLabel}</p>
                </div>
                <Link href={`/publisher/publications?draft=${encodeURIComponent(draft.id)}`} aria-label={`Edit ${draft.title}`} className="inline-flex min-h-12 items-center justify-center rounded-xl border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2">Edit draft</Link>
              </li>
            ))}
          </ul>
        )}
        {(isOlderPage || nextAfterId) && <nav aria-label="Draft pages" className="mt-4 flex flex-wrap gap-3">
          {isOlderPage && <Link href="/publisher/publications" className="inline-flex min-h-12 items-center rounded-xl border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50 focus-visible:outline-2">Latest drafts</Link>}
          {nextAfterId && <Link href={`/publisher/publications?after=${encodeURIComponent(nextAfterId)}`} className="inline-flex min-h-12 items-center rounded-xl border border-slate-300 px-4 text-sm font-semibold hover:bg-slate-50 focus-visible:outline-2">Older drafts</Link>}
        </nav>}
        <p className="mt-6 rounded-xl border border-slate-200 p-4 text-sm leading-6 text-slate-600">New draft creation requires approved office attribution. Publishing, scheduling and audience targeting are not available in this engineering view.</p>
      </section>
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
