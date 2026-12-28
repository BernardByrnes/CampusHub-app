import { isUuid } from "@/domain/identifiers/uuid";

// The API does not accept a caller-controlled page size.
export const NOTIFICATION_PAGE_SIZE = 20;
export type NotificationListView = "all" | "unread";
export function parseNotificationPageCursor(value: unknown): {valid:true;afterId:string|null}|{valid:false} {
  if(value===undefined)return {valid:true,afterId:null};
  return typeof value==="string"&&isUuid(value)?{valid:true,afterId:value}:{valid:false};
}
