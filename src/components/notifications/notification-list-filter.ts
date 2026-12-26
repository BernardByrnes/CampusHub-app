export type NotificationListView = "all" | "unread";

/** Ordinary display-only view of the complete already-readable own receipts. */
export function parseNotificationListView(value: string | string[] | undefined): NotificationListView {
  return value === "unread" ? "unread" : "all";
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
