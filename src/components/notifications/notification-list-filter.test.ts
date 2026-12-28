import { describe, expect, it } from "vitest";
import { notificationCentreHref, notificationEventHref, notificationListEmptyMessage, parseNotificationListView, visibleNotificationItems, parseNotificationPageCursor, NOTIFICATION_PAGE_SIZE } from "./notification-list-filter";

describe("Notification list display filter", () => {
  const items = [{id:"latest",read:false},{id:"older-read",read:true},{id:"oldest",read:false}] as const;
  it("defaults to All and accepts only the exact Unread view", () => {
    expect(parseNotificationListView(undefined)).toBe("all");
    expect(parseNotificationListView("unread")).toBe("unread");
    expect(parseNotificationListView("all")).toBe("all");
    expect(parseNotificationListView(["unread","all"])).toBe("all");
  });
  it("preserves only the closed display view in fixed centre and event links", () => {
    expect(notificationCentreHref("campus a","all")).toBe("/notifications?tenant=campus%20a");
    expect(notificationCentreHref("campus-a","unread","unavailable")).toBe("/notifications?tenant=campus-a&view=unread&status=unavailable");
    expect(notificationEventHref("campus-a","event-a","all")).toBe("/events/event-a?tenant=campus-a&from=notifications");
    expect(notificationEventHref("campus-a","event-a","unread")).toBe("/events/event-a?tenant=campus-a&from=notifications&noticeView=unread");
  });
  it("accepts only an optional single UUID receipt boundary and fixes the page size", () => {
    const id="47df1402-3239-4d84-b64d-1cc543e1faaa";
    expect(NOTIFICATION_PAGE_SIZE).toBe(20);
    expect(parseNotificationPageCursor(undefined)).toEqual({valid:true,afterId:null});
    expect(parseNotificationPageCursor(id)).toEqual({valid:true,afterId:id});
    expect(parseNotificationPageCursor([id,id])).toEqual({valid:false});
    expect(parseNotificationPageCursor("")).toEqual({valid:false});
    expect(parseNotificationPageCursor("invalid-receipt")).toEqual({valid:false});
    expect(notificationCentreHref("campus-a","unread",undefined,id)).toBe("/notifications?tenant=campus-a&view=unread&after="+id);
    expect(notificationCentreHref("campus-a","all",undefined,"invalid")).toBe("/notifications?tenant=campus-a");
  });
  it("distinguishes continuation-page end without claiming an empty inbox",()=>{
    expect(notificationListEmptyMessage(65,true)).toBe("No more notifications on this page.");
  });
  it("returns only existing unread items in order without altering the original list", () => {
    expect(visibleNotificationItems(items,"all")).toBe(items);
    expect(visibleNotificationItems(items,"unread").map(x=>x.id)).toEqual(["latest","oldest"]);
    expect(items).toHaveLength(3);
    expect(items[1].read).toBe(true);
  });
  it("distinguishes a genuinely empty list from a caught-up unread view", () => {
    expect(visibleNotificationItems([{read:true}],"unread")).toEqual([]);
    expect(notificationListEmptyMessage(0)).toBe("No notifications yet.");
    expect(notificationListEmptyMessage(2)).toBe("You're all caught up.");
  });
});
