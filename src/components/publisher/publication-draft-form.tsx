import type { Publication } from "@/domain/content/publication";
import { isOrdinaryEditableDraft } from "./publication-draft-fields";

type PublicationDraftFormProps = Readonly<{
  /** Supplied by an authorized server parent; never accepted as a form field. */
  authorOfficeLabel: string;
  draft?: Publication;
  action: (form: FormData) => void | Promise<void>;
  errorMessage?: string;
}>;

const fieldClass = "w-full rounded-xl border border-slate-300 bg-white px-3 py-3 text-base text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950";

/** Presentation only. The calling server action must authorize every mutation. */
export function PublicationDraftForm({ authorOfficeLabel, draft, action, errorMessage }: PublicationDraftFormProps) {
  if (draft && !isOrdinaryEditableDraft(draft)) {
    return <p role="status" className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
      This publication is not available in the ordinary draft editor.
    </p>;
  }

  return (
    <section aria-labelledby="publication-draft-heading" className="mx-auto w-full max-w-4xl px-4 py-8 text-slate-950 sm:px-6">
      <header className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-slate-600">CampusHub · Publisher</p>
        <h1 id="publication-draft-heading" className="mt-2 text-3xl font-semibold tracking-tight">
          {draft ? "Edit publication" : "New publication"}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
          Write a campus notice or news story. Saving a draft does not publish it to students.
        </p>
      </header>
      <form action={action} aria-describedby={errorMessage ? "publication-draft-error" : undefined}
        className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="grid gap-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7">
          {draft && <input type="hidden" name="expectedVersion" value={draft.version} />}
          <label className="grid gap-2 text-sm font-semibold">
            Publication type
            <select name="type" defaultValue={draft?.type ?? "notice"} required className={fieldClass}>
              <option value="notice">Notice</option>
              <option value="news">News</option>
            </select>
          </label>
          <label className="grid gap-2 text-sm font-semibold">
            Title
            <input name="title" defaultValue={draft?.title ?? ""} required className={fieldClass} />
          </label>
          <label className="grid gap-2 text-sm font-semibold">
            Body
            <textarea name="body" rows={10} defaultValue={draft?.body ?? ""} required
              className={fieldClass + " min-h-48 resize-y leading-7"} />
          </label>
          {errorMessage && <p id="publication-draft-error" role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{errorMessage}</p>}
          <div className="flex justify-end border-t border-slate-200 pt-4">
            <button type="submit" className="min-h-12 w-full rounded-xl bg-slate-950 px-5 py-3 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950 sm:w-auto">
              Save draft
            </button>
          </div>
        </div>
        <aside aria-label="Draft settings" className="h-fit rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold">Draft settings</h2>
          <dl className="mt-4 grid gap-4 text-sm">
            <div><dt className="text-slate-600">Status</dt><dd className="mt-1 font-medium">Draft</dd></div>
            <div><dt className="text-slate-600">Author office</dt><dd className="mt-1 break-words font-medium">{draft?.authorOfficeLabel ?? authorOfficeLabel}</dd></div>
            <div><dt className="text-slate-600">Visibility</dt><dd className="mt-1 font-medium">Members</dd></div>
            <div><dt className="text-slate-600">Audience</dt><dd className="mt-1 font-medium">Entire university</dd></div>
            <div><dt className="text-slate-600">Priority</dt><dd className="mt-1 font-medium">Standard</dd></div>
            {draft && <div><dt className="text-slate-600">Version</dt><dd className="mt-1 font-medium">{draft.version}</dd></div>}
          </dl>
          <p className="mt-5 border-t border-slate-200 pt-4 text-xs leading-5 text-slate-600">
            Audience targeting and publishing are separate from this draft step.
          </p>
        </aside>
      </form>
    </section>
  );
}
