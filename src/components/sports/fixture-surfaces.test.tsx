import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/actions", () => ({ signOutAction: vi.fn() }));

import { StudentFixturesPage } from "./fixture-surfaces";

const date = new Date("2026-09-10T12:00:00.000Z");
const item = (
  state: "scheduled" | "postponed" | "cancelled" | "completed" | "abandoned",
  startsAt = date,
  fixtureId: string = state,
) => ({
  fixture: {
    id: fixtureId,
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

function renderedFilterSuggestions(html: string, name: "sport" | "competition" | "team") {
  const datalist = html.match(
    new RegExp(`<datalist id="fixtures-${name}-options">([\\s\\S]*?)</datalist>`),
  );
  return datalist?.[1].match(/<option\b[^>]*>.*?<\/option>/g);
}

function renderedFilterInput(html: string, name: "sport" | "competition" | "team") {
  return html.match(new RegExp(`<input\\b(?=[^>]*\\bname="${name}")[^>]*>`))?.[0];
}

function expectNoFilterErrorReferences(html: string): void {
  expect(html).not.toContain('id="fixtures-filter-error"');
  expect(html).not.toContain("fixtures-filter-error");
}

function findElementWithText(
  node: ReactNode,
  text: string,
): ReactElement<{ children?: ReactNode; href?: string; className?: string }> | undefined {
  for (const child of Children.toArray(node)) {
    if (
      !isValidElement<{
        children?: ReactNode;
        href?: string;
        className?: string;
      }>(child)
    ) {
      continue;
    }
    if (child.props.children === text) {
      return child;
    }
    const nested = findElementWithText(child.props.children, text);
    if (nested) {
      return nested;
    }
  }
  return undefined;
}

function findElementWithType(
  node: ReactNode,
  type: string,
): ReactElement<{ children?: ReactNode; method?: string }> | undefined {
  for (const child of Children.toArray(node)) {
    if (
      !isValidElement<{ children?: ReactNode; method?: string }>(child)
    ) {
      continue;
    }
    if (child.type === type) {
      return child;
    }
    const nested = findElementWithType(child.props.children, type);
    if (nested) {
      return nested;
    }
  }
  return undefined;
}

function fixtureFilterFormKey(
  props: Parameters<typeof StudentFixturesPage>[0],
): string | null {
  const form = findElementWithType(StudentFixturesPage(props), "form");
  if (!form) {
    throw new Error("Fixtures filter form was not rendered.");
  }
  expect(form.props.method).toBe("get");
  return form.key;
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

describe("Student Fixture surface", () => {
  it("preserves multiline fixture notes and omits notes without a reason", () => {
    const note = "Pitch closed.\nUse Gate A.\r\n  Bring <ID> & your pass.";
    const postponedFixture = item("postponed");
    const html = renderToStaticMarkup(
      <StudentFixturesPage
        items={[
          {
            ...postponedFixture,
            fixture: { ...postponedFixture.fixture, reason: note },
          },
          item("scheduled"),
        ]}
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
      />,
    );
    const noteParagraphs = html.match(/<p\b[^>]*>Note:/g) ?? [];
    const noteParagraph = html.match(/<p class="mt-2 text-sm text-slate-700 whitespace-pre-wrap wrap-anywhere">[\s\S]*?<\/p>/)?.[0];

    expect(noteParagraphs).toHaveLength(1);
    expect(noteParagraph).toBe(
      "<p class=\"mt-2 text-sm text-slate-700 whitespace-pre-wrap wrap-anywhere\">Note: Pitch closed.\nUse Gate A.\r\n  Bring &lt;ID&gt; &amp; your pass.</p>",
    );
    expect(noteParagraph).toContain("whitespace-pre-wrap");
    expect(noteParagraph).toContain("wrap-anywhere");
    expect(html).not.toContain("Note: null");
  });

  it("preserves multiline venue directions on Fixture cards", () => {
    const venue = "Main pitch\nGate B\r\n  Ask at <Desk A> & show your pass.";
    const scheduledFixture = item("scheduled");
    const html = renderToStaticMarkup(
      <StudentFixturesPage
        items={[
          {
            ...scheduledFixture,
            fixture: { ...scheduledFixture.fixture, venue },
          },
        ]}
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
      />,
    );
    const dateAndVenueParagraph = html.match(
      /<p class="mt-2 text-sm text-slate-700 wrap-anywhere">[\s\S]*?<\/p>/,
    )?.[0];

    expect(dateAndVenueParagraph).toContain("wrap-anywhere");
    expect(dateAndVenueParagraph).toContain(
      '<time dateTime="' + date.toISOString() + '">',
    );
    expect(dateAndVenueParagraph).toContain(" · ");
    expect(dateAndVenueParagraph).toContain(
      "<span class=\"whitespace-pre-wrap\">Main pitch\nGate B\r\n  Ask at &lt;Desk A&gt; &amp; show your pass.</span>",
    );
  });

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
    expect(html).toContain('aria-label="Student navigation"');
    expect(html.match(/<a\b(?=[^>]*aria-current="page")[^>]*>Fixtures<\/a>/)).not.toBeNull();
    expect(html.match(/<a\b[^>]*>Switch university<\/a>/)?.[0]).toContain('href="/select-university"');
    expect(html?.match(/<button\b[^>]*>Sign out<\/button>/g)).toHaveLength(1);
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
    const statusSelect = html.match(/<select\b[^>]*name="state"[^>]*>/)?.[0];
    expect(statusSelect).toContain("px-[6px] py-2 sm:p-2");
    const filterForm = html.match(/<form\b[^>]*method="get"[^>]*>/)?.[0];
    expect(filterForm).toContain("p-[10px]");
    expect(filterForm).toContain("sm:p-5");
    expect(html).toMatch(/Fixture status<select\b[^>]*name="state"[^>]*aria-describedby="fixtures-filter-help"/);
    for (const state of ["scheduled", "postponed", "cancelled", "completed", "abandoned"]) {
      expect(html).toContain(`<option value="${state}">${state[0].toUpperCase() + state.slice(1)}</option>`);
    }
    expect(html).toContain("Apply filters");
    expect(html).toContain("Clear filters");
    expect(html).toContain(
      "Enter full names of up to 120 characters and match their capitalization. You can use a suggestion or type a name. Leave a field blank to skip that filter.",
    );
    expect(html).toContain("aria-label=\"Fixture list\"");
    expectNamedCardList(html, "Fixture list", 5);
    expect(html).toContain("href=\"/sports/results?tenant=tenant-a\"");
    expect(html).toContain("name=\"tenant\" value=\"tenant-a\"");
    expect(html).not.toContain("Match results and reminder notifications are not part of this release.");
    expect(html).toContain("Follow and reminder notifications are not part of this release.");
    expect(html).not.toContain("Follow team");
    expect(html).not.toContain("Score");
    expectNoFilterErrorReferences(html);
    expect(html).not.toContain("Fixture status filter:");
    for (const [name, placeholder] of [
      ["sport", "All sports"],
      ["competition", "All competitions"],
      ["team", "All teams"],
    ] as const) {
      const input = renderedFilterInput(html, name);
      expect(input).toContain('type="text"');
      expect(input).toContain(`list="fixtures-${name}-options"`);
      expect(input).toMatch(/maxlength="120"/i);
      expect(input).toContain(`placeholder="${placeholder}"`);
      const classNames = input?.match(/\bclass="([^"]*)"/)?.[1]?.split(/\s+/) ?? [];
      expect(classNames).toContain("placeholder:text-slate-600");
      expect(classNames).toContain("px-[6px]");
      expect(classNames).toContain("py-2");
      expect(classNames).toContain("sm:p-2");
      expect(input).toMatch(/\bautoCapitalize="none"/i);
      expect(input).toMatch(/\bautoCorrect="off"/i);
      expect(input).toMatch(/\bspellCheck="false"/i);
    }

    const emptyHtml = renderToStaticMarkup(
      <StudentFixturesPage
        items={[]}
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
      />,
    );
    expect(emptyHtml).toContain("No fixtures are available right now.");
    expect(emptyHtml).not.toContain("No fixtures match these filters.");
    expect(emptyHtml).not.toContain("Fixture status filter:");
    expectNoNamedCardList(emptyHtml, "Fixture list");
    expect(emptyHtml).toContain(">Clear filters</a>");
    expect(emptyHtml).toContain('href="/sports/results?tenant=tenant-a"');
    expectNoFilterErrorReferences(emptyHtml);
  });

  it("keeps all active filters selected when no fixtures match", () => {
    const html = renderToStaticMarkup(
      <StudentFixturesPage
        items={[]}
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        selectedSport="eSports"
        selectedCompetition="Cup & Shield"
        selectedTeam="Rivals"
      />,
    );

    expect(html).toContain("No fixtures match these filters.");
    expectNoNamedCardList(html, "Fixture list");
    expect(renderedFilterInput(html, "sport")).toContain('value="eSports"');
    expect(renderedFilterInput(html, "sport")).toContain('placeholder="All sports"');
    expect(renderedFilterSuggestions(html, "sport")).toEqual([
      '<option value="eSports">eSports</option>',
    ]);
    expect(renderedFilterInput(html, "competition")).toContain(
      'value="Cup &amp; Shield"',
    );
    expect(renderedFilterSuggestions(html, "competition")).toEqual([
      '<option value="Cup &amp; Shield">Cup &amp; Shield</option>',
    ]);
    expect(renderedFilterInput(html, "team")).toContain('value="Rivals"');
    expect(renderedFilterSuggestions(html, "team")).toEqual([
      '<option value="Rivals">Rivals</option>',
    ]);
  });

  it("shows a valid applied status on an empty fixture list", () => {
    const html = renderToStaticMarkup(
      <StudentFixturesPage
        items={[]}
        tenantSlug="campus-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        selectedState="cancelled"
      />,
    );

    expect(html).toContain("Fixture status filter: Cancelled");
    expect(html).toMatch(/<select\b[^>]*name="state"[^>]*>[\s\S]*?<option value="cancelled" selected="">Cancelled<\/option>[\s\S]*?<\/select>/);
    expect(html).toContain("No fixtures match these filters.");
  });

  it("keeps filter-specific copy on an empty filtered continuation", () => {
    const html = renderToStaticMarkup(
      <StudentFixturesPage
        items={[]}
        tenantSlug="campus-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        selectedSport="Football"
        continuationPage
      />,
    );

    expect(html).toMatch(
      /<p\b(?=[^>]*\bid="fixtures-empty-continuation")(?=[^>]*\brole="status")[^>]*>No more fixtures match these filters\.<\/p>/,
    );
    expect(html).not.toContain("No more fixtures are available.");
    const firstPageLink = html.match(
      /<a\b(?=[^>]*\baria-describedby="fixtures-empty-continuation")[^>]*>First page<\/a>/,
    )?.[0];
    expect(firstPageLink).toBeDefined();
  });

  it("shows an unfiltered empty-state message on a fixture continuation", () => {
    const html = renderToStaticMarkup(
      <StudentFixturesPage
        items={[]}
        tenantSlug="campus-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        continuationPage
      />,
    );

    expect(html).toMatch(
      /<p\b(?=[^>]*\bid="fixtures-empty-continuation")(?=[^>]*\brole="status")[^>]*>No more fixtures are available\.<\/p>/,
    );
    expect(html).not.toContain("No more fixtures match these filters.");
    const firstPageLink = html.match(
      /<a\b(?=[^>]*\baria-describedby="fixtures-empty-continuation")[^>]*>First page<\/a>/,
    )?.[0];
    expect(firstPageLink).toBeDefined();
    expectNoNamedCardList(html, "Fixture list");
  });

  it("shows invalid-filter recovery without fixture cards or pagination", () => {
    const html = renderToStaticMarkup(
      <StudentFixturesPage
        items={[item("scheduled", date, "PRIVATE_FIXTURE_CARD_CANARY")]}
        tenantSlug="campus-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        invalidRequest
        continuationPage
        nextCursor="PRIVATE_FIXTURE_CURSOR_CANARY"
      />,
    );

    expect(html).toContain(
      "These fixture filters are invalid. Clear filters to start again.",
    );
    expect(html).not.toContain("Fixture status filter:");
    expect(html).toMatch(
      /<p\b(?=[^>]*\bid="fixtures-filter-error")(?=[^>]*\brole="status")[^>]*>These fixture filters are invalid\. Clear filters to start again\.<\/p>/,
    );
    for (const name of ["sport", "competition", "team"] as const) {
      expect(renderedFilterInput(html, name)).toContain(
        'aria-describedby="fixtures-filter-error fixtures-filter-help"',
      );
    }
    const clearFiltersLink = html.match(
      /<a\b(?=[^>]*href="\/sports\/fixtures\?tenant=campus-a")[^>]*>Clear filters<\/a>/,
    )?.[0];
    expect(clearFiltersLink).toContain(
      'aria-describedby="fixtures-filter-error"',
    );
    expect(renderedFilterInput(html, "sport")).toContain('value=""');
    expect(renderedFilterInput(html, "sport")).toContain('placeholder="All sports"');
    expect(renderedFilterInput(html, "competition")).toContain('value=""');
    expect(renderedFilterInput(html, "competition")).toContain(
      'placeholder="All competitions"',
    );
    expect(renderedFilterInput(html, "team")).toContain('value=""');
    expect(renderedFilterInput(html, "team")).toContain('placeholder="All teams"');
    expect(html).toMatch(
      /<a\b[^>]*href="\/sports\/fixtures\?tenant=campus-a"[^>]*>Clear filters<\/a>/,
    );
    expect(html).not.toContain("No fixtures match these filters.");
    expectNoNamedCardList(html, "Fixture list");
    expect(html).not.toContain("Fixture pages");
    expect(html).not.toContain("First page");
    expect(html).not.toContain("Next page");
    expect(html).not.toContain("<article");
    expect(html).not.toContain("PRIVATE_FIXTURE_CARD_CANARY");
    expect(html).not.toContain("PRIVATE_FIXTURE_CURSOR_CANARY");
  });

  it("allows long sport and competition names to wrap within the fixture surface", () => {
    const sportName = "S".repeat(120);
    const competitionName = "C".repeat(120);
    const html = renderToStaticMarkup(
      <StudentFixturesPage
        items={[{ ...item("scheduled"), sportName, competitionName }]}
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        selectedSport={sportName}
        selectedCompetition={competitionName}
      />,
    );

    for (const name of ["sport", "competition"] as const) {
      const labelText = name === "sport" ? "Sport" : "Competition";
      const labelClass = html.match(
        new RegExp("<label class=\"([^\"]*)\">" + labelText),
      )?.[1];
      const inputClass = renderedFilterInput(html, name)?.match(/\bclass="([^"]*)"/)?.[1];

      expect(labelClass?.split(/\s+/)).toContain("min-w-0");
      expect(inputClass?.split(/\s+/)).toContain("min-w-0");
      expect(renderedFilterInput(html, name)).toMatch(/maxlength="120"/i);
    }

    expect(renderedFilterInput(html, "sport")).toContain(`value="${sportName}"`);
    expect(renderedFilterSuggestions(html, "sport")).toEqual([
      `<option value="${sportName}">${sportName}</option>`,
    ]);
    expect(renderedFilterInput(html, "competition")).toContain(
      `value="${competitionName}"`,
    );
    expect(renderedFilterSuggestions(html, "competition")).toEqual([
      `<option value="${competitionName}">${competitionName}</option>`,
    ]);
    expect(html).toContain(
      "<p class=\"text-sm font-medium text-slate-600 wrap-anywhere\">" + sportName + " · " + competitionName + " · Main Campus</p>",
    );
  });

  it("wraps a 120-character unbroken university label and preserves tenant-scoped links", () => {
    const tenantDisplayName = "U".repeat(120);
    const tenantTimezone = "Pacific/Kiritimati";
    const html = renderToStaticMarkup(
      <StudentFixturesPage
        items={[item("scheduled")]}
        tenantSlug="tenant-a"
        tenantDisplayName={tenantDisplayName}
        tenantTimezone={tenantTimezone}
      />,
    );
    const universityLabelParagraph = html.match(
      /<p\b[^>]*class="mt-2 text-sm text-slate-600 wrap-anywhere"[^>]*>[\s\S]*?<\/p>/,
    )?.[0];

    expect(tenantDisplayName).toHaveLength(120);
    if (universityLabelParagraph === undefined) {
      throw new Error("Wrapping university label paragraph was not rendered.");
    }
    expect(universityLabelParagraph).toContain("University: " + tenantDisplayName);
    expect(universityLabelParagraph).toContain("Times shown in " + tenantTimezone);
    expect(html).toContain('href="/?tenant=tenant-a"');
    expect(html).toContain('href="/sports/results?tenant=tenant-a"');
    expect(html).toContain('href="/sports/fixtures?tenant=tenant-a"');
  });

  it("clears filters through a tenant-only native anchor and restores the All options", () => {
    const pageProps = {
      items: [item("scheduled")],
      tenantSlug: "tenant-a",
      tenantDisplayName: "Campus A",
      tenantTimezone: "Africa/Nairobi",
    };
    const tree = StudentFixturesPage(pageProps);
    const clearFilters = findElementWithText(tree, "Clear filters");

    expect(clearFilters?.type).toBe("a");
    expect(clearFilters?.props.href).toBe("/sports/fixtures?tenant=tenant-a");
    expect(clearFilters?.props.className).toBe(
      "inline-flex min-h-11 min-w-11 items-center text-sm font-semibold text-slate-900 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950",
    );

    const freshHtml = renderToStaticMarkup(<StudentFixturesPage {...pageProps} />);
    expect(renderedFilterInput(freshHtml, "sport")).toContain('value=""');
    expect(renderedFilterInput(freshHtml, "sport")).toContain('placeholder="All sports"');
    expect(renderedFilterSuggestions(freshHtml, "sport")).toEqual([
      '<option value="Football">Football</option>',
    ]);
    expect(renderedFilterInput(freshHtml, "competition")).toContain('value=""');
    expect(renderedFilterInput(freshHtml, "competition")).toContain(
      'placeholder="All competitions"',
    );
    expect(renderedFilterSuggestions(freshHtml, "competition")).toEqual([
      '<option value="Campus League">Campus League</option>',
    ]);
    expect(renderedFilterInput(freshHtml, "team")).toContain('value=""');
    expect(renderedFilterInput(freshHtml, "team")).toContain('placeholder="All teams"');
    expect(renderedFilterSuggestions(freshHtml, "team")).toEqual([
      '<option value="Campus United">Campus United</option>',
      '<option value="Rivals">Rivals</option>',
    ]);
    expect(freshHtml).toMatch(/<select\b[^>]*name="state"[^>]*>[\s\S]*?<option value="" selected="">All statuses<\/option>[\s\S]*?<\/select>/);
    expect(freshHtml).not.toContain('name="cursor"');
  });

  it("keeps an absent team selected and deduplicates fixture options", () => {
    const html = renderToStaticMarkup(
      <StudentFixturesPage
        items={[item("scheduled"), item("postponed")]}
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        selectedSport="Football"
        selectedCompetition="Campus League"
        selectedTeam="North Campus"
      />,
    );

    expect(renderedFilterInput(html, "sport")).toContain('value="Football"');
    expect(renderedFilterSuggestions(html, "sport")).toEqual([
      '<option value="Football">Football</option>',
    ]);
    expect(renderedFilterInput(html, "competition")).toContain(
      'value="Campus League"',
    );
    expect(renderedFilterSuggestions(html, "competition")).toEqual([
      '<option value="Campus League">Campus League</option>',
    ]);
    expect(renderedFilterInput(html, "team")).toContain('value="North Campus"');
    expect(renderedFilterSuggestions(html, "team")).toEqual([
      '<option value="Campus United">Campus United</option>',
      '<option value="North Campus">North Campus</option>',
      '<option value="Rivals">Rivals</option>',
    ]);
  });

  it("keeps later-page names editable when they are absent from first-page suggestions", () => {
    const firstPageItem = {
      ...item("scheduled"),
      homeTeamName: "North Campus",
      awayTeamName: "South Campus",
    };
    const html = renderToStaticMarkup(
      <StudentFixturesPage
        items={[firstPageItem]}
        tenantSlug="campus-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
      />,
    );

    for (const name of ["sport", "competition", "team"] as const) {
      expect(renderedFilterInput(html, name)).toContain('type="text"');
      expect(renderedFilterInput(html, name)).toContain(
        `list="fixtures-${name}-options"`,
      );
    }
    expect(renderedFilterSuggestions(html, "sport")).toEqual([
      '<option value="Football">Football</option>',
    ]);
    expect(renderedFilterSuggestions(html, "competition")).toEqual([
      '<option value="Campus League">Campus League</option>',
    ]);
    expect(renderedFilterSuggestions(html, "team")).toEqual([
      '<option value="North Campus">North Campus</option>',
      '<option value="South Campus">South Campus</option>',
    ]);
    expect(html).not.toContain("Rugby");
    expect(html).not.toContain("Regional Cup");
    expect(html).not.toContain("East Campus");
  });

  it("shows Next only after a displayable successor and retains all filters", () => {
    const fiftyItems = Array.from({ length: 50 }, (_, index) =>
      item("scheduled", date, `fixture-${index}`),
    );
    const firstPage = renderToStaticMarkup(
      <StudentFixturesPage
        items={fiftyItems}
        tenantSlug="campus-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        selectedSport="Football"
        selectedCompetition="Campus League"
        selectedTeam="North Campus"
        selectedState="scheduled"
      />,
    );
    expect(firstPage.match(/<article\b/g)).toHaveLength(50);
    expect(firstPage).not.toContain(">Next page</a>");

    const secondPage = renderToStaticMarkup(
      <StudentFixturesPage
        items={fiftyItems}
        tenantSlug="campus-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        selectedSport="Football"
        selectedCompetition="Campus League"
        selectedTeam="North Campus"
        selectedState="scheduled"
        continuationPage
        nextCursor="00000000-0000-4000-8000-000000000050.2"
      />,
    );
    expect(secondPage).toContain(
      'href="/sports/fixtures?tenant=campus-a&amp;sport=Football&amp;competition=Campus+League&amp;team=North+Campus&amp;state=scheduled&amp;cursor=00000000-0000-4000-8000-000000000050.2">Next page</a>',
    );
    expect(secondPage).toMatch(/<select\b[^>]*name="state"[^>]*>[\s\S]*?<option value="scheduled" selected="">Scheduled<\/option>[\s\S]*?<\/select>/);
    expect(secondPage).not.toContain('name="cursor"');
    expect(secondPage).not.toContain('id="fixtures-empty-continuation"');
  });

  it("keys the filter form to the current page and applied filters", () => {
    const pageProps = {
      items: [item("scheduled")],
      tenantSlug: "campus-a",
      tenantDisplayName: "Campus A",
      tenantTimezone: "Africa/Nairobi",
      selectedSport: "Football",
      selectedCompetition: "Campus League",
      selectedTeam: "North Campus",
      selectedState: "scheduled",
    };
    const firstPageKey = fixtureFilterFormKey(pageProps);
    const firstContinuationProps = {
      ...pageProps,
      continuationPage: true,
      currentCursor: "00000000-0000-4000-8000-000000000050.2",
      nextCursor: "00000000-0000-4000-8000-000000000100.3",
    };
    const firstContinuationKey = fixtureFilterFormKey(firstContinuationProps);
    const secondContinuationKey = fixtureFilterFormKey({
      ...pageProps,
      continuationPage: true,
      currentCursor: "00000000-0000-4000-8000-000000000100.3",
      nextCursor: "00000000-0000-4000-8000-000000000150.4",
    });
    const samePageWithDifferentSuccessorKey = fixtureFilterFormKey({
      ...firstContinuationProps,
      nextCursor: "00000000-0000-4000-8000-000000000125.3",
    });
    const changedFilterKey = fixtureFilterFormKey({
      ...firstContinuationProps,
      selectedSport: "Rugby",
    });

    expect(firstPageKey).not.toBe(firstContinuationKey);
    expect(firstPageKey).not.toBe(secondContinuationKey);
    expect(firstContinuationKey).not.toBe(secondContinuationKey);
    expect(samePageWithDifferentSuccessorKey).toBe(firstContinuationKey);
    expect(changedFilterKey).not.toBe(firstContinuationKey);
  });

  it("recovers from invalid boundaries without echoing them or showing fixture details", () => {
    const html = renderToStaticMarkup(
      <StudentFixturesPage
        items={[]}
        tenantSlug="campus-a"
        tenantDisplayName="Campus A"
        tenantTimezone="Africa/Nairobi"
        selectedSport="Football"
        selectedCompetition="Campus League"
        selectedTeam="North Campus"
        selectedState="scheduled"
        invalidCursor
        continuationPage
      />,
    );
    expect(html).toMatch(
      /<p\b(?=[^>]*id="fixtures-cursor-error")(?=[^>]*role="status")[^>]*>This fixture page is unavailable\. Return to the first page\.<\/p>/,
    );
    expectNoFilterErrorReferences(html);
    expect(html).toContain("This fixture page is unavailable. Return to the first page.");
    const firstPageLink = html.match(
      /<a\b(?=[^>]*aria-describedby="fixtures-cursor-error")[^>]*>First page<\/a>/,
    )?.[0];
    expect(firstPageLink).toBeDefined();
    expect(firstPageLink?.match(/\bhref="([^"]+)"/)?.[1]).toBe(
      "/sports/fixtures?tenant=campus-a&amp;sport=Football&amp;competition=Campus+League&amp;team=North+Campus&amp;state=scheduled",
    );
    const firstPageClasses = firstPageLink?.match(/\bclass="([^"]+)"/)?.[1]?.split(/\s+/) ?? [];
    expect(firstPageClasses).toContain("min-h-11");
    expect(firstPageClasses).toContain("min-w-11");
    expect(firstPageClasses).toContain("focus-visible:outline-2");
    expect(firstPageClasses).toContain("focus-visible:outline-offset-4");
    expect(firstPageClasses).toContain("focus-visible:outline-slate-950");
    expect(html).not.toContain("PRIVATE_");
    expect(html).not.toContain("Next page");
    expect(html).not.toContain("No fixtures match these filters.");
    expectNoNamedCardList(html, "Fixture list");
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
    const tenantDate = new Intl.DateTimeFormat("en-GB", {
      timeZone: tenantTimezone,
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZoneName: "shortOffset",
    }).format(fixtureDate);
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

  it("distinguishes repeated local times with their offsets and preserves UTC dateTime values", () => {
    const earlierFixture = new Date("2026-11-01T05:30:00.000Z");
    const laterFixture = new Date("2026-11-01T06:30:00.000Z");
    const html = renderToStaticMarkup(
      <StudentFixturesPage
        items={[
          item("scheduled", earlierFixture, "fall-back-earlier"),
          item("scheduled", laterFixture, "fall-back-later"),
        ]}
        tenantSlug="tenant-a"
        tenantDisplayName="Campus A"
        tenantTimezone="America/New_York"
      />,
    );
    const renderedTimes = [...html.matchAll(/<time dateTime="([^"]+)">([^<]+)<\/time>/g)].map(
      ([, dateTime, visibleText]) => [dateTime, visibleText],
    );

    expect(renderedTimes).toEqual([
      ["2026-11-01T05:30:00.000Z", "1 Nov 2026, 01:30 GMT-4"],
      ["2026-11-01T06:30:00.000Z", "1 Nov 2026, 01:30 GMT-5"],
    ]);
  });
});
