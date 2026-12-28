import Link from "next/link";

import { authContent } from "./auth-content";

/** Explicit navigation only. The existing server action alone can select a Tenant. */
export function StudentUniversitySwitchLink() {
  return (
    <Link
      href="/select-university"
      title={authContent.switchUniversityLabel}
      prefetch={false}
      className="inline-flex min-h-11 min-w-11 w-fit items-center rounded-sm text-sm font-semibold text-slate-950 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950"
    >
      {authContent.switchUniversityLabel}
    </Link>
  );
}
