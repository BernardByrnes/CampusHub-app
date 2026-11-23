import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type {
  StudentResultHistoryItem,
  StudentResultItem,
} from "@/application/sports/list-results";

import {
  StudentResultHistoryPage,
  StudentResultsPage,
} from "./result-surfaces";

const resultDate = new Date("2026-06-01T15:00:00.000Z");
const correctionDate = new Date("2026-06-01T10:30:00.000Z");

const result: StudentResultItem = {
  resultId: "00000000-0000-4000-8000-000000000011",
  fixtureId: "00000000-0000-4000-8000-000000000012",
  sportName: "Football",
  competitionName: "Campus League",
  homeTeamName: "Campus United",
  awayTeamName: "Rivals",
  campusLabel: "Main Campus",
  startsAt: resultDate,
  venue: "Main pitch",
  homeScore: 2,
  awayScore: 1,
  revisionNumber: 2,
  corrected: true,
  correctedAt: correctionDate,
};

function timezoneDifferentFromHost(date: Date): string {
  const hostTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const hostDate = date.toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const tenantTimezone = [
    "Pacific/Kiritimati",
    "Pacific/Honolulu",
    "Asia/Tokyo",
  ].find(
    (timezone) =>
      timezone !== hostTimezone &&
      date.toLocaleString("en-GB", {
        timeZone: timezone,
        dateStyle: "medium",
        timeStyle: "short",
      }) !== hostDate,
  );

  if (!tenantTimezone) {
    throw new Error("No test timezone differs from the host timezone.");
  }
  return tenantTimezone;
}

