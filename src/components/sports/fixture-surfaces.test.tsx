import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { StudentFixturesPage } from "./fixture-surfaces";

const date = new Date("2026-09-10T12:00:00.000Z");
const item = (
  state: "scheduled" | "postponed" | "cancelled" | "completed" | "abandoned",
  startsAt = date,
) => ({
  fixture: {
    id: state,
    tenantId: "00000000-0000-4000-8000-000000000001",
    competitionId: "00000000-0000-4000-8000-000000000002",
    homeTeamId: "00000000-0000-4000-8000-000000000003",
    awayTeamId: "00000000-0000-4000-8000-000000000004",
    campusId: "00000000-0000-4000-8000-000000000005",
    startsAt,
    venue: "Main pitch",
    state,
    reason: state === "scheduled" || state === "completed" ? null : "Weather",
    version: 1,
    createdAt: date,
    updatedAt: date,
  },
  sportName: "Football",
  competitionName: "Campus League",
  homeTeamName: "Campus United",
  awayTeamName: "Rivals",
  campusLabel: "Main Campus",
});

function expectMatchupSeparators(html: string, expectedHeadings: number): void {
  const headings = html.match(/<h2\b[^>]*>[\s\S]*?<\/h2>/g) ?? [];
  expect(headings).toHaveLength(expectedHeadings);

  for (const heading of headings) {
    expect(heading.match(/aria-hidden="true" class="text-slate-500">vs<\/span>/g) ?? []).toHaveLength(1);
    expect(heading.match(/class="sr-only">versus<\/span>/g) ?? []).toHaveLength(1);
  }
}

describe("Student Fixture surface", () => {
  it("renders bounded filters, matchups, and all closed states without scores or Follow actions", () => {
    const html = renderToStaticMarkup(
      <StudentFixturesPage items={[
        item("scheduled"),
        item("postponed"),
        item("cancelled"),
        item("completed"),
        item("abandoned"),
      ]} tenantSlug="tenant-a" tenantDisplayName="Campus A" tenantTimezone="Africa/Nairobi" />,
    );
    expect(html).toContain("Fixtures");
    expect(html).toContain("University: Campus A");
    expect(html).toContain("Times shown in Africa/Nairobi");
    expect(html).toContain("Student sports navigation");
    expect(html).toContain(
      "Browse upcoming and recent fixtures for your campus. Follow and reminder notifications are not part of this release.",
    );
    expect(html).toContain("Campus United");
    expectMatchupSeparators(html, 5);
    expect(html).toContain("State: Scheduled");
    expect(html).toContain("State: Postponed");
    expect(html).toContain("State: Cancelled");
    expect(html).toContain("State: Completed");
    expect(html).toContain("State: Abandoned");
    expect(html).toContain("name=\"sport\"");
    expect(html).toContain("name=\"competition\"");
    expect(html).toContain("name=\"team\"");
    expect(html).toContain("All sports");
    expect(html).toContain("All competitions");
    expect(html).toContain("All teams");
    expect(html).toContain("Apply filters");
    expect(html).toContain("Clear filters");
    expect(html).toContain("aria-label=\"Fixture list\"");
    expect(html).toContain("href=\"/sports/results?tenant=tenant-a\"");
    expect(html).toContain("name=\"tenant\" value=\"tenant-a\"");
    expect(html).not.toContain("Match results and reminder notifications are not part of this release.");
    expect(html).toContain("Follow and reminder notifications are not part of this release.");
    expect(html).not.toContain("Follow team");
    expect(html).not.toContain("Score");

    const emptyHtml = renderToStaticMarkup(
      <StudentFixturesPage
        items={[]}
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
      />,
    );
    expect(emptyHtml).toContain("No fixtures match these filters.");
  });

  it("formats fixture times in the selected university timezone instead of the host timezone", () => {
    const fixtureDate = new Date("2026-06-01T15:00:00.000Z");
    const hostTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const hostDate = fixtureDate.toLocaleString("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
    });
    const tenantTimezone = ["Pacific/Kiritimati", "Pacific/Honolulu", "Asia/Tokyo"].find(
      (timezone) => timezone !== hostTimezone &&
        fixtureDate.toLocaleString("en-GB", {
          timeZone: timezone,
          dateStyle: "medium",
          timeStyle: "short",
        }) !== hostDate,
    );

    expect(tenantTimezone).toBeDefined();
    const tenantDate = fixtureDate.toLocaleString("en-GB", {
      timeZone: tenantTimezone,
      dateStyle: "medium",
      timeStyle: "short",
    });
    const html = renderToStaticMarkup(
      <StudentFixturesPage
        items={[item("scheduled", fixtureDate)]}
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone={tenantTimezone!}
      />,
    );

    expect(tenantDate).not.toBe(hostDate);
    expect(html).toContain(tenantDate);
  });
});
