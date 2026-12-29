import Link from "next/link";
import { Brand } from "@/components/ui/brand";
import { NavigationPendingHint } from "@/components/ui/navigation-pending-hint";

/**
 * Generic chrome during suspense: remains outside the route boundary.
 * No previous university, user, permissions, account controls or data appear.
 * These links request the current server-validated context, not a saved tenant.
 */
export function StudentPendingChrome() {
  return <div className="student-pending-chrome bg-slate-50 text-slate-950" data-campus-pending-chrome="true">
    <header className="hub-head mx-auto flex w-full max-w-3xl flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
      <div className="min-w-0">
        <p className="brand-line"><Brand /></p>
        <p className="mt-2 text-sm text-slate-600">Opening your campus page…</p>
      </div>
    </header>
    <nav aria-label="Campus navigation while loading" className="hub-nav mx-auto flex w-full max-w-3xl flex-wrap gap-2 text-sm font-semibold">
      <div className="nav-primary">
        <Link data-page="home" href="/" prefetch={false}
          className="inline-flex min-h-11 min-w-11 items-center rounded-md px-2 focus-visible:outline-2 focus-visible:outline-offset-4">Campus Home<NavigationPendingHint /></Link>
        <Link data-page="events" href="/events" prefetch={false}
          className="inline-flex min-h-11 min-w-11 items-center rounded-md px-2 focus-visible:outline-2 focus-visible:outline-offset-4">Events<NavigationPendingHint /></Link>
      </div>
    </nav>
  </div>;
}