function expectMatchupSeparators(html: string, expectedHeadings: number): void {
  const headings = html.match(/<h2\b[^>]*>[\s\S]*?<\/h2>/g) ?? [];
  expect(headings).toHaveLength(expectedHeadings);

  for (const heading of headings) {
    expect(heading.match(/aria-hidden="true" class="text-slate-500">vs<\/span>/g) ?? []).toHaveLength(1);
    expect(heading.match(/class="sr-only">versus<\/span>/g) ?? []).toHaveLength(1);
  }
}
describe("Student Result surfaces", () => {
  it("renders the selected university, published score, filters, and history navigation", () => {
    const tenantTimezone = timezoneDifferentFromHost(resultDate);
    const tenantDate = resultDate.toLocaleString("en-GB", {
      timeZone: tenantTimezone,
      dateStyle: "medium",
      timeStyle: "short",
    });
    const secondResult: StudentResultItem = {
      ...result,
      resultId: "00000000-0000-4000-8000-000000000021",
      fixtureId: "00000000-0000-4000-8000-000000000022",
      homeTeamName: "Eastern Campus",
      awayTeamName: "Western Campus",
      startsAt: new Date("2026-06-04T09:00:00.000Z"),
    };
    const secondTenantDate = secondResult.startsAt.toLocaleString("en-GB", {
      timeZone: tenantTimezone,
      dateStyle: "medium",
      timeStyle: "short",
    });
    const html = renderToStaticMarkup(
      <StudentResultsPage
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone={tenantTimezone}
        items={[result, secondResult]}
        selectedSport="Football"
      />,
    );

    expect(html).toContain("University: Campus A");
    expect(html).toContain(`Times shown in ${tenantTimezone}`);
    expect(html).toContain("Student sports navigation");
    expect(html).toContain(
      "Published final scores for completed Fixtures. Drafts are never shown to students.",
    );
    expect(html).toContain("Published final scores");
    expect(html).toContain("Competition");
    expect(html).toContain("Team");
    expect(html).toContain("Apply filters");
    expect(html).toContain("aria-label=\"Published Result list\"");
    const scoreParagraphs =
      html.match(
        /<p\b[^>]*class="mt-3 text-3xl font-semibold tracking-tight"[^>]*>[\s\S]*?<\/p>/g,
      ) ?? [];
    expect(scoreParagraphs).toHaveLength(2);
    for (const scoreParagraph of scoreParagraphs) {
      expect(scoreParagraph).toContain(
        "<span aria-hidden=\"true\">2 – 1</span>",
      );
      expect(scoreParagraph).toContain(
        "<span class=\"sr-only\">Final score: home 2, away 1</span>",
      );
      expect(scoreParagraph).not.toContain("aria-label=");
    }
    expectMatchupSeparators(html, 2);
    expect(html).toContain("Drafts are never shown to students.");
    expect(html).toContain("2 – 1");
    expect(html).toContain("Revision 2 · Corrected");
    expect(html).toContain(tenantDate);
    expect(html).toContain("name=\"sport\" value=\"Football\"");
    expect(html).toContain("Clear filters");
    expect(html).toContain("href=\"/sports/fixtures?tenant=tenant-a\"");
    expect(html).toContain(
      `href=\"/sports/results/${result.resultId}/history?tenant=tenant-a\"`,
    );
    expect(html).toContain(
      `aria-label="View correction history for ${result.homeTeamName} vs ${result.awayTeamName}, ${tenantDate}"`,
    );
    expect(html).toContain(
      `aria-label="View correction history for ${secondResult.homeTeamName} vs ${secondResult.awayTeamName}, ${secondTenantDate}"`,
    );
    expect(html).toContain(
      `href=\"/sports/results/${secondResult.resultId}/history?tenant=tenant-a\"`,
    );

    const historyLinks =
      html.match(
        /<a\b[^>]*aria-label="View correction history[^"]*"[^>]*>View correction history<\/a>/g,
      ) ?? [];
    expect(historyLinks).toHaveLength(2);
    for (const link of historyLinks) {
      expect(link).toContain("min-h-11 min-w-11");
      expect(link).toContain(
        "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950",
      );
    }
    expect(html.match(/>View correction history<\/a>/g)).toHaveLength(2);
  });

  it("shows the current correction date in the university timezone without changing fixture time", () => {
    const tenantTimezone = "Pacific/Kiritimati";
    const correctionTenantDate = correctionDate.toLocaleDateString("en-GB", {
      timeZone: tenantTimezone,
      dateStyle: "medium",
    });
    const fixtureTenantDate = resultDate.toLocaleString("en-GB", {
      timeZone: tenantTimezone,
      dateStyle: "medium",
      timeStyle: "short",
    });
    const html = renderToStaticMarkup(
      <StudentResultsPage
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone={tenantTimezone}
        items={[result]}
      />,
    );

    expect(html).toContain("Revision 2 · Corrected");
    expect(html).toContain(`dateTime="${correctionDate.toISOString()}"`);
    expect(html).toContain(`>${correctionTenantDate}</time>`);
    expect(html).toContain(`dateTime="${resultDate.toISOString()}"`);
    expect(html).toContain(fixtureTenantDate);
    expectMatchupSeparators(html, 1);
  });

  it("omits a correction date for an initial published Result", () => {
    const initialResult: StudentResultItem = {
      ...result,
      revisionNumber: 1,
      corrected: false,
      correctedAt: null,
    };
    const html = renderToStaticMarkup(
      <StudentResultsPage
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Pacific/Kiritimati"
        items={[initialResult]}
      />,
    );

    expect(html).not.toContain("Corrected");
    expect(html).not.toContain(correctionDate.toISOString());
    expectMatchupSeparators(html, 1);
    expect(html).toContain(`dateTime="${resultDate.toISOString()}"`);
  });

  it("renders reasoned correction history in the selected university timezone", () => {
    const historyDate = new Date("2026-06-01T15:00:00.000Z");
    const tenantTimezone = timezoneDifferentFromHost(historyDate);
    const tenantDate = historyDate.toLocaleString("en-GB", {
      timeZone: tenantTimezone,
      dateStyle: "medium",
      timeStyle: "short",
    });
    const history: readonly StudentResultHistoryItem[] = [
      {
        revisionNumber: 1,
        homeScore: 1,
        awayScore: 0,
        correctionReason: null,
        createdAt: new Date("2026-06-01T14:00:00.000Z"),
      },
      {
        revisionNumber: 2,
        homeScore: 2,
        awayScore: 1,
        correctionReason: "The referee confirmed the corrected score.",
        createdAt: historyDate,
      },
    ];
    const html = renderToStaticMarkup(
      <StudentResultHistoryPage
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone={tenantTimezone}
        resultId="00000000-0000-4000-8000-000000000011"
        resultLabel="Published Result correction history"
        history={history}
        hasEarlier={false}
        hasLatest={false}
      />,
    );

    expect(html).toContain("University: Campus A");
    expect(html).toContain(`Times shown in ${tenantTimezone}`);
    expect(html).toContain("Revision 1: 1 – 0");
    expect(html).toContain("Revision 2: 2 – 1");
    expect(html).toContain("Reason: The referee confirmed the corrected score.");
    expect(html).toContain(tenantDate);
    expect(html).toContain("href=\"/?tenant=tenant-a\"");
    expect(html).toContain("href=\"/sports/fixtures?tenant=tenant-a\"");
    expect(html).toContain("href=\"/sports/results?tenant=tenant-a\"");
    expect(html).not.toContain('aria-current="page"');
    expect(html).toContain("aria-label=\"Result revisions\"");
  });

  it("renders keyboard-accessible earlier and latest revision links from the shown boundary", () => {
    const html = renderToStaticMarkup(
      <StudentResultHistoryPage
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        resultId="00000000-0000-4000-8000-000000000011"
        resultLabel="Published Result correction history"
        history={[
          {
            revisionNumber: 48,
            homeScore: 48,
            awayScore: 49,
            correctionReason: "Earlier revision",
            createdAt: new Date("2026-06-01T14:00:00.000Z"),
          },
          {
            revisionNumber: 49,
            homeScore: 49,
            awayScore: 50,
            correctionReason: "Later revision",
            createdAt: new Date("2026-06-01T15:00:00.000Z"),
          },
        ]}
        hasEarlier={true}
        hasLatest={true}
      />,
    );

    expect(html).toContain(
      'href="/sports/results/00000000-0000-4000-8000-000000000011/history?tenant=tenant-a"',
    );
    expect(html).toContain(
      'href="/sports/results/00000000-0000-4000-8000-000000000011/history?tenant=tenant-a&amp;before=48"',
    );
    expect(html).toContain(">Latest revisions</a>");
    expect(html).toContain(">Earlier revisions</a>");
    expect(html).toContain('aria-label="Correction history pages"');
    expect((html.match(/min-h-11 min-w-11/g) ?? []).length).toBe(5);
    expect(html).toContain("focus-visible:outline-2");
    expect(html).toContain("Revision 48:");
    expect(html).toContain("Revision 49:");
  });

  it("provides a Latest revisions recovery link for an empty valid boundary", () => {
    const html = renderToStaticMarkup(
      <StudentResultHistoryPage
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        resultId="00000000-0000-4000-8000-000000000011"
        resultLabel="Published Result correction history"
        history={[]}
        hasEarlier={false}
        hasLatest={true}
      />,
    );

    expect(html).toContain("No earlier revisions are available before this revision.");
    expect(html).toContain(">Latest revisions</a>");
    expect(html).toContain('href="/sports/results?tenant=tenant-a"');
    expect(html).toContain('aria-label="Correction history pages"');
  });
});
