import { createElement, type AnchorHTMLAttributes } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import StudentNotificationsRoute from "@/app/(student)/notifications/page";
import type { HostedFictionalInbox } from "@/server/notifications/hosted-fictional-inbox";

const { resolve, proof, inbox, localPlans } = vi.hoisted(() => ({
  resolve: vi.fn(), proof: vi.fn(), inbox: vi.fn(), localPlans: vi.fn(),
}));
vi.mock("next/link", () => ({
  default: ({ prefetch, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { prefetch?: boolean }) => {
    void prefetch;
    return createElement("a", props);
  },
}));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("not-found"); },
  redirect: (destination: string) => { throw new Error("redirect " + destination); },
}));
vi.mock("@/components/auth/student-session-actions", () => ({ StudentSessionActions: () => null }));
vi.mock("@/server/context/student-home-context", () => ({ resolveStudentHomeContext: resolve }));
vi.mock("@/server/notifications/hosted-fictional-inbox", () => ({ hostedFictionalInboxProof: proof, readHostedFictionalInbox: inbox }));
vi.mock("@/server/notifications/local-notifications-fixture", () => ({ localNotificationCentrePlans: localPlans }));
vi.mock("@/server/events/local-student-event-proposal-mode", () => ({ localStudentEventProposalMode: () => null }));
vi.mock("@/server/events/local-event-cancel-fixture", () => ({ localEventCancelFixture: () => null }));
vi.mock("@/server/events/local-event-change-fixture", () => ({ localEventChangeFixture: () => null }));
vi.mock("@/server/events/local-event-change-reliability-fixture", () => ({ localEventChangeReliabilityFixture: () => null }));
vi.mock("@/server/notifications/local-notifications", () => ({
  applyLocalNotificationCommand: () => { throw new Error("must never call local write"); },
  readLocalNotificationCentre: () => { throw new Error("must not use older route"); },
}));

const from = new Date("2026-12-29T11:00:00.000Z");
const id = "11111111-1111-4111-8111-111111111111";
const missingId = "22222222-2222-4222-8222-222222222222";
const cursor = "33333333-3333-4333-8333-333333333333";
const ownEvent = "44444444-4444-4444-8444-444444444444";
const ownRequest = { marker: "resolved current context" };
const snapshot: HostedFictionalInbox = {
  tenantDisplayName: "Fictional Campus One", tenantTimezone: "Africa/Kampala",
  total: 22, unread: 20, nextAfterId: cursor,
  items: [
    { id, kind: "event_changed", createdAt: from, read: false, source: { id: ownEvent, title: "Campus showcase <preview>" } },
    { id: missingId, kind: "event_cancelled", createdAt: from, read: false, source: null },
  ],
};
const page = async (query: Record<string,string|string[]|undefined> = {}) =>
  renderToStaticMarkup(await StudentNotificationsRoute({ searchParams: Promise.resolve(query) }));

beforeEach(() => {
  resolve.mockReset().mockResolvedValue({ status: "READY", tenantSlug: "campus-one", request: ownRequest });
  proof.mockReset().mockReturnValue({ role: "exact-fixture-role", database: "exact-fixture-database" });
  inbox.mockReset().mockResolvedValue(snapshot);
  localPlans.mockReset().mockReturnValue(null);
});

describe("authenticated read-only notification route", () => {
  it("uses fresh hosted auth, actual counts, safe links and the current UI controls without inbox forms", async () => {
    const content = await page({ tenant: "campus-one", view: "unread", after: cursor });
    expect(resolve).toHaveBeenCalledExactlyOnceWith({ mode: "current", expectedTenantSlug: "campus-one" },
      undefined, { localHostedReadOnly: true });
    expect(inbox).toHaveBeenCalledExactlyOnceWith(ownRequest, "unread", cursor);
    expect(content).toContain("Fictional Campus One");
    expect(content).toContain("20 unread");
    expect(content).toContain("Campus showcase &lt;preview&gt;");
    expect(content).toContain("Event no longer available");
    expect(content).toContain("fictional updates");
    expect(content).toContain("Latest updates");
    expect(content).toContain("Older updates");
    expect(content).toContain("/events/" + ownEvent);
    expect(content).toContain("noticeView=unread");
    expect(content).toContain("aria-current=\"page\"");expect(content.match(/aria-current="page"/g)).toHaveLength(1);expect(content).toContain("cp-inbox-filter cp-label");expect(content).toContain("data-unread=\"true\"");
    expect(content).not.toContain(missingId);
    expect(content).not.toContain("<preview>");
    expect(content).not.toContain("<form");
    expect(content).not.toContain("Mark all as read");
    expect(content).not.toContain("Preferences");
  });
  it("keeps existing remote/default entry closed before identity lookup", async () => {
    proof.mockReturnValue(null);
    await expect(page()).rejects.toThrow("not-found");
    expect(resolve).not.toHaveBeenCalled();
    expect(inbox).not.toHaveBeenCalled();
  });
  it("handles unauthenticated, unselected, revoked or mismatched membership before data", async () => {
    resolve.mockResolvedValueOnce({ status: "AUTH_REQUIRED" }).mockResolvedValueOnce({ status: "SELECTION_REQUIRED" })
      .mockResolvedValueOnce({ status: "DENIED" });
    await expect(page()).rejects.toThrow("redirect /sign-in");
    await expect(page()).rejects.toThrow("redirect /select-university");
    expect(await page({ tenant: ["campus-one","campus-two"] })).toContain("Notifications unavailable");
    expect(resolve.mock.lastCall?.[0]).toEqual({ mode: "current", expectedTenantSlug: "" });
    expect(inbox).not.toHaveBeenCalled();
  });
  it("does not misstate counts or show event content if the fixture or same-scope cursor is unavailable", async () => {
    inbox.mockResolvedValue(null);
    const content = await page({ after: missingId, view: "unread" });
    expect(content).toContain("Notifications unavailable");
    expect(content).toContain("Start again from latest updates");
    expect(content).toContain("view=unread");
    expect(content).not.toContain("20 unread");
    expect(content).not.toContain(missingId);expect(content).toContain("data-tone=\"warning\"");
  });
  it("shows information rather than a fabricated unread or delivery state on a genuinely empty inbox",async()=>{inbox.mockResolvedValue({...snapshot,total:0,unread:0,nextAfterId:null,items:[]});const content=await page();expect(content).toContain("data-tone=\"info\"");expect(content).toContain("0 unread");expect(content).not.toContain("Event changed");expect(content).not.toContain("Mark all as read");expect(content).not.toContain("data-unread");});
});
