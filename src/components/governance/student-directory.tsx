"use client";

import { useActionState, useEffect, useRef } from "react";
import { CampusButton, CampusCard, CampusInput, CampusLabel, CampusPager, CampusSelect, CampusStatus } from "@/components/ui/campus-controls";
import {
  STUDENT_DIRECTORY_SEARCH_MAX,
  type DirectoryFilters,
  type DirectoryPage,
} from "@/domain/governance/student-directory";

type Props = Readonly<{
  initial: DirectoryPage;
  campuses: readonly Readonly<{ id: string; label: string }>[];
  action: (previous: DirectoryPage | null, form: FormData) => Promise<DirectoryPage | null>;
}>;


function FilterFields({ filters }: { filters: DirectoryFilters }) {
  return <><input type="hidden" name="name" value={filters.name} />
    <input type="hidden" name="campus" value={filters.campus} />
    <input type="hidden" name="status" value={filters.status} /></>;
}

export function StudentDirectory({ initial, campuses, action }: Props) {
  const [page, dispatch, pending] = useActionState(action, initial);
  const results = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (page !== initial) results.current?.focus(); }, [initial, page]);

  if (!page) return <p role="status" className="mt-4 rounded-xl bg-white p-4">This list is not available. Return to university admin.</p>;
  const filters = page.filters;
  const filtered = Boolean(filters.name || filters.campus || filters.status);

  return <CampusCard className="desk-directory" aria-label="Find student memberships" aria-busy={pending}>
    <form key={JSON.stringify(filters)} action={dispatch} className="grid min-w-0 gap-3">
      <fieldset disabled={pending} className="grid min-w-0 gap-3 sm:grid-cols-2">
        <div className="grid min-w-0 gap-1 text-sm font-semibold sm:col-span-2">
          <CampusLabel htmlFor="directory-name">Search by account name</CampusLabel>
          <CampusInput id="directory-name" type="search" name="name" defaultValue={filters.name}
            maxLength={STUDENT_DIRECTORY_SEARCH_MAX} autoComplete="off" aria-describedby="directory-name-hint" />
          <span id="directory-name-hint" className="text-sm font-normal text-slate-700">Enter the first part of the student’s account name.</span>
        </div>
        <div className="grid min-w-0 gap-1 text-sm font-semibold">
          <CampusLabel htmlFor="directory-campus">Campus</CampusLabel>
          <CampusSelect id="directory-campus" name="campus" defaultValue={filters.campus}>
            <option value="">All campuses</option>
            {campuses.map(campus => <option key={campus.id} value={campus.id}>{campus.label}</option>)}
          </CampusSelect>
        </div>
        <div className="grid min-w-0 gap-1 text-sm font-semibold">
          <CampusLabel htmlFor="directory-status">Membership status</CampusLabel>
          <CampusSelect id="directory-status" name="status" defaultValue={filters.status}>
            <option value="">All listed statuses</option><option value="verified">Verified</option>
            <option value="pending_review">Pending review</option>
          </CampusSelect>
        </div>
      </fieldset>
      <div><CampusButton variant="primary" disabled={pending} type="submit">Search</CampusButton></div>
    </form>
    {filtered && <form action={dispatch} className="mt-2">
      <FilterFields filters={{ name: "", campus: "", status: "" }} />
      <CampusButton variant="outline" disabled={pending} type="submit">Clear search and filters</CampusButton>
    </form>}
    <h2 ref={results} tabIndex={-1} className="mt-5 text-lg font-semibold">Student results</h2>
    <CampusStatus role="status">
      {pending ? "Searching…" : page.message === "invalid" ? "Check your search and filters, then try again."
        : page.message === "page_changed" ? "This page changed. Search again to start from the first page."
        : page.rows.length ? `Showing ${page.rows.length} ${page.rows.length === 1 ? "membership" : "memberships"} on this page.`
        : "No matching student memberships."}
    </CampusStatus>
    {page.rows.length > 0 && <ul aria-label="Student membership results" className="desk-records">
      {page.rows.map((row, index) => <li key={index} className="min-w-0 py-3">
        <p className="font-semibold wrap-anywhere">{row.name}</p>
        <dl className="mt-1 grid min-w-0 gap-1 text-sm text-slate-700 sm:grid-cols-3">
          <div className="min-w-0"><dt className="font-semibold">Campus</dt><dd className="wrap-anywhere">{row.campus ?? "Not listed"}</dd></div>
          <div className="min-w-0"><dt className="font-semibold">Programme</dt><dd className="wrap-anywhere">{row.programme ?? "Not listed"}</dd></div>
          <div className="min-w-0"><dt className="font-semibold">Status</dt><dd><span className="desk-state" data-verified={row.status === "verified"}>{row.status === "verified" ? "Verified" : "Pending review"}</span></dd></div>
        </dl>
      </li>)}
    </ul>}
    {(page.previous || page.next) && <CampusPager aria-label="Student result pages">
      {([["previous", page.previous, "Previous page"], ["next", page.next, "Next page"]] as const).map(([direction, anchor, label]) =>
        anchor && <form action={dispatch} key={direction}>
          <FilterFields filters={filters} />
          <input type="hidden" name="direction" value={direction} /><input type="hidden" name="anchor" value={anchor} />
          <CampusButton variant="outline" disabled={pending} type="submit">{label}</CampusButton>
        </form>)}
    </CampusPager>}
  </CampusCard>;
}
