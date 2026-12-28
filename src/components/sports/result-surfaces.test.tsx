import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/actions", () => ({ signOutAction: vi.fn() }));

import type {
  StudentResultHistoryItem,
  StudentResultItem,
} from "@/application/sports/list-results";

import { createStudentSportsDateTimeFormatter } from "./student-sports-content";
import {
  StudentResultHistoryPage,
  StudentResultsPage,
  StudentSportsReadRetryState,
} from "./result-surfaces";

type ClearControlElement = ReactElement<{
  className: string;
  children?: ReactNode;
  href: string;
}>;

type GetFilterFormElement = ReactElement<{
  children?: ReactNode;
  method?: string;
}>;

function findGetFilterForm(node: ReactNode): GetFilterFormElement | undefined {
  if (!isValidElement(node)) return undefined;

  const props = node.props as { children?: ReactNode; method?: string };
  if (node.type === "form" && props.method === "get") {
    return node as GetFilterFormElement;
  }

  const children = Array.isArray(props.children) ? props.children : [props.children];
  for (const child of children) {
    const form = findGetFilterForm(child);
    if (form) return form;
  }

  return undefined;
}

function requireGetFilterForm(node: ReactNode): GetFilterFormElement {
  const form = findGetFilterForm(node);
  if (!form) throw new Error("GET filter form was not rendered.");
  return form;
}

function findNativeClearControl(node: ReactNode): ClearControlElement | undefined {
  if (!isValidElement(node)) return undefined;

  const props = node.props as { children?: ReactNode };
  if (node.type === "a" && props.children === "Clear filters") {
    return node as ClearControlElement;
  }

  const children = Array.isArray(props.children) ? props.children : [props.children];
  for (const child of children) {
    const control = findNativeClearControl(child);
    if (control) return control;
  }

  return undefined;
}

function requireNativeClearControl(node: ReactNode): ClearControlElement {
  const control = findNativeClearControl(node);
  if (!control) throw new Error("Native Clear filters anchor was not rendered.");
  return control;
}

const resultDate = new Date("2026-06-01T15:00:00.000Z");
const correctionDate = new Date("2026-06-01T10:30:00.000Z");

describe("Student sports read retry state", () => {
  it("renders the optional Results link with a visible focus and 44px target", () => {
    const html = renderToStaticMarkup(
      <StudentSportsReadRetryState
        surface="Correction history"
        returnToResultsTenantSlug="campus-a"
      />,
    );
    const resultsLink = html.match(
      /<a\b(?=[^>]*href="\/sports\/results\?tenant=campus-a")(?=[^>]*class="([^"]+)")[^>]*>Results<\/a>/,
    );

    expect(resultsLink).toBeTruthy();
    const classes = resultsLink?.[1].split(/\s+/) ?? [];
    expect(classes).toContain("min-h-11");
    expect(classes).toContain("min-w-11");
    expect(classes).toContain("focus-visible:outline-2");
    expect(classes).toContain("focus-visible:outline-offset-4");
    expect(classes).toContain("focus-visible:outline-slate-950");
  });
});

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

function expectNamedCardList(
  html: string,
  accessibleName: string,
  expectedCards: number,
): void {
  const list = html.match(
    new RegExp(
      '<ul role="list" aria-label="' +
        accessibleName +
        '" class="mt-6 grid gap-4">([\\s\\S]*?)</ul>',
    ),
  );
  expect(list).not.toBeNull();
  if (list === null) {
    throw new Error(accessibleName + " was not rendered.");
  }

  expect(list[0]).toContain('role="list"');
  expect(list[0]).toContain('aria-label="' + accessibleName + '"');
  const content = list[1] ?? "";
  const listItems = content.match(/<li\b[^>]*>[\s\S]*?<\/li>/g) ?? [];
  const articles = content.match(/<article\b/g) ?? [];
  expect(listItems).toHaveLength(expectedCards);
  expect(articles).toHaveLength(expectedCards);
  for (const listItem of listItems) {
    expect(listItem).toMatch(/^<li\b[^>]*>\s*<article\b[\s\S]*?<\/article>\s*<\/li>$/);
  }
}

function expectNoNamedCardList(html: string, accessibleName: string): void {
  expect(html).not.toContain('aria-label="' + accessibleName + '"');
}

