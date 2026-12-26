export type NotificationListView = "all" | "unread";

/** Ordinary display-only view of the complete already-readable own receipts. */
export function parseNotificationListView(value: string | string[] | undefined): NotificationListView {
  return value === "unread" ? "unread" : "all";
}

// Fixed same-campus destinations; view is only a display hint.
export function notificationCentreHref(tenantSlug: string, view: NotificationListView = "all", status?: "unavailable" | "source_unavailable"): string {
  return "/notifications?tenant=" + encodeURIComponent(tenantSlug) +
    (view === "unread" ? "&view=unread" : "") + (status ? "&status=" + status : "");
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

export function notificationListEmptyMessage(totalItems: number): string {
  return totalItems === 0 ? "No notifications yet." : "You're all caught up.";
}
