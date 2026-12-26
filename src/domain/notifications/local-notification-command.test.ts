import { describe, expect, it } from "vitest";
import { parseLocalNotificationCommand } from "./local-notification-command";

const id = "11111111-1111-4111-8111-111111111111";
function form(entries: [string,string][]) {
  const data = new FormData();
  for (const [key,value] of entries) data.append(key,value);
  return data;
}

describe("own notification command", () => {
  it("opens one exact notice or marks all without a notice ID", () => {
    expect(parseLocalNotificationCommand(form([["kind","open"],["id",id]]))).toEqual({kind:"open",id});
    expect(parseLocalNotificationCommand(form([["kind","read_all"]]))).toEqual({kind:"read_all"});
  });
  it("supports explicit change preferences, with no cancellation toggle", () => {
    expect(parseLocalNotificationCommand(form([["kind","change_preference"],["enabled","true"]]))).toEqual({kind:"change_preference",enabled:true});
    expect(parseLocalNotificationCommand(form([["kind","change_preference"],["enabled","false"]]))).toEqual({kind:"change_preference",enabled:false});
    expect(parseLocalNotificationCommand(form([["kind","cancellation_preference"],["enabled","false"]]))).toBeNull();
  });
  it("rejects incomplete or ambiguous form values", () => {
    expect(parseLocalNotificationCommand(form([["kind","open"]]))).toBeNull();
    expect(parseLocalNotificationCommand(form([["kind","open"],["id","not an ID"]]))).toBeNull();
    expect(parseLocalNotificationCommand(form([["kind","change_preference"],["enabled","yes"]]))).toBeNull();
    expect(parseLocalNotificationCommand(form([["kind","change_preference"],["enabled","false"],["enabled","true"]]))).toBeNull();
  });
});