describe("Student Result surfaces", () => {
  it("clears all fields through a native anchor to the current tenant's first page", () => {
    const page = StudentResultsPage({
      tenantSlug: "campus-a",
      tenantDisplayName: "Campus A",
      tenantTimezone: "Africa/Nairobi",
      items: [],
    });
    const clearControl = requireNativeClearControl(page);

    expect(clearControl.type).toBe("a");
    expect(clearControl.props.href).toBe("/sports/results?tenant=campus-a");
    expect(clearControl.props.className).toContain("min-h-11 min-w-11");
    expect(clearControl.props.className).toContain(
      "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950",
    );

    const html = renderToStaticMarkup(page);
    expect(html).toContain("No published results are available right now.");
    expect(html).not.toContain("No published Results match these filters.");
    expectNoNamedCardList(html, "Published Result list");
    expect(html).toContain('href="/sports/results?tenant=campus-a"');
    expect(html).toContain(">Clear filters</a>");
    for (const field of ["sport", "competition", "team"]) {
      expect(html).toMatch(
        new RegExp(`<input\\b[^>]*name="${field}"[^>]*value=""`),
      );
    }
  });

  it("keeps filter-specific copy on an empty filtered first page", () => {
    const html = renderToStaticMarkup(
      <StudentResultsPage
        tenantSlug="campus-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        items={[]}
        selectedCompetition="Campus League"
      />,
    );

    expect(html).toContain("No published Results match these filters.");
    expect(html).not.toContain("No published results are available right now.");
    expect(html).toContain('name="competition" value="Campus League"');
  });

  it("shows actionable recovery for an invalid request with blank filters", () => {
    const html = renderToStaticMarkup(
      <StudentResultsPage
        tenantSlug="campus-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        items={[]}
        invalidRequest={true}
      />,
    );

    expect(html).toContain(
      "This Results request is invalid. Clear filters or enter new ones and try again.",
    );
    expect(html).toMatch(
      /<p\b(?=[^>]*\bid="results-filter-error")(?=[^>]*\brole="status")[^>]*>[\s\S]*?This Results request is invalid\. Clear filters or enter new ones and try again\.[\s\S]*?<\/p>/,
    );
    expect(html).toContain('href="/sports/results?tenant=campus-a"');
    expect(html).not.toContain('/sports/results?tenant=campus-a&amp;');
    expect(html).toContain(">Clear filters</a>");
    for (const field of ["sport", "competition", "team"]) {
      expect(html).toContain('name="' + field + '" value=""');
      const input = (html.match(/<input\b[^>]*>/g) ?? []).find((element) =>
        element.includes('name="' + field + '"'),
      );
      expect(input).toContain(
        'aria-describedby="results-filter-error results-filter-help"',
      );
    }
    expect(html).not.toContain("<article");
    expect(html).not.toContain(result.resultId);
    expect(html).not.toContain('aria-label="Published Result list"');
    expectNoNamedCardList(html, "Published Result list");
  });

  it("renders the selected university, published score, filters, and history navigation", () => {
    const fullLengthMixedCaseTeam = "dE Bruijn FC".padEnd(120, "x");
    const encodedFullLengthMixedCaseTeam = new URLSearchParams({
      team: fullLengthMixedCaseTeam,
    }).toString();
    const tenantTimezone = timezoneDifferentFromHost(resultDate);
    const tenantDate =
      createStudentSportsDateTimeFormatter(tenantTimezone).format(resultDate);
    const secondResult: StudentResultItem = {
      ...result,
      resultId: "00000000-0000-4000-8000-000000000021",
      fixtureId: "00000000-0000-4000-8000-000000000022",
      homeTeamName: "Eastern Campus",
      awayTeamName: "Western Campus",
      startsAt: new Date("2026-06-04T09:00:00.000Z"),
    };
    const secondTenantDate =
      createStudentSportsDateTimeFormatter(tenantTimezone).format(
        secondResult.startsAt,
      );
    const html = renderToStaticMarkup(
      <StudentResultsPage
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone={tenantTimezone}
        items={[result, secondResult]}
        selectedSport="Football"
        selectedCompetition="Campus League"
        selectedTeam={fullLengthMixedCaseTeam}
      />,
    );

    expect(html).toContain("University: Campus A");
    expect(html).toContain(`Times shown in ${tenantTimezone}`);
    expect(html).toContain('aria-label="Student navigation"');
    expect(html.match(/<a\b(?=[^>]*aria-current="page")[^>]*>Results<\/a>/)).not.toBeNull();
    expect(html.match(/<a\b[^>]*>Switch university<\/a>/)?.[0]).toContain('href="/select-university"');
    expect(html?.match(/<button\b[^>]*>Sign out<\/button>/g)).toHaveLength(1);
    expect(html).toContain(
      "Published final scores for completed Fixtures. Drafts are never shown to students.",
    );
    expect(html).toContain("Published final scores");
    expect(html).toContain("Competition");
    expect(html).toContain("Team");
    expect(html).toContain("Apply filters");
    expect(html).toMatch(/<form\b[^>]*method="get"/);
    expect(
      html.match(
        /Use full names of up to 120 characters and match their capitalization\. Leave a field blank to skip that filter\./g,
      ),
    ).toHaveLength(1);
    expect(html).toMatch(
      /<p\b(?=[^>]*\bid="results-filter-help")[^>]*>Use full names of up to 120 characters and match their capitalization\. Leave a field blank to skip that filter\.<\/p>/,
    );
    expect(fullLengthMixedCaseTeam).toHaveLength(120);
    for (const [field, value] of [
      ["sport", "Football"],
      ["competition", "Campus League"],
      ["team", fullLengthMixedCaseTeam],
    ]) {
      const input = (html.match(/<input\b[^>]*>/g) ?? []).find((element) =>
        element.includes(`name="${field}"`),
      );
      expect(input).toContain(`value="${value}"`);
      expect(input).toContain('maxLength="120"');
      expect(input).toContain('aria-describedby="results-filter-help"');
      expect(input).toContain('autoCapitalize="none"');
      expect(input).toContain('autoCorrect="off"');
      expect(input).toContain('spellCheck="false"');
      expect(input).not.toMatch(/\s(?:disabled|readonly|required)(?:\s|=|\/?>)/i);
    }
    expect(html).toContain("aria-label=\"Published Result list\"");
    expectNamedCardList(html, "Published Result list", 2);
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
    expect(html).toContain('href="/sports/results?tenant=tenant-a"');
    expect(html).toContain("href=\"/sports/fixtures?tenant=tenant-a\"");
    expect(html).toContain(
      `href=\"/sports/results/${result.resultId}/history?tenant=tenant-a&amp;sport=Football&amp;competition=Campus+League&amp;${encodedFullLengthMixedCaseTeam}\"`,
    );
    expect(html).toContain(
      `aria-label="View correction history for ${result.homeTeamName} vs ${result.awayTeamName}, ${tenantDate}, ${result.sportName}, ${result.competitionName}, ${result.venue}"`,
    );
    expect(html).toContain(
      `aria-label="View correction history for ${secondResult.homeTeamName} vs ${secondResult.awayTeamName}, ${secondTenantDate}, ${secondResult.sportName}, ${secondResult.competitionName}, ${secondResult.venue}"`,
    );
    expect(html).toContain(
      `href=\"/sports/results/${secondResult.resultId}/history?tenant=tenant-a&amp;sport=Football&amp;competition=Campus+League&amp;${encodedFullLengthMixedCaseTeam}\"`,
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

  it("distinguishes correction history for results sharing a matchup and start time", () => {
    const sharedMatchupResults: StudentResultItem[] = [
      {
        ...result,
        resultId: "00000000-0000-4000-8000-000000000031",
        fixtureId: "00000000-0000-4000-8000-000000000032",
        sportName: "Football",
        competitionName: "Campus League",
        homeTeamName: "Campus United",
        awayTeamName: "Rivals",
      },
      {
        ...result,
        resultId: "00000000-0000-4000-8000-000000000033",
        fixtureId: "00000000-0000-4000-8000-000000000034",
        sportName: "Football",
        competitionName: "Campus Cup",
        homeTeamName: "Campus United",
        awayTeamName: "Rivals",
      },
      {
        ...result,
        resultId: "00000000-0000-4000-8000-000000000035",
        fixtureId: "00000000-0000-4000-8000-000000000036",
        sportName: "Hockey",
        competitionName: "Campus League",
        homeTeamName: "Campus United",
        awayTeamName: "Rivals",
      },
    ];
    const tenantTimezone = "Africa/Nairobi";
    const tenantDate =
      createStudentSportsDateTimeFormatter(tenantTimezone).format(resultDate);
    const html = renderToStaticMarkup(
      <StudentResultsPage
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone={tenantTimezone}
        items={sharedMatchupResults}
        selectedTeam="Campus United"
      />,
    );
    const historyLinks = Array.from(
      html.matchAll(
        /<a\b(?=[^>]*\bhref="([^"]+)")(?=[^>]*\baria-label="([^"]+)")[^>]*>View correction history<\/a>/g,
      ),
      ([, href, accessibleName]) => ({ href, accessibleName }),
    );

    expect(html).toContain('name="team" value="Campus United"');
    expect(historyLinks).toEqual(
      sharedMatchupResults.map((item) => ({
        href: `/sports/results/${item.resultId}/history?tenant=tenant-a&amp;team=Campus+United`,
        accessibleName: `View correction history for ${item.homeTeamName} vs ${item.awayTeamName}, ${tenantDate}, ${item.sportName}, ${item.competitionName}, ${item.venue}`,
      })),
    );
  });

  it("distinguishes correction history for same-matchup results at different venues", () => {
    const sameMatchupDifferentVenues: StudentResultItem[] = [
      {
        ...result,
        resultId: "00000000-0000-4000-8000-000000000051",
        fixtureId: "00000000-0000-4000-8000-000000000052",
        venue: "Main pitch",
      },
      {
        ...result,
        resultId: "00000000-0000-4000-8000-000000000053",
        fixtureId: "00000000-0000-4000-8000-000000000054",
        venue: "Annex pitch",
      },
    ];
    const tenantTimezone = "Africa/Nairobi";
    const tenantDate =
      createStudentSportsDateTimeFormatter(tenantTimezone).format(resultDate);
    const html = renderToStaticMarkup(
      <StudentResultsPage
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone={tenantTimezone}
        items={sameMatchupDifferentVenues}
        selectedTeam="Campus United"
      />,
    );
    const historyLinks = Array.from(
      html.matchAll(
        /<a\b(?=[^>]*\bhref="([^"]+)")(?=[^>]*\baria-label="([^"]+)")[^>]*>View correction history<\/a>/g,
      ),
      ([, href, accessibleName]) => ({ href, accessibleName }),
    );

    expect(html).toContain('name="team" value="Campus United"');
    expect(historyLinks).toEqual(
      sameMatchupDifferentVenues.map((item) => ({
        href: `/sports/results/${item.resultId}/history?tenant=tenant-a&amp;team=Campus+United`,
        accessibleName: `View correction history for ${item.homeTeamName} vs ${item.awayTeamName}, ${tenantDate}, ${item.sportName}, ${item.competitionName}, ${item.venue}`,
      })),
    );
  });

  it("preserves multiline venue directions on Result cards", () => {
    const venue = "Main pitch\nGate B\r\n  Ask at <Desk A> & show your pass.";
    const multilineVenueResult = { ...result, venue };
    const tenantTimezone = "Africa/Nairobi";
    const tenantDate =
      createStudentSportsDateTimeFormatter(tenantTimezone).format(resultDate);
    const html = renderToStaticMarkup(
      <StudentResultsPage
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone={tenantTimezone}
        items={[multilineVenueResult]}
      />,
    );
    const dateAndVenueParagraph = (
      html.match(
        /<p class="mt-2 text-sm text-slate-600 wrap-anywhere">[\s\S]*?<\/p>/g,
      ) ?? []
    ).find((paragraph) =>
      paragraph.includes('<time dateTime="' + resultDate.toISOString() + '"'),
    );
    const historyLink = html.match(
      /<a\b[^>]*>View correction history<\/a>/,
    )?.[0];

    expect(dateAndVenueParagraph).toContain("wrap-anywhere");
    expect(dateAndVenueParagraph).toContain(
      '<time dateTime="' + resultDate.toISOString() + '">',
    );
    expect(dateAndVenueParagraph).toContain(" · ");
    expect(dateAndVenueParagraph).toContain(
      "<span class=\"whitespace-pre-wrap\">Main pitch\nGate B\r\n  Ask at &lt;Desk A&gt; &amp; show your pass.</span>",
    );
    expect(historyLink).toContain(
      'href="/sports/results/' + multilineVenueResult.resultId + '/history?tenant=tenant-a"',
    );
    expect(historyLink).toContain(
      'aria-label="View correction history for ' +
        multilineVenueResult.homeTeamName +
        ' vs ' +
        multilineVenueResult.awayTeamName +
        ', ' +
        tenantDate +
        ', ' +
        multilineVenueResult.sportName +
        ', ' +
        multilineVenueResult.competitionName +
        ', Main pitch\nGate B\r\n  Ask at &lt;Desk A&gt; &amp; show your pass."',
    );
  });

  it("distinguishes correction history results in the repeated New York hour", () => {
    const earlierResult: StudentResultItem = {
      ...result,
      resultId: "00000000-0000-4000-8000-000000000041",
      fixtureId: "00000000-0000-4000-8000-000000000042",
      startsAt: new Date("2026-11-01T05:30:00.000Z"),
      corrected: false,
      correctedAt: null,
    };
    const laterResult: StudentResultItem = {
      ...result,
      resultId: "00000000-0000-4000-8000-000000000043",
      fixtureId: "00000000-0000-4000-8000-000000000044",
      startsAt: new Date("2026-11-01T06:30:00.000Z"),
      corrected: false,
      correctedAt: null,
    };
    const html = renderToStaticMarkup(
      <StudentResultsPage
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone="America/New_York"
        items={[earlierResult, laterResult]}
        selectedSport="Football"
        selectedCompetition="Campus League"
        selectedTeam="Campus United"
      />,
    );
    const renderedTimes = [...html.matchAll(/<time dateTime="([^"]+)">([^<]+)<\/time>/g)].map(
      ([, dateTime, visibleText]) => ({ dateTime, visibleText }),
    );
    const historyLinks = Array.from(
      html.matchAll(
        /<a\b(?=[^>]*\bhref="([^"]+)")(?=[^>]*\baria-label="([^"]+)")[^>]*>View correction history<\/a>/g,
      ),
      ([, href, accessibleName]) => ({ href, accessibleName }),
    );

    expect(earlierResult.resultId).not.toBe(laterResult.resultId);
    expect(earlierResult.fixtureId).not.toBe(laterResult.fixtureId);
    expect(renderedTimes).toEqual([
      {
        dateTime: "2026-11-01T05:30:00.000Z",
        visibleText: "1 Nov 2026, 01:30 GMT-4",
      },
      {
        dateTime: "2026-11-01T06:30:00.000Z",
        visibleText: "1 Nov 2026, 01:30 GMT-5",
      },
    ]);
    expect(historyLinks).toEqual([
      {
        href:
          "/sports/results/" +
          earlierResult.resultId +
          "/history?tenant=tenant-a&amp;sport=Football&amp;competition=Campus+League&amp;team=Campus+United",
        accessibleName:
          "View correction history for Campus United vs Rivals, " +
          "1 Nov 2026, 01:30 GMT-4, Football, Campus League, Main pitch",
      },
      {
        href:
          "/sports/results/" +
          laterResult.resultId +
          "/history?tenant=tenant-a&amp;sport=Football&amp;competition=Campus+League&amp;team=Campus+United",
        accessibleName:
          "View correction history for Campus United vs Rivals, " +
          "1 Nov 2026, 01:30 GMT-5, Football, Campus League, Main pitch",
      },
    ]);
  });

  it("wraps long sport and competition names while preserving result details", () => {
    const longNamesResult: StudentResultItem = {
      ...result,
      sportName: "Soccer".repeat(20),
      competitionName: "League".repeat(20),
    };
    const html = renderToStaticMarkup(
      <StudentResultsPage
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        items={[longNamesResult]}
      />,
    );
    const detailsParagraph =
      html.match(
        /<p\b[^>]*class="text-sm font-medium text-slate-600 wrap-anywhere"[^>]*>[\s\S]*?<\/p>/,
      )?.[0];
    const scoreParagraph =
      html.match(
        /<p\b[^>]*class="mt-3 text-3xl font-semibold tracking-tight"[^>]*>[\s\S]*?<\/p>/,
      )?.[0];

    expect(longNamesResult.sportName).toHaveLength(120);
    expect(longNamesResult.competitionName).toHaveLength(120);
    expect(detailsParagraph).toContain(longNamesResult.sportName);
    expect(detailsParagraph).toContain(longNamesResult.competitionName);
    expect(detailsParagraph).toContain(longNamesResult.campusLabel);
    expect(scoreParagraph).toContain("<span aria-hidden=\"true\">2 – 1</span>");
    expect(html).toContain("Revision 2 · Corrected");
    expect(html).toContain(
      'href="/sports/results/' + longNamesResult.resultId + '/history?tenant=tenant-a"',
    );
  });

  it("wraps a 120-character unbroken university label on Results and correction history", () => {
    const tenantDisplayName = "U".repeat(120);
    const tenantTimezone = "Pacific/Kiritimati";
    const resultsHtml = renderToStaticMarkup(
      <StudentResultsPage
        tenantSlug="tenant-a"
        tenantDisplayName={tenantDisplayName}
        tenantTimezone={tenantTimezone}
        items={[result]}
      />,
    );
    const resultsUniversityLabel = resultsHtml.match(
      /<p\b[^>]*class="mt-2 text-sm text-slate-600 wrap-anywhere"[^>]*>[\s\S]*?<\/p>/,
    )?.[0];

    expect(tenantDisplayName).toHaveLength(120);
    if (resultsUniversityLabel === undefined) {
      throw new Error("Wrapping Results university label paragraph was not rendered.");
    }
    expect(resultsUniversityLabel).toContain("University: " + tenantDisplayName);
    expect(resultsUniversityLabel).toContain("Times shown in " + tenantTimezone);
    expect(resultsHtml).toContain('href="/?tenant=tenant-a"');
    expect(resultsHtml).toContain('href="/sports/fixtures?tenant=tenant-a"');
    expect(resultsHtml).toContain('href="/sports/results?tenant=tenant-a"');
    expect(
      resultsHtml,
    ).toContain('href="/sports/results/' + result.resultId + '/history?tenant=tenant-a"');
    expect(resultsHtml).toContain("2 – 1");
    expect(resultsHtml).toContain("Revision 2 · Corrected");

    const historyHtml = renderToStaticMarkup(
      <StudentResultHistoryPage
        tenantSlug="tenant-a"
        tenantDisplayName={tenantDisplayName}
        tenantTimezone={tenantTimezone}
        resultId={result.resultId}
        resultLabel="Published Result correction history"
        history={[
          {
            revisionNumber: 1,
            homeScore: 2,
            awayScore: 1,
            correctionReason: null,
            createdAt: resultDate,
          },
        ]}
        hasEarlier={false}
        hasLatest={true}
      />,
    );
    const historyUniversityLabel = historyHtml.match(
      /<p\b[^>]*class="mt-2 text-sm text-slate-600 wrap-anywhere"[^>]*>[\s\S]*?<\/p>/,
    )?.[0];

    if (historyUniversityLabel === undefined) {
      throw new Error("Wrapping correction history university label paragraph was not rendered.");
    }
    expect(historyUniversityLabel).toContain("University: " + tenantDisplayName);
    expect(historyUniversityLabel).toContain("Times shown in " + tenantTimezone);
    expect(historyHtml.match(/<a\b[^>]*>Switch university<\/a>/)?.[0]).toContain('href="/select-university"');
    expect(historyHtml?.match(/<button\b[^>]*>Sign out<\/button>/g)).toHaveLength(1);
    expect(historyHtml).toContain('href="/?tenant=tenant-a"');
    expect(historyHtml).toContain('href="/sports/fixtures?tenant=tenant-a"');
    expect(historyHtml).toContain('href="/sports/results?tenant=tenant-a"');
    expect(
      historyHtml,
    ).toContain('href="/sports/results/' + result.resultId + '/history?tenant=tenant-a"');
    expect(historyHtml).toContain("Revision 1 · Home 2, away 1");
  });

  it("shows the current correction date in the university timezone without changing fixture time", () => {
    const tenantTimezone = "Pacific/Kiritimati";
    const correctionDescriptionId = `result-correction-${result.resultId}`;
    const correctionTenantDate = correctionDate.toLocaleDateString("en-GB", {
      timeZone: tenantTimezone,
      dateStyle: "medium",
    });
    const fixtureTenantDate =
      createStudentSportsDateTimeFormatter(tenantTimezone).format(resultDate);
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
    const correctionDescription = html.match(
      new RegExp(
        `<p\\b(?=[^>]*\\bid="${correctionDescriptionId}")[^>]*>[\\s\\S]*?<\\/p>`,
      ),
    )?.[0];
    expect(correctionDescription).toContain("Revision 2 · Corrected");
    expect(correctionDescription).toContain(
      `<time dateTime="${correctionDate.toISOString()}">${correctionTenantDate}</time>`,
    );
    const historyLink = html.match(
      /<a\b[^>]*>View correction history<\/a>/,
    )?.[0];
    expect(historyLink).toContain(
      `aria-describedby="${correctionDescriptionId}"`,
    );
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

    const correctionDescriptionId = `result-correction-${initialResult.resultId}`;
    expect(html).not.toContain("Corrected");
    expect(html).not.toContain(correctionDate.toISOString());
    expect(html).not.toContain(`id="${correctionDescriptionId}"`);
    const historyLink = html.match(
      /<a\b[^>]*>View correction history<\/a>/,
    )?.[0];
    expect(historyLink).toBeDefined();
    expect(historyLink).not.toContain("aria-describedby=");
    expectMatchupSeparators(html, 1);
    expect(html).toContain(`dateTime="${resultDate.toISOString()}"`);
  });

  it("keys the filter form by its Results view and keeps outgoing cursors out of the key", () => {
    const pageProps = {
      tenantSlug: "campus-a",
      tenantDisplayName: "Campus A",
      tenantTimezone: "Africa/Nairobi",
      items: [],
      selectedSport: "Football",
      selectedCompetition: "Campus League",
      selectedTeam: "Campus United",
    };
    const incomingCursorA = "00000000-0000-4000-8000-000000000051.2";
    const incomingCursorB = "00000000-0000-4000-8000-000000000052.3";
    const outgoingCursorA = "00000000-0000-4000-8000-000000000061.4";
    const outgoingCursorB = "00000000-0000-4000-8000-000000000062.5";

    const latestKey = requireGetFilterForm(
      StudentResultsPage(pageProps),
    ).key;
    const firstContinuationKey = requireGetFilterForm(
      StudentResultsPage({
        ...pageProps,
        returnCursor: incomingCursorA,
        hasLatest: true,
        nextCursor: outgoingCursorA,
      }),
    ).key;
    const secondContinuationKey = requireGetFilterForm(
      StudentResultsPage({
        ...pageProps,
        returnCursor: incomingCursorB,
        hasLatest: true,
      }),
    ).key;
    const changedFilterKey = requireGetFilterForm(
      StudentResultsPage({ ...pageProps, selectedSport: "Hockey" }),
    ).key;
    const sameContinuationDifferentOutgoingCursorKey = requireGetFilterForm(
      StudentResultsPage({
        ...pageProps,
        returnCursor: incomingCursorA,
        hasLatest: true,
        nextCursor: outgoingCursorB,
      }),
    ).key;

    expect(latestKey).not.toBeNull();
    expect(firstContinuationKey).not.toBeNull();
    expect(secondContinuationKey).not.toBeNull();
    expect(
      new Set([latestKey, firstContinuationKey, secondContinuationKey]).size,
    ).toBe(3);
    expect(changedFilterKey).not.toBe(latestKey);
    expect(sameContinuationDifferentOutgoingCursorKey).toBe(
      firstContinuationKey,
    );
  });

  it("shows a bounded Next page link with the active normalized filters", () => {
    const pageItems = Array.from({ length: 50 }, (_, index) => ({
      ...result,
      resultId: `00000000-0000-4000-8000-${String(index + 100).padStart(12, "0")}`,
    }));
    const boundaryId = pageItems[49]!.resultId;
    const cursor = `${boundaryId}.8`;
    const html = renderToStaticMarkup(
      <StudentResultsPage
        tenantSlug="campus-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        items={pageItems}
        selectedSport=" Football "
        selectedCompetition=" Campus League "
        selectedTeam=" North Campus "
        nextCursor={cursor}
      />,
    );

    expect(html.match(/<article\b/g)).toHaveLength(50);
    expect(html).toContain('aria-label="Results pages"');
    expect(html).toContain(
      `href="/sports/results?tenant=campus-a&amp;sport=Football&amp;competition=Campus+League&amp;team=North+Campus&amp;cursor=${cursor}">Next page</a>`,
    );
    expect(html).not.toContain(">Latest results</a>");
    expect(html).toMatch(
      /<a href="\/sports\/results\?tenant=campus-a" class="[^"]+">Clear filters<\/a>/,
    );
    expect(html).not.toContain('name="cursor"');
  });

  it("offers Latest results on a terminal continuation page and preserves correction history", () => {
    const html = renderToStaticMarkup(
      <StudentResultsPage
        tenantSlug="campus-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        items={[result]}
        selectedSport="Football"
        selectedCompetition="Campus League"
        selectedTeam="Campus United"
        hasLatest={true}
      />,
    );

    expect(html).toContain(
      'href="/sports/results?tenant=campus-a&amp;sport=Football&amp;competition=Campus+League&amp;team=Campus+United">Latest results</a>',
    );
    const latestResultsLink = html.match(/<a\b([^>]*)>Latest results<\/a>/);
    expect(latestResultsLink).toBeTruthy();
    expect(latestResultsLink?.[1]).not.toMatch(/\baria-describedby=/);
    expect(html).not.toContain(">Next page</a>");
    expect(html).toContain(
      `href="/sports/results/${result.resultId}/history?tenant=campus-a&amp;sport=Football&amp;competition=Campus+League&amp;team=Campus+United">View correction history</a>`,
    );
  });

  it("renders only generic recovery copy and Latest results for an invalid page", () => {
    const html = renderToStaticMarkup(
      <StudentResultsPage
        tenantSlug="campus-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        items={[]}
        selectedSport="Football"
        selectedCompetition="Campus League"
        selectedTeam="Campus United"
        hasLatest={true}
        invalidPage={true}
      />,
    );

    expect(html).toContain(
      "This results page is unavailable. Return to the latest results.",
    );
    const unavailableStatus = (html.match(/<p\b[^>]*>[\s\S]*?<\/p>/g) ?? []).find(
      (paragraph) => paragraph.includes('id="results-page-error"'),
    );
    expect(unavailableStatus).toContain('role="status"');
    expect(unavailableStatus).toContain(
      "This results page is unavailable. Return to the latest results.",
    );
    const latestResultsLink = html.match(/<a\b([^>]*)>Latest results<\/a>/);
    const latestResultsAttributes = latestResultsLink?.[1] ?? "";
    expect(latestResultsAttributes.match(/\bhref="([^"]*)"/)?.[1]).toBe(
      "/sports/results?tenant=campus-a&amp;sport=Football&amp;competition=Campus+League&amp;team=Campus+United",
    );
    expect(
      latestResultsAttributes.match(/\baria-describedby="([^"]*)"/)?.[1],
    ).toBe("results-page-error");
    const latestResultsClasses =
      latestResultsAttributes.match(/\bclass="([^"]*)"/)?.[1].split(/\s+/) ?? [];
    expect(latestResultsClasses).toContain("min-h-11");
    expect(latestResultsClasses).toContain("min-w-11");
    expect(latestResultsClasses).toContain("focus-visible:outline-2");
    expect(latestResultsClasses).toContain("focus-visible:outline-offset-4");
    expect(latestResultsClasses).toContain("focus-visible:outline-slate-950");
    expect(html).not.toContain('<article');
    expect(html).not.toContain(result.resultId);
    expect(html).not.toContain('aria-label="Published Result list"');
    expectNoNamedCardList(html, "Published Result list");
    for (const field of ["sport", "competition", "team"]) {
      const input = (html.match(/<input\b[^>]*>/g) ?? []).find((element) =>
        element.includes('name="' + field + '"'),
      );
      expect(input).toContain('aria-describedby="results-filter-help"');
    }
  });

  it("renders reasoned correction history in the selected university timezone", () => {
    const historyDate = new Date("2026-06-01T15:00:00.000Z");
    const tenantTimezone = timezoneDifferentFromHost(historyDate);
    const tenantDate =
      createStudentSportsDateTimeFormatter(tenantTimezone).format(historyDate);
    const correctionReason =
      "Home tally: 2\nAway tally: 1\r\n  Confirmed by <table> & referee.";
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
        correctionReason,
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
    expect(html).toContain("Revision 1 · Home 1, away 0");
    expect(html).toContain("Revision 2 · Home 2, away 1");
    const reasonParagraphs =
      html.match(/<p\b[^>]*>Reason:[\s\S]*?<\/p>/g) ?? [];
    expect(reasonParagraphs).toHaveLength(1);
    const reasonParagraph = reasonParagraphs[0]!;
    const reasonParagraphClasses =
      reasonParagraph.match(/<p\b[^>]*\bclass="([^"]+)"/)?.[1].split(/\s+/) ?? [];
    expect(reasonParagraphClasses).toContain("whitespace-pre-wrap");
    expect(reasonParagraphClasses).toContain("wrap-anywhere");
    expect(reasonParagraph).toContain(
      "Reason: Home tally: 2\nAway tally: 1\r\n  Confirmed by &lt;table&gt; &amp; referee.",
    );
    expect(html).toContain(tenantDate);
    expect(html).toContain("href=\"/?tenant=tenant-a\"");
    expect(html).toContain("href=\"/sports/fixtures?tenant=tenant-a\"");
    expect(html).toContain("href=\"/sports/results?tenant=tenant-a\"");
    expect(html).not.toContain('aria-current="page"');
    expect(html).toContain("aria-label=\"Result revisions\"");
    expect(html).toMatch(/<ol\b(?=[^>]*\brole="list")(?=[^>]*\baria-label="Result revisions")[^>]*>/);
  });

  it("distinguishes correction history timestamps across a repeated university hour", () => {
    const html = renderToStaticMarkup(
      <StudentResultHistoryPage
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone="America/New_York"
        resultId="00000000-0000-4000-8000-000000000011"
        resultLabel="Published Result correction history"
        history={[
          {
            revisionNumber: 1,
            homeScore: 1,
            awayScore: 0,
            correctionReason: null,
            createdAt: new Date("2026-11-01T05:30:00.000Z"),
          },
          {
            revisionNumber: 2,
            homeScore: 2,
            awayScore: 1,
            correctionReason: "The referee confirmed the corrected score.",
            createdAt: new Date("2026-11-01T06:30:00.000Z"),
          },
        ]}
        hasEarlier={false}
        hasLatest={false}
      />,
    );
    const revisionTimes = Array.from(
      html.matchAll(
        /<time\b[^>]*dateTime="([^"]+)"[^>]*>([^<]+)<\/time>/g,
      ),
      ([, dateTime, visibleText]) => ({ dateTime, visibleText }),
    );

    expect(revisionTimes).toEqual([
      {
        dateTime: "2026-11-01T05:30:00.000Z",
        visibleText: "1 Nov 2026, 01:30 GMT-4",
      },
      {
        dateTime: "2026-11-01T06:30:00.000Z",
        visibleText: "1 Nov 2026, 01:30 GMT-5",
      },
    ]);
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
    const latestRevisionsLink = html.match(/<a\b([^>]*)>Latest revisions<\/a>/);
    expect(latestRevisionsLink).toBeTruthy();
    expect(latestRevisionsLink?.[1]).not.toMatch(/\baria-describedby=/);
    expect(html).toContain(">Earlier revisions</a>");
    expect(html).toContain('aria-label="Correction history pages"');
    expect((html.match(/min-h-11 min-w-11/g) ?? []).length).toBe(7);
    expect(html).toContain("focus-visible:outline-2");
    expect(html).toContain("Revision 48 · Home 48, away 49");
    expect(html).toContain("Revision 49 · Home 49, away 50");
  });

  it("provides a Latest revisions recovery link for an empty valid boundary", () => {
    const html = renderToStaticMarkup(
      <StudentResultHistoryPage
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        resultId="00000000-0000-4000-8000-000000000011"
        resultLabel="Published Result correction history"
        returnFilters={{
          sport: "Track & Field / 100?",
          competition: "Campus League",
          team: "Campus United",
        }}
        returnCursor="00000000-0000-4000-8000-000000000021.4"
        history={[]}
        hasEarlier={false}
        hasLatest={true}
      />,
    );

    expect(html).toContain("No earlier revisions are available before this revision.");
    const recoveryStatus = (html.match(/<p\b[^>]*>[\s\S]*?<\/p>/g) ?? []).find(
      (paragraph) => paragraph.includes('id="result-history-recovery-message"'),
    );
    expect(recoveryStatus).toContain('role="status"');
    expect(recoveryStatus).toContain(
      "No earlier revisions are available before this revision.",
    );
    expect(html).not.toContain('aria-label="Result revisions"');
    const latestRevisionsLink = html.match(/<a\b([^>]*)>Latest revisions<\/a>/);
    const latestRevisionsAttributes = latestRevisionsLink?.[1] ?? "";
    expect(latestRevisionsAttributes.match(/\bhref="([^"]*)"/)?.[1]).toBe(
      "/sports/results/00000000-0000-4000-8000-000000000011/history?tenant=tenant-a&amp;sport=Track+%26+Field+%2F+100%3F&amp;competition=Campus+League&amp;team=Campus+United&amp;fromCursor=00000000-0000-4000-8000-000000000021.4",
    );
    expect(
      latestRevisionsAttributes.match(/\baria-describedby="([^"]*)"/)?.[1],
    ).toBe("result-history-recovery-message");
    const latestRevisionsClasses =
      latestRevisionsAttributes.match(/\bclass="([^"]*)"/)?.[1].split(/\s+/) ?? [];
    expect(latestRevisionsClasses).toContain("min-h-11");
    expect(latestRevisionsClasses).toContain("min-w-11");
    expect(latestRevisionsClasses).toContain("focus-visible:outline-2");
    expect(latestRevisionsClasses).toContain("focus-visible:outline-offset-4");
    expect(latestRevisionsClasses).toContain("focus-visible:outline-slate-950");
    expect(latestRevisionsAttributes).not.toContain("before=");
    expect(html).toContain('aria-label="Correction history pages"');
  });

  it("omits the Result revisions list for an empty first page", () => {
    const html = renderToStaticMarkup(
      <StudentResultHistoryPage
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        resultId="00000000-0000-4000-8000-000000000011"
        resultLabel="Published Result correction history"
        history={[]}
        hasEarlier={false}
        hasLatest={false}
      />,
    );

    expect(html).toContain("No revisions are available for this published result.");
    expect(html).not.toContain('aria-label="Result revisions"');
    expect(html).not.toContain('id="result-history-recovery-message"');
    expect(html).not.toContain(">Latest revisions</a>");
  });
});

