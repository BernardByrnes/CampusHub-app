import { Brand } from "@/components/ui/brand";
import Link from "next/link";
import { connection } from "next/server";
import { notFound,redirect } from "next/navigation";
import type { Metadata } from "next";
import { StudentSessionActions } from "@/components/auth/student-session-actions";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";
import { localNotificationCentrePlans } from "@/server/notifications/local-notifications-fixture";
import { localStudentEventProposalMode } from "@/server/events/local-student-event-proposal-mode";
import {localEventCancelFixture} from "@/server/events/local-event-cancel-fixture";
import {localEventChangeFixture} from "@/server/events/local-event-change-fixture";
import {localEventChangeReliabilityFixture} from "@/server/events/local-event-change-reliability-fixture";
import { applyLocalNotificationCommand,readLocalNotificationCentre } from "@/server/notifications/local-notifications";
import { parseLocalNotificationCommand } from "@/domain/notifications/local-notification-command";
import { notificationCentreHref, notificationEventHref, notificationListEmptyMessage, parseNotificationListView } from "@/components/notifications/notification-list-filter";

export const metadata:Metadata={title:"Notifications | CampusHub",robots:{index:false,follow:false}};

export default async function StudentNotificationsRoute({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
  await connection();
  if(!localNotificationCentrePlans()&&!localStudentEventProposalMode())notFound();
  const query=await searchParams;
  const value=query?.tenant;
  const expectedTenantSlug=typeof value==="string"||value===undefined?value:"";
  const access=await resolveStudentHomeContext({mode:"current",expectedTenantSlug});
  if(access.status==="AUTH_REQUIRED")redirect("/sign-in");
  if(access.status==="SELECTION_REQUIRED")redirect("/select-university");
  const view=parseNotificationListView(query?.view);
  const centre=access.status==="READY"?await readLocalNotificationCentre(access.tenantSlug,view,query?.after):null;
  if(!centre)return <main className="mx-auto max-w-xl p-6"><h1 className="text-3xl font-bold">Notifications unavailable</h1>
    <p className="mt-4">We could not check your notifications right now.</p>{access.status==="READY"&&<Link className="mt-4 inline-flex min-h-11 items-center underline" href={notificationCentreHref(access.tenantSlug,view)}>Start again from latest updates</Link>}<Link className="mt-4 inline-flex min-h-11 items-center underline" href="/">Campus Home</Link></main>;
  const slug=centre.tenantSlug,localCancellation=Boolean(localEventCancelFixture()),localChange=Boolean(localEventChangeFixture()??localEventChangeReliabilityFixture());
  const continuationPage=query?.after!==undefined;
  async function update(form:FormData){
    "use server";
    const command=parseLocalNotificationCommand(form);
    if(!command)redirect(notificationCentreHref(slug,view,"unavailable"));
    const result=await applyLocalNotificationCommand(slug,command);
    if(result.kind==="opened"){
      if(result.sourceId)redirect(notificationEventHref(slug,result.sourceId,view));
      redirect(notificationCentreHref(slug,view,"source_unavailable"));
    }
    redirect(notificationCentreHref(slug,view,result.kind==="updated"?undefined:"unavailable"));
  }
  const items=centre.items;
  const filterLinkStyle="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950 ";
  const dateFormat=new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:centre.tenantTimezone});
  return <main className="min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10">
    <div className="mx-auto w-full max-w-3xl">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div className="min-w-0"><p className="brand-line"><Brand /></p>
          <p className="mt-2 text-sm text-slate-600 wrap-anywhere">{centre.tenantDisplayName}</p></div>
        <StudentSessionActions/>
      </header>
      <Link prefetch={false} href={"/?tenant="+encodeURIComponent(slug)} className="mb-4 inline-flex min-h-11 items-center rounded-md font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">← Campus Home</Link>
      <h1 className="text-4xl font-semibold tracking-tight wrap-anywhere">Notifications</h1>
      <p className="mt-3 text-slate-700">Updates for your membership at this university.</p>
      <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">{localCancellation?"Local test · Fictional cancellation notifications and disposable local mailboxes. No external email.":localChange?"Local test · Fictional in-app event-change notices only. No external email.":"Local test · Fictional previously received updates only. Delivery is not active."}</p>
      {query?.status==="source_unavailable"&&<p role="status" className="mt-4 rounded-lg bg-slate-100 p-3">This event is no longer available.</p>}
      {query?.status==="unavailable"&&<p role="status" className="mt-4 rounded-lg bg-amber-50 p-3 text-amber-950">We could not update your notifications. Try again.</p>}
      <section aria-labelledby="updates-heading" className="mt-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div><h2 id="updates-heading" className="text-xl font-semibold">Updates</h2><p className="mt-1 text-sm text-slate-700" aria-live="polite">{centre.unread} unread</p></div>
          <form action={update}>
            <input type="hidden" name="kind" value="read_all"/>
            <button type="submit" disabled={centre.unread===0} className="min-h-11 rounded-md border border-slate-400 bg-white px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 disabled:text-slate-500 disabled:border-slate-300 disabled:bg-slate-100">Mark all as read</button>
          </form>
        </div>
        <nav aria-label="Notification filters" className="mt-4 flex flex-wrap gap-2">
          <Link prefetch={false} href={notificationCentreHref(slug)} aria-current={view==="all"?"page":undefined}
            className={filterLinkStyle+(view==="all"?"bg-slate-200 text-slate-950 decoration-2":"text-slate-700 hover:bg-slate-100")}>All updates</Link>
          <Link prefetch={false} href={notificationCentreHref(slug,"unread")} aria-current={view==="unread"?"page":undefined}
            className={filterLinkStyle+(view==="unread"?"bg-slate-200 text-slate-950 decoration-2":"text-slate-700 hover:bg-slate-100")}>Unread</Link>
        </nav>
        {items.length===0?<p className="mt-4 rounded-xl border border-slate-200 bg-white p-5 text-slate-700">{notificationListEmptyMessage(centre.total,continuationPage)}</p>:
          <ul className="mt-4 space-y-3">
            {items.map(item=><li key={item.id} className={"rounded-xl border bg-white p-4 "+(item.read?"border-slate-200":"border-sky-500")}>
              <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-semibold text-slate-700">{item.kind==="event_cancelled"?"Event cancelled":"Event changed"}</span>
                {!item.read&&<span className="rounded-full bg-sky-100 px-2 py-0.5 font-semibold text-sky-900">Unread</span>}</div>
              <p className="mt-2 text-lg font-semibold wrap-anywhere">{item.sourceTitle??"Event no longer available"}</p>
              <p className="mt-1 text-sm text-slate-600"><time dateTime={item.createdAt.toISOString()}>{dateFormat.format(item.createdAt)}</time></p>
              <form action={update} className="mt-2">
                <input type="hidden" name="kind" value="open"/><input type="hidden" name="id" value={item.id}/>
                <button type="submit" aria-label={item.sourceTitle?"Open "+item.sourceTitle:item.read?"View unavailable event notice":"Read unavailable event notice"}
                  className="inline-flex min-h-11 items-center rounded-md font-semibold text-slate-800 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">{item.sourceTitle?"Open event":item.read?"View notice":"Mark as read"}</button>
              </form>
            </li>)}
          </ul>}
        {(continuationPage||centre.nextAfterId)&&<nav aria-label="Notification pages" className="mt-4 flex min-w-0 flex-wrap items-center gap-2">
          {continuationPage&&<Link prefetch={false} href={notificationCentreHref(slug,view)} className={filterLinkStyle+"border border-slate-400 bg-white"}>Latest updates</Link>}
          {centre.nextAfterId&&<Link prefetch={false} href={notificationCentreHref(slug,view,undefined,centre.nextAfterId)} className={filterLinkStyle+"border border-slate-400 bg-white"}>Older updates</Link>}
        </nav>}
      </section>
      <section aria-labelledby="preferences-heading" className="mt-8 min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-5">
        <h2 id="preferences-heading" className="text-xl font-semibold wrap-anywhere">Preferences</h2>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0"><h3 className="font-semibold">Event change notices</h3><p className="mt-1 text-sm text-slate-700">In-app · {centre.changeEnabled?"On":"Off"}</p></div>
          <form action={update}><input type="hidden" name="kind" value="change_preference"/>
            <input type="hidden" name="enabled" value={String(!centre.changeEnabled)}/>
            <button type="submit" className="min-h-11 rounded-md border border-slate-400 bg-white px-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-4">{centre.changeEnabled?"Turn off":"Turn on"} event change notices</button></form>
        </div>
        <div className="mt-5 border-t border-slate-200 pt-4">
          <h3 className="font-semibold">Event cancellation notices</h3><p className="mt-1 text-sm text-slate-700">{localCancellation?"Always on · In-app and local test mailbox":"Always on when delivery is enabled · In-app and email"}</p>
          <p className="mt-1 text-sm text-slate-600">{localCancellation?"Required cancellation notices cannot be turned off. No external email is sent.":"Required notices cannot be turned off. Email delivery is not active in this fixture."}</p>
        </div>
      </section>
    </div>
  </main>;
}
