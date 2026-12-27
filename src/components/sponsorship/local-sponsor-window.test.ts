import { describe, expect, it } from "vitest";
import { localSponsorWindow } from "./local-sponsor-window";

const start = "2026-12-27T05:00:00.000Z", end = "2026-12-27T06:00:00.000Z";
const base = { startsAt: start, endsAt: end, checkedAt: start, timezone: "Africa/Kampala", enabled: true, state: "approved" };
describe("ordinary local sponsorship configured display window", () => {
  it("shows exact campus-local times and duration, with an eligibility-qualified open status", () => {
    expect(localSponsorWindow(base)).toMatchObject({
      timing: "Window open", status: "Approved · Within configured window",
      duration: "60 minutes",
    });
    const value = localSponsorWindow(base);
    expect(value?.startLabel).toContain("08:00");
    expect(value?.endLabel).toContain("09:00");
    expect(value?.startLabel).toContain("GMT+3");
    expect(localSponsorWindow({ ...base, timezone:"UTC" })?.startLabel).toContain("05:00");
  });
  it("uses inclusive start/exclusive end and the supplied existing server snapshot not client time", () => {
    expect(localSponsorWindow({ ...base, checkedAt:"2026-12-27T04:59:59.999Z" })?.status).toBe("Approved · Window not started");
    expect(localSponsorWindow({ ...base, checkedAt:end })?.status).toBe("Approved · Window ended");
    expect(localSponsorWindow({ ...base, checkedAt:"2026-12-27T05:59:59.999Z" })?.timing).toBe("Window open");
  });
  it("distinguishes absent, draft, suspended and disabled without claiming actual delivery", () => {
    expect(localSponsorWindow({ ...base, state:null })?.status).toBe("Placement not created");
    expect(localSponsorWindow({ ...base, state:"draft" })?.status).toBe("Draft · Not published");
    expect(localSponsorWindow({ ...base, state:"suspended" })?.status).toBe("Suspended · Not served");
    expect(localSponsorWindow({ ...base, enabled:false })?.status).toBe("Module disabled · Not served");
    expect(localSponsorWindow({ ...base, state:"draft", checkedAt:end })?.timing).toBe("Window ended");
  });
  it("fails closed on unavailable timing, timezone or lifecycle", () => {
    for (const override of [{ startsAt:"bad" }, { endsAt:start }, { checkedAt:"bad" }, { timezone:"not-a-zone" }, { state:"unknown" }])
      expect(localSponsorWindow({ ...base, ...override })).toBeNull();
  });
});