describe("scheduled fixtures from a published result",()=>{
  it("links each displayed team to its exact same university, sport, competition and scheduled fixture filter",()=>{
    const html=renderToStaticMarkup(<StudentResultsPage tenantSlug="tenant-a" tenantDisplayName="Fictional University" tenantTimezone="Africa/Kampala" items={[{...result,competitionName:"Cup & League",homeTeamName:"United + Lions"}]} />);
    expect(html).toContain('href="/sports/fixtures?tenant=tenant-a&amp;sport=Football&amp;competition=Cup+%26+League&amp;team=United+%2B+Lions&amp;state=scheduled"');
    expect(html).toContain('href="/sports/fixtures?tenant=tenant-a&amp;sport=Football&amp;competition=Cup+%26+League&amp;team=Rivals&amp;state=scheduled"');
    expect(html).toContain('aria-label="Scheduled fixtures for United + Lions"');
    expect(html).toContain('aria-label="Scheduled fixtures for Rivals"');
  });
  it("does not show team fixture links for an unavailable/empty result collection",()=>{
    for(const opts of [{items:[]},{items:[result],invalidRequest:true},{items:[result],invalidPage:true}]){
      const html=renderToStaticMarkup(<StudentResultsPage tenantSlug="tenant-a" tenantDisplayName="Fictional University" tenantTimezone="Africa/Kampala" {...opts} />);
      expect(html).not.toContain("Scheduled fixtures for");
    }
  });
});

