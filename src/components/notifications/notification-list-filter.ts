import { isUuid } from "@/domain/identifiers/uuid";

import type { NotificationListView } from "@/domain/notifications/local-notification-page";
export { NOTIFICATION_PAGE_SIZE,parseNotificationPageCursor } from "@/domain/notifications/local-notification-page";
export type { NotificationListView } from "@/domain/notifications/local-notification-page";

/** Closed list view; own-scope authorization and filtering remain server-side. */
export function parseNotificationListView(value: string | string[] | undefined): NotificationListView {
  return value === "unread" ? "unread" : "all";
}

// Fixed same-campus destinations; view is only a display hint.
export function notificationCentreHref(tenantSlug: string, view: NotificationListView = "all", status?: "unavailable" | "source_unavailable", afterId?: string): string {
  return "/notifications?tenant=" + encodeURIComponent(tenantSlug) +
    (view === "unread" ? "&view=unread" : "") + (status ? "&status=" + status : "") +
    (typeof afterId==="string"&&isUuid(afterId) ? "&after="+encodeURIComponent(afterId) : "");
}

export function notificationEventHref(tenantSlug: string, eventId: string, view: NotificationListView): string {
  return "/events/" + encodeURIComponent(eventId) + "?tenant=" + encodeURIComponent(tenantSlug) + "&from=notifications" +
    (view === "unread" ? "&noticeView=unread" : "");
}

export function visibleNotificationItems<T extends { readonly read: boolean }>(
  items: readonly T[],
  view: NotificationListView,
): readonly T[] {
  return view === "unread" ? items.filter(item => !item.read) : items;
}

export function notificationListEmptyMessage(totalItems: number, continuationPage=false): string {
  if(continuationPage)return "No more notifications on this page.";
  return totalItems === 0 ? "No notifications yet." : "You're all caught up.";
}
