import Link from "next/link";
import { Notice } from "@/components/ui/campus-print-v2/static";
import { StudentSessionActions } from "@/components/auth/student-session-actions";
import { Brand } from "@/components/ui/brand";
import { CampusCard, CampusPager, CampusStatus } from "@/components/ui/campus-controls";
import type { HostedFictionalInbox } from "@/server/notifications/hosted-fictional-inbox";
import {
  notificationCentreHref,
  notificationEventHref,
  notificationListEmptyMessage,
  type NotificationListView,
} from "./notification-list-filter";

export function HostedFictionalInboxView({ centre, slug, view, continuation }: {
  centre: HostedFictionalInbox; slug: string; view: NotificationListView; continuation: boolean;
}) {
  const dateFormat = new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium", timeStyle: "short", timeZone: centre.tenantTimezone,
  });
  const link = "inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4";
  const tabs = (choice: NotificationListView) => link + (view === choice
    ? " bg-slate-200 text-slate-950 decoration-2" : " text-slate-700 hover:bg-slate-100");
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10">
      <div className="mx-auto w-full max-w-3xl">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div className="min-w-0"><p className="brand-line"><Brand /></p>
            <p className="mt-2 text-sm text-slate-600 wrap-anywhere">{centre.tenantDisplayName}</p></div>
          <StudentSessionActions />
        </header>
        <Link prefetch={false} href={"/?tenant=" + encodeURIComponent(slug)} className={link}>← Campus Home</Link>
        <h1 className="cp-h1 mt-4 text-4xl font-semibold tracking-tight wrap-anywhere">Notifications</h1>
        <p className="mt-3 text-slate-700">Updates for your membership at this university.</p>
        <Notice tone="warning" note className="stage-mode-note"><p className="cp-caption">
          Test inbox. These are fictional updates. Sending and marking as read aren’t active.
        </p></Notice>
        <section aria-labelledby="notification-updates-heading" className="mt-7">
          <h2 id="notification-updates-heading" className="cp-h2 text-xl font-semibold">Updates</h2>
          <CampusStatus>{centre.unread} unread</CampusStatus>
          <nav aria-label="Notification filters" className="mt-4 flex flex-wrap gap-2">
            <Link prefetch={false} href={notificationCentreHref(slug)} aria-current={view === "all" ? "page" : undefined}
              className={tabs("all")}>All updates</Link>
            <Link prefetch={false} href={notificationCentreHref(slug, "unread")} aria-current={view === "unread" ? "page" : undefined}
              className={tabs("unread")}>Unread</Link>
          </nav>
          {centre.items.length === 0
            ? <p className="mt-4 rounded-xl border border-slate-200 bg-white p-5 text-slate-700">
                {notificationListEmptyMessage(centre.total, continuation)}
              </p>
            : <ul className="mt-4 space-y-3">{centre.items.map((item) => (
                <CampusCard as="li" variant="receipt" key={item.id} className={item.read ? "border-slate-200" : "border-sky-500"}>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold text-slate-700">{item.kind === "event_cancelled" ? "Event cancelled" : "Event changed"}</span>
                    {!item.read && <CampusStatus as="span" variant="unread">Unread</CampusStatus>}
                  </div>
                  <p className="mt-2 text-lg font-semibold wrap-anywhere">{item.source?.title ?? "Event no longer available"}</p>
                  <p className="mt-1 text-sm text-slate-600">
                    <time dateTime={item.createdAt.toISOString()}>{dateFormat.format(item.createdAt)}</time>
                  </p>
                  {item.source && <Link prefetch={false} className={link + " mt-2"} aria-label={"Open " + item.source.title}
                    href={notificationEventHref(slug, item.source.id, view)}>Open event</Link>}
                </CampusCard>
              ))}</ul>}
          {(continuation || centre.nextAfterId) && <CampusPager aria-label="Notification pages" variant="inbox">
            {continuation && <Link prefetch={false} href={notificationCentreHref(slug, view)} className={link}>Latest updates</Link>}
            {centre.nextAfterId && <Link prefetch={false}
              href={notificationCentreHref(slug, view, undefined, centre.nextAfterId)} className={link}>Older updates</Link>}
          </CampusPager>}
        </section>
      </div>
    </main>
  );
}