it("shows exact team-link focus, score comparison and preserves the ID through page/history navigation",()=>{
  const homeTeamId="00000000-0000-4000-8000-000000000021",awayTeamId="00000000-0000-4000-8000-000000000022";
  const row={...result,homeTeamId,awayTeamId,homeScore:2,awayScore:1};
  const props={tenantSlug:"campus-a",tenantDisplayName:"Campus A",tenantTimezone:"Africa/Kampala",items:[row]};
  const general=renderToStaticMarkup(<StudentResultsPage {...props}/>);
  expect(general).toContain("teamId="+homeTeamId);expect(general).toContain("teamId="+awayTeamId);
  expect(general).not.toContain("Team results: Campus United");
  const selected=renderToStaticMarkup(<StudentResultsPage {...props} selectedTeamId={homeTeamId} nextCursor={row.resultId+".1"}/>);
  expect(selected).toContain("Team results: Campus United");expect(selected).toContain("Not official standings or tournament points.");
  expect(selected).toContain('name="teamId" value="'+homeTeamId+'"');expect(selected).toContain("Higher score");
  expect(selected).toContain("teamId="+homeTeamId+"&amp;cursor=");
  expect(selected).toContain("/history?tenant=campus-a&amp;teamId="+homeTeamId);
  expect(renderToStaticMarkup(<StudentResultsPage {...props} selectedTeamId={awayTeamId} invalidPage/>)).not.toContain("Team results: Rivals");
  const wrong=renderToStaticMarkup(<StudentResultsPage {...props} items={[]} selectedTeamId={awayTeamId}/>);
  expect(wrong).not.toContain("Team results: Rivals");
});
