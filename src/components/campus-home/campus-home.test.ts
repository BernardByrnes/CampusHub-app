import {
  createElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const formStatusState = vi.hoisted(() => ({ pending: false }));

vi.mock("react-dom", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react-dom")>();
  return {
    ...actual,
    useFormStatus: vi.fn(() => ({
      pending: formStatusState.pending,
      data: null,
      method: null,
      action: null,
    })),
  };
});

vi.mock("@/server/auth/actions", () => ({
  signOutAction: vi.fn(),
}));
import type {
  CampusHomePublicationCard,
  CampusHomePublicationDetail,
} from "@/application/content/campus-home";
import { encodePublicationCursor } from "@/domain/content/publication-collection";
import { signOutAction } from "@/server/auth/actions";

import { CampusHomeErrorState, CampusHomeUnavailableState } from "./home-states";
import { CampusHomePage } from "./campus-home-page";
import { PublicationCard } from "./publication-card";
import { PublicationDetail } from "./publication-detail";
import { PublicationFeed } from "./publication-feed";

const publication: CampusHomePublicationCard = {
  id: "00000000-0000-4000-8000-000000000021",
  type: "notice",
  priority: "priority",
  title: "Registration notice",
  excerpt: "Registration closes on Friday.",
  authorOfficeLabel: "Registrar",
  publishedAt: new Date("2026-01-10T12:00:00.000Z"),
  publishedAtLabel: "10 Jan 2026, 15:00",
};

type FormElement = ReactElement<{
  action: unknown;
  children?: ReactNode;
}>;

function findForm(node: ReactNode): FormElement | undefined {
  if (!isValidElement(node)) {
    return undefined;
  }

  const props = node.props as { children?: ReactNode };
  if (node.type === "form") {
    return node as FormElement;
  }

  const children = Array.isArray(props.children) ? props.children : [props.children];
  for (const child of children) {
    const form = findForm(child);
    if (form) return form;
  }

  return undefined;
}

describe("Campus Home presentation", () => {
  beforeEach(() => {
    formStatusState.pending = false;
  });

  it("announces idle and pending sign-out on Campus Home, publication detail, denied Home, and resolved feed errors", () => {
    const deniedSurface = CampusHomeUnavailableState({ signOutAction });
    const feedFailureSurface = CampusHomeErrorState({
      feedFailureTenantSlug: "tenant-a",
      feedFailureSignOutAction: signOutAction,
    });
    const surfaces = [
      createElement(CampusHomePage, {
        tenantSlug: "tenant-a",
        tenantTimezone: "Africa/Nairobi",
        tenantDisplayName: "Campus A",
        items: [],
        nextCursor: null,
      }),
      createElement(PublicationDetail, {
        tenantSlug: "tenant-a",
        tenantTimezone: "Africa/Nairobi",
        tenantDisplayName: "Campus A",
        publication: { ...publication, body: "Full notice body." },
      }),
      deniedSurface,
      feedFailureSurface,
    ];

    expect(findForm(deniedSurface)?.props.action).toBe(signOutAction);
    expect(findForm(feedFailureSurface)?.props.action).toBe(signOutAction);

    for (const surface of surfaces) {
      const idleHtml = renderToStaticMarkup(surface);
      const idleButton = idleHtml.match(
        /<button\b(?=[^>]*\btype="submit")[^>]*>Sign out<\/button>/,
      )?.[0];
      expect(idleButton).toBeDefined();
      expect(idleButton).not.toMatch(/\sdisabled(?:\s|=|>)/);
      expect(idleButton).toContain("min-h-11");
      expect(idleButton).toContain("min-w-11");
      expect(idleButton).toContain("focus-visible:outline-2");
      expect(idleButton).toContain("focus-visible:outline-offset-4");
      expect(idleButton).toContain("focus-visible:outline-slate-950");
      expect([
        ...idleHtml.matchAll(/<p class="sr-only" role="status">([\s\S]*?)<\/p>/g),
      ].map(([, text]) => text ?? "")).toEqual([""]);
    }

    formStatusState.pending = true;
    for (const surface of surfaces) {
      const pendingHtml = renderToStaticMarkup(surface);
      const pendingButton = pendingHtml.match(
        /<button\b(?=[^>]*\btype="submit")[^>]*>Signing out…<\/button>/,
      )?.[0];
      expect(pendingButton).toBeDefined();
      expect(pendingButton).toMatch(/\sdisabled(?:\s|=|>)/);
      expect(pendingHtml).toMatch(
        /<p class="sr-only" role="status">Signing out…<\/p>/,
      );
    }
  });

  it("renders Notice and Priority semantics as an accessible linked card", () => {
    const html = renderToStaticMarkup(
      createElement(PublicationCard, {
        tenantSlug: "tenant-a",
        tenantTimezone: "Africa/Nairobi",
        publication,
      }),
    );

    expect(html).toContain("Notice");
    expect(html).toContain("Priority");
    expect(html).toContain("Registration notice");
    expect(html).toContain(
      `aria-labelledby="publication-title-${publication.id} publication-priority-${publication.id} publication-office-${publication.id} publication-time-${publication.id}"`,
    );
    expect(html).toContain(
      `id="publication-priority-${publication.id}" class="rounded-full bg-amber-100 px-2.5 py-1 text-amber-950">Priority</span>`,
    );
    expect(html).toContain(
      "href=\"/publications/00000000-0000-4000-8000-000000000021?tenant=tenant-a\"",
    );
    expect(html).toContain("<time");
  });

  it("describes standard Notice and News links by their visible publication types", () => {
    const noticePublication: CampusHomePublicationCard = {
      ...publication,
      id: "00000000-0000-4000-8000-000000000061",
      type: "notice",
      priority: "standard",
      title: "Registration update",
      authorOfficeLabel: "Registrar Office",
      publishedAt: new Date("2026-01-10T12:00:00.000Z"),
      publishedAtLabel: "10 Jan 2026, 15:00",
    };
    const newsPublication: CampusHomePublicationCard = {
      ...noticePublication,
      id: "00000000-0000-4000-8000-000000000062",
      type: "news",
    };
    const returnCursor = encodePublicationCursor({
      publishAt: new Date("2026-01-11T12:00:00.000Z"),
      id: "00000000-0000-4000-8000-000000000063",
    });
    if (returnCursor === null) {
      throw new Error("Synthetic publication cursor must encode.");
    }

    const html = renderToStaticMarkup(
      createElement(CampusHomePage, {
        tenantSlug: "trusted-campus",
        tenantTimezone: "Africa/Nairobi",
        tenantDisplayName: "Trusted Campus",
        items: [noticePublication, newsPublication],
        nextCursor: null,
        returnCursor,
      }),
    );
    const publicationLinks = [
      ...html.matchAll(
        /<a\b(?=[^>]*aria-labelledby="([^"]+)")(?=[^>]*aria-describedby="([^"]+)")(?=[^>]*href="([^"]+)")[^>]*>[\s\S]*?<\/a>/g,
      ),
    ];

    expect(publicationLinks).toHaveLength(2);
    for (const [item, expectedType] of [
      [noticePublication, "Notice"],
      [newsPublication, "News"],
    ] as const) {
      const expectedName = `publication-title-${item.id} publication-office-${item.id} publication-time-${item.id}`;
      const link = publicationLinks.find(
        ([, labelledBy]) => labelledBy === expectedName,
      );

      expect(link?.[2]).toBe(`publication-type-${item.id}`);
      expect(link?.[3]).toBe(
        `/publications/${item.id}?tenant=trusted-campus&amp;fromCursor=${encodeURIComponent(returnCursor)}`,
      );
      expect(html).toContain(
        `<span id="publication-type-${item.id}">${expectedType}</span>`,
      );
      expect(html).toContain(
        `<span id="publication-title-${item.id}">${item.title}</span>`,
      );
      expect(html).toContain(
        `<span class="wrap-anywhere" id="publication-office-${item.id}">${item.authorOfficeLabel}</span>`,
      );
      expect(html).toMatch(
        new RegExp(
          `<time\\b(?=[^>]*\\bid="publication-time-${item.id}")(?=[^>]*\\bdatetime="${item.publishedAt.toISOString()}")[^>]*>${item.publishedAtLabel} GMT\\+3</time>`,
          "i",
        ),
      );
    }
    expect(
      publicationLinks.map(([, labelledBy]) => labelledBy),
    ).toEqual([
      `publication-title-${noticePublication.id} publication-office-${noticePublication.id} publication-time-${noticePublication.id}`,
      `publication-title-${newsPublication.id} publication-office-${newsPublication.id} publication-time-${newsPublication.id}`,
    ]);
  });

  it("includes Priority in only the priority notice name when cards share their details", () => {
    const priorityPublication: CampusHomePublicationCard = {
      ...publication,
      id: "00000000-0000-4000-8000-000000000044",
      title: "Registration update",
      priority: "priority",
      authorOfficeLabel: "Registrar Office",
      publishedAt: new Date("2026-01-10T12:00:00.000Z"),
      publishedAtLabel: "10 Jan 2026, 15:00",
    };
    const standardPublication: CampusHomePublicationCard = {
      ...priorityPublication,
      id: "00000000-0000-4000-8000-000000000045",
      priority: "standard",
    };
    const returnCursor = encodePublicationCursor({
      publishAt: new Date("2026-01-11T12:00:00.000Z"),
      id: "00000000-0000-4000-8000-000000000046",
    });
    if (returnCursor === null) {
      throw new Error("Synthetic publication cursor must encode.");
    }

    const html = renderToStaticMarkup(
      createElement(CampusHomePage, {
        tenantSlug: "trusted-campus",
        tenantTimezone: "Africa/Nairobi",
        tenantDisplayName: "Trusted Campus",
        items: [priorityPublication, standardPublication],
        nextCursor: null,
        returnCursor,
      }),
    );
    const publicationLinks = [
      ...html.matchAll(
        /<a\b[^>]*aria-labelledby="([^"]+)"[^>]*>[\s\S]*?<\/a>/g,
      ),
    ];
    const priorityName = `publication-title-${priorityPublication.id} publication-priority-${priorityPublication.id} publication-office-${priorityPublication.id} publication-time-${priorityPublication.id}`;
    const standardName = `publication-title-${standardPublication.id} publication-office-${standardPublication.id} publication-time-${standardPublication.id}`;
    const expectedHrefs = [
      `/publications/${priorityPublication.id}?tenant=trusted-campus&amp;fromCursor=${encodeURIComponent(returnCursor)}`,
      `/publications/${standardPublication.id}?tenant=trusted-campus&amp;fromCursor=${encodeURIComponent(returnCursor)}`,
    ];

    expect(publicationLinks).toHaveLength(2);
    expect(publicationLinks.map(([, labelledBy]) => labelledBy)).toEqual([
      priorityName,
      standardName,
    ]);
    expect(
      publicationLinks.map(([link]) => link?.match(/\bhref="([^"]+)"/)?.[1]),
    ).toEqual(expectedHrefs);
    expect(html).toContain(
      `<span id="publication-priority-${priorityPublication.id}" class="rounded-full bg-amber-100 px-2.5 py-1 text-amber-950">Priority</span>`,
    );
    expect(html).not.toContain(
      `id="publication-priority-${standardPublication.id}"`,
    );
  });

  it("distinguishes publications that share a title by office and publication time", () => {
    const firstPublication: CampusHomePublicationCard = {
      ...publication,
      id: "00000000-0000-4000-8000-000000000041",
      title: "Registration update",
      authorOfficeLabel: "Registrar Office",
      publishedAt: new Date("2026-01-10T12:00:00.000Z"),
      publishedAtLabel: "10 Jan 2026, 15:00",
    };
    const secondPublication: CampusHomePublicationCard = {
      ...firstPublication,
      id: "00000000-0000-4000-8000-000000000042",
      authorOfficeLabel: "Office of Student Finance",
      publishedAt: new Date("2026-01-10T13:30:00.000Z"),
      publishedAtLabel: "10 Jan 2026, 16:30",
    };
    const returnCursor = encodePublicationCursor({
      publishAt: new Date("2026-01-11T12:00:00.000Z"),
      id: "00000000-0000-4000-8000-000000000043",
    });
    if (returnCursor === null) {
      throw new Error("Synthetic publication cursor must encode.");
    }

    const html = renderToStaticMarkup(
      createElement(CampusHomePage, {
        tenantSlug: "trusted-campus",
        tenantTimezone: "Africa/Nairobi",
        tenantDisplayName: "Trusted Campus",
        items: [firstPublication, secondPublication],
        nextCursor: null,
        returnCursor,
      }),
    );
    const publicationLinks = [
      ...html.matchAll(
        /<a\b[^>]*aria-labelledby="([^"]+)"[^>]*>[\s\S]*?<\/a>/g,
      ),
    ];

    expect(publicationLinks).toHaveLength(2);
    for (const item of [firstPublication, secondPublication]) {
      const labelIds = `publication-title-${item.id} publication-priority-${item.id} publication-office-${item.id} publication-time-${item.id}`;
      const publicationLink = publicationLinks.find(
        ([, labelledBy]) => labelledBy === labelIds,
      )?.[0];

      expect(publicationLink).toContain(
        `href="/publications/${item.id}?tenant=trusted-campus&amp;fromCursor=${encodeURIComponent(returnCursor)}"`,
      );
      expect(publicationLink).toContain(
        `<span id="publication-title-${item.id}">${item.title}</span>`,
      );
      expect(html).toContain(
        `<span class="wrap-anywhere" id="publication-office-${item.id}">${item.authorOfficeLabel}</span>`,
      );
      expect(html).toMatch(
        new RegExp(
          `<time\\b(?=[^>]*\\bid="publication-time-${item.id}")(?=[^>]*\\bdatetime="${item.publishedAt.toISOString()}")[^>]*>${item.publishedAtLabel} GMT\\+3</time>`,
          "i",
        ),
      );
    }
  });

  it("distinguishes repeated-hour publications in cards and details", () => {
    const repeatedHourPublications = [
      {
        publication: {
          ...publication,
          id: "00000000-0000-4000-8000-000000000051",
          priority: "standard" as const,
          title: "Repeated hour update",
          authorOfficeLabel: "Registrar",
          publishedAt: new Date("2026-11-01T05:30:00.000Z"),
          publishedAtLabel: "1 Nov 2026, 01:30",
        },
        expectedLabel: "1 Nov 2026, 01:30 GMT-4",
      },
      {
        publication: {
          ...publication,
          id: "00000000-0000-4000-8000-000000000052",
          priority: "standard" as const,
          title: "Repeated hour update",
          authorOfficeLabel: "Registrar",
          publishedAt: new Date("2026-11-01T06:30:00.000Z"),
          publishedAtLabel: "1 Nov 2026, 01:30",
        },
        expectedLabel: "1 Nov 2026, 01:30 GMT-5",
      },
    ];
    const tenantTimezone = "America/New_York";
    const cardHtml = renderToStaticMarkup(
      createElement(CampusHomePage, {
        tenantSlug: "tenant-a",
        tenantTimezone,
        tenantDisplayName: "Campus A",
        items: repeatedHourPublications.map(({ publication }) => publication),
        nextCursor: null,
      }),
    );

    for (const { publication: repeatedPublication, expectedLabel } of repeatedHourPublications) {
      const timeId = `publication-time-${repeatedPublication.id}`;
      const labelledBy = `publication-title-${repeatedPublication.id} publication-office-${repeatedPublication.id} ${timeId}`;
      const cardTime = `<time dateTime="${repeatedPublication.publishedAt.toISOString()}" id="${timeId}">${expectedLabel}</time>`;
      const cardLink = cardHtml.match(
        new RegExp(`<a\\b(?=[^>]*aria-labelledby="${labelledBy}")[^>]*>[\\s\\S]*?</a>`),
      )?.[0];

      expect(cardHtml).toContain(cardTime);
      expect(cardLink).toContain(`aria-labelledby="${labelledBy}"`);

      const accessibleName = labelledBy.split(" ").map((id) => {
        const reference = cardHtml.match(
          new RegExp(`<([a-z][\\w-]*)\\b(?=[^>]*\\bid="${id}")[^>]*>([\\s\\S]*?)</\\1>`),
        )?.[2];
        if (reference === undefined) {
          throw new Error(`The publication link reference ${id} is missing.`);
        }
        return reference.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
      }).join(" ");
      expect(accessibleName).toBe(`Repeated hour update Registrar ${expectedLabel}`);

      const detailHtml = renderToStaticMarkup(
        createElement(PublicationDetail, {
          tenantSlug: "tenant-a",
          tenantTimezone,
          tenantDisplayName: "Campus A",
          publication: { ...repeatedPublication, body: "Repeated hour details." },
        }),
      );
      expect(detailHtml).toContain(
        `<time dateTime="${repeatedPublication.publishedAt.toISOString()}">${expectedLabel}</time>`,
      );
    }
  });

  it("wraps long unbroken university names within the Campus Home header", () => {
    const longUniversityName =
      "UniversityOfTheEasternHighlandsAndInternationalResearchCampus".repeat(3);
    const html = renderToStaticMarkup(
      createElement(CampusHomePage, {
        tenantSlug: "trusted-campus",
        tenantTimezone: "Africa/Nairobi",
        tenantDisplayName: longUniversityName,
        items: [],
        nextCursor: null,
      }),
    );
    const navigation = html.match(/<nav\b[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";

    expect(html).toContain(
      `<p class="mt-2 text-sm text-slate-600 wrap-anywhere">${longUniversityName}</p>`,
    );
    expect(html).toMatch(/<header\b[^>]*>\s*<div class="min-w-0">/);
    expect(html).toContain("Student Home");
    expect(html).toMatch(/<button\b[^>]*>Sign out<\/button>/);
    expect(navigation).toContain('href="/?tenant=trusted-campus"');
    expect(navigation).toContain(
      'href="/sports/fixtures?tenant=trusted-campus"',
    );
    expect(navigation).toContain(
      'href="/sports/results?tenant=trusted-campus"',
    );
    expect(navigation).toContain('href="/events?tenant=trusted-campus"');
  });

  it("wraps long unbroken author office labels on cards and details", () => {
    const longOfficeLabel = "StudentPublicationsAndCampusCommunicationsOffice".repeat(6);
    const longLabelPublication = {
      ...publication,
      authorOfficeLabel: longOfficeLabel,
    };
    const cardHtml = renderToStaticMarkup(
      createElement(PublicationCard, {
        tenantSlug: "tenant-a",
        tenantTimezone: "Africa/Nairobi",
        publication: longLabelPublication,
      }),
    );
    const detailHtml = renderToStaticMarkup(
      createElement(PublicationDetail, {
        tenantSlug: "tenant-a",
        tenantTimezone: "Africa/Nairobi",
        tenantDisplayName: "Campus A",
        publication: { ...longLabelPublication, body: "Full notice body." },
      }),
    );
    const cardWrappingLabel = `<span class="wrap-anywhere" id="publication-office-${longLabelPublication.id}">${longOfficeLabel}</span>`;
    const detailWrappingLabel = `<span class="wrap-anywhere">${longOfficeLabel}</span>`;

    expect(cardHtml).toContain(cardWrappingLabel);
    expect(detailHtml).toContain(detailWrappingLabel);
    for (const html of [cardHtml, detailHtml]) {
      expect(html).toMatch(/<time\b[^>]*>10 Jan 2026, 15:00 GMT\+3<\/time>/);
      expect(html).toMatch(/datetime="2026-01-10T12:00:00\.000Z"/i);
    }
    expect(cardHtml).toContain(
      'href="/publications/00000000-0000-4000-8000-000000000021?tenant=tenant-a"',
    );
    expect(detailHtml).toContain('href="/?tenant=tenant-a"');
  });

  it("renders News, multiple cards, and a link to older updates", () => {
    const news = {
      ...publication,
      type: "news" as const,
      priority: "standard" as const,
      id: "00000000-0000-4000-8000-000000000022",
      title: "Campus news",
    };
    const html = renderToStaticMarkup(
      createElement(PublicationFeed, {
        tenantSlug: "tenant-a",
        tenantTimezone: "Africa/Nairobi",
        items: [publication, news],
        nextCursor: "cursor-value",
      }),
    );

    expect(html).toContain("Campus news");
    expect(html).toContain("Campus publications");
    expect(html).toMatch(/<ul\b(?=[^>]*\brole="list")(?=[^>]*\baria-label="Campus publications")[^>]*>/);
    expect(html).toMatch(/>View older updates<\/a>/);
    expect(html).toContain("/?tenant=tenant-a&amp;cursor=cursor-value");
  });

  it("uses the incoming cursor for card returns and the next cursor for paging", () => {
    const returnCursor = encodePublicationCursor({
      publishAt: new Date("2026-01-11T12:00:00.000Z"),
      id: "00000000-0000-4000-8000-000000000031",
    });
    const nextCursor = encodePublicationCursor({
      publishAt: new Date("2026-01-09T12:00:00.000Z"),
      id: "00000000-0000-4000-8000-000000000032",
    });
    if (returnCursor === null || nextCursor === null) {
      throw new Error("Synthetic publication cursors must encode.");
    }

    const html = renderToStaticMarkup(
      createElement(CampusHomePage, {
        tenantSlug: "trusted-campus",
        tenantTimezone: "Africa/Nairobi",
        tenantDisplayName: "Trusted Campus",
        items: [publication],
        nextCursor,
        returnCursor,
      }),
    );
    const publicationLink = html.match(
      /<a\b(?=[^>]*href="([^"]+)")(?=[^>]*aria-labelledby="publication-title-00000000-0000-4000-8000-000000000021 publication-priority-00000000-0000-4000-8000-000000000021 publication-office-00000000-0000-4000-8000-000000000021 publication-time-00000000-0000-4000-8000-000000000021")[^>]*>[\s\S]*?<\/a>/,
    );
    const olderUpdatesLink = html.match(
      /<a\b(?=[^>]*href="([^"]+)")[^>]*>View older updates<\/a>/,
    );

    expect(nextCursor).not.toBe(returnCursor);
    expect(publicationLink?.[1]).toBe(
      `/publications/00000000-0000-4000-8000-000000000021?tenant=trusted-campus&amp;fromCursor=${returnCursor}`,
    );
    expect(olderUpdatesLink?.[0]).toContain("min-h-11");
    expect(olderUpdatesLink?.[0]).toContain("px-5");
    expect(olderUpdatesLink?.[0]).toContain("focus-visible:outline-2");
    expect(olderUpdatesLink?.[0]).toContain("focus-visible:outline-offset-4");
    expect(olderUpdatesLink?.[0]).toContain("focus-visible:outline-slate-950");
    expect(olderUpdatesLink?.[1]).toBe(
      `/?tenant=trusted-campus&amp;cursor=${nextCursor}`,
    );
  });

  it("renders 44 by 44 targets with visible keyboard focus on the scoped controls", () => {
    const standardPublication: CampusHomePublicationCard = {
      ...publication,
      id: "00000000-0000-4000-8000-000000000022",
      priority: "standard",
    };
    const homeHtml = renderToStaticMarkup(
      createElement(CampusHomePage, {
        tenantSlug: "tenant-a",
        tenantTimezone: "Africa/Nairobi",
        tenantDisplayName: "Campus A",
        items: [publication, standardPublication],
        nextCursor: null,
      }),
    );
    const navHtml = homeHtml.match(/<nav\b[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
    const navLinks = navHtml.match(/<a\b[^>]*>/g) ?? [];
    expect(navLinks).toHaveLength(5);
    expect(navHtml).toContain('href="/opportunities?tenant=tenant-a"');
    for (const link of navLinks) {
      expect(link).toContain("min-h-11");
      expect(link).toContain("min-w-11");
      expect(link).toContain("focus-visible:outline-2");
    }

    const publicationLinks =
      homeHtml.match(
        /<a\b(?=[^>]*aria-labelledby="publication-title-)[^>]*>[\s\S]*?<\/a>/g,
      ) ?? [];
    expect(publicationLinks).toHaveLength(2);
    for (const publicationLink of publicationLinks) {
      expect(publicationLink).toContain("min-h-11");
      expect(publicationLink).toContain("min-w-11");
      expect(publicationLink).toContain("decoration-slate-500");
      expect(publicationLink).toContain("hover:decoration-slate-950");
      expect(publicationLink).toContain("focus-visible:outline-2");
    }
    const homeSignOut = homeHtml.match(
      /<button\b[^>]*>Sign out<\/button>/,
    )?.[0];
    expect(homeSignOut).toContain("min-h-11");
    expect(homeSignOut).toContain("min-w-11");
    expect(homeSignOut).toContain("focus-visible:outline-2");

    const skipLink = homeHtml.match(
      /<a\b[^>]*href="#campus-updates-heading"[^>]*>Skip to campus updates<\/a>/,
    )?.[0];
    expect(skipLink).toContain("sr-only");
    expect(skipLink).toContain("focus:not-sr-only");
    expect(skipLink).toContain("focus-visible:outline-2");
    expect(homeHtml.indexOf(skipLink ?? "")).toBeLessThan(homeHtml.indexOf("<header"));
    expect(homeHtml).toMatch(
      /<h2\b(?=[^>]*\bid="campus-updates-heading")(?=[^>]*\btabindex="-1")[^>]*>Campus updates<\/h2>/,
    );

    const detailHtml = renderToStaticMarkup(
      createElement(PublicationDetail, {
        tenantSlug: "tenant-a",
        tenantTimezone: "Africa/Nairobi",
        tenantDisplayName: "Campus A",
        publication: { ...publication, body: "Full notice body." },
      }),
    );
    const detailSignOut = detailHtml.match(
      /<button\b[^>]*>Sign out<\/button>/,
    )?.[0];
    expect(detailSignOut).toContain("min-h-11");
    expect(detailSignOut).toContain("min-w-11");
    expect(detailSignOut).toContain("focus-visible:outline-2");
  });
  it("renders empty pages with optional continuation and no hidden-item details", () => {
    const firstPageHtml = renderToStaticMarkup(
      createElement(PublicationFeed, {
        tenantSlug: "trusted-campus",
        tenantTimezone: "Africa/Nairobi",
        items: [],
        nextCursor: null,
      }),
    );
    const incomingCursor = encodePublicationCursor({
      publishAt: new Date("2026-01-11T12:00:00.000Z"),
      id: "00000000-0000-4000-8000-000000000031",
    });
    const nextCursor = encodePublicationCursor({
      publishAt: new Date("2026-01-09T12:00:00.000Z"),
      id: "00000000-0000-4000-8000-000000000032",
    });
    if (incomingCursor === null || nextCursor === null) {
      throw new Error("Synthetic publication cursors must encode.");
    }

    const terminalContinuationHtml = renderToStaticMarkup(
      createElement(PublicationFeed, {
        tenantSlug: "trusted-campus",
        tenantTimezone: "Africa/Nairobi",
        items: [],
        nextCursor: null,
        returnCursor: incomingCursor,
      }),
    );
    const continuationWithNextCursorHtml = renderToStaticMarkup(
      createElement(PublicationFeed, {
        tenantSlug: "trusted-campus",
        tenantTimezone: "Africa/Nairobi",
        items: [],
        nextCursor,
        returnCursor: incomingCursor,
      }),
    );

    expect(incomingCursor).not.toBe(nextCursor);
    expect(firstPageHtml).toContain("No campus updates on this page.");
    expect(firstPageHtml).not.toContain("View latest updates");
    expect(firstPageHtml).not.toContain("View older updates");
    expect(firstPageHtml).not.toMatch(/<a\b/);
    expect(firstPageHtml).not.toContain(
      'id="campus-home-empty-continuation"',
    );

    expect(terminalContinuationHtml).toContain("No campus updates on this page.");
    const recoveryLink = terminalContinuationHtml.match(
      /<a\b(?=[^>]*href="([^"]+)")[^>]*>(.*?)<\/a>/,
    );
    expect(recoveryLink?.[1]).toBe("/?tenant=trusted-campus");
    expect(recoveryLink?.[2]).toBe("View latest updates");
    for (const className of [
      "min-h-11",
      "min-w-11",
      "focus-visible:outline-2",
      "focus-visible:outline-offset-4",
      "focus-visible:outline-slate-950",
    ]) {
      expect(recoveryLink?.[0]).toContain(className);
    }
    expect(terminalContinuationHtml).not.toContain("View older updates");

    const olderUpdatesLink = continuationWithNextCursorHtml.match(
      /<a\b(?=[^>]*href="([^"]+)")[^>]*>(.*?)<\/a>/,
    );
    expect(olderUpdatesLink?.[0]).toContain("min-h-11");
    expect(olderUpdatesLink?.[0]).toContain("px-5");
    expect(olderUpdatesLink?.[0]).toContain("focus-visible:outline-2");
    expect(olderUpdatesLink?.[0]).toContain("focus-visible:outline-offset-4");
    expect(olderUpdatesLink?.[0]).toContain("focus-visible:outline-slate-950");
    expect(olderUpdatesLink?.[1]).toBe(
      "/?tenant=trusted-campus&amp;cursor=" + nextCursor,
    );
    expect(olderUpdatesLink?.[2]).toBe("View older updates");
    expect(continuationWithNextCursorHtml).not.toContain("View latest updates");

    for (const [html, linkLabel, expectedHref] of [
      [
        terminalContinuationHtml,
        "View latest updates",
        "/?tenant=trusted-campus",
      ],
      [
        continuationWithNextCursorHtml,
        "View older updates",
        "/?tenant=trusted-campus&amp;cursor=" + nextCursor,
      ],
    ] as const) {
      expect(html).toMatch(
        /<p\b(?=[^>]*\bid="campus-home-empty-continuation")(?=[^>]*\brole="status")[^>]*>No campus updates on this page\.<\/p>/,
      );
      const describedLink = html.match(
        /<a\b(?=[^>]*\baria-describedby="campus-home-empty-continuation")(?=[^>]*\bhref="([^"]+)")[^>]*>([^<]*)<\/a>/,
      );
      expect(describedLink?.[1]).toBe(expectedHref);
      expect(describedLink?.[2]).toBe(linkLabel);
    }

    const visibleText = (html: string) =>
      html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    expect(visibleText(firstPageHtml)).toBe(
      "Published for you Campus updates No campus updates on this page.",
    );
    expect(visibleText(terminalContinuationHtml)).toBe(
      "Published for you Campus updates No campus updates on this page. View latest updates",
    );
    expect(visibleText(continuationWithNextCursorHtml)).toBe(
      "Published for you Campus updates No campus updates on this page. View older updates",
    );

    for (const html of [
      firstPageHtml,
      terminalContinuationHtml,
      continuationWithNextCursorHtml,
    ]) {
      expect(html).not.toMatch(/\bhidden\b|\beligib(?:le|ility)\b/i);
      expect(html).toMatch(
        /<h2\b(?=[^>]*\bid="campus-updates-heading")(?=[^>]*\btabindex="-1")[^>]*>Campus updates<\/h2>/,
      );
    }
  });
  it("renders the Home heading and safe generic states", () => {
    const homeHtml = renderToStaticMarkup(
      createElement(CampusHomePage, {
        tenantSlug: "tenant-a",
        tenantTimezone: "Africa/Nairobi",
        tenantDisplayName: "Campus A",
        items: [publication],
        nextCursor: null,
      }),
    );
    const unavailableHtml = renderToStaticMarkup(
      createElement(CampusHomeUnavailableState),
    );
    const errorHtml = renderToStaticMarkup(createElement(CampusHomeErrorState));

    expect(homeHtml).toContain("Campus Home");
    expect(homeHtml).toContain("Student Home");
    expect(homeHtml).toContain("Your campus");
    expect(homeHtml).toContain(
      "The latest notices and news that your campus has published for you.",
    );
    expect(homeHtml).toContain("Published for you");
    expect(homeHtml).toContain("Campus updates");
    expect(homeHtml).toContain("Campus A");
    expect(homeHtml).toContain("Student navigation");
    expect(homeHtml).toContain("/events?tenant=tenant-a");
    expect(homeHtml.match(/>Events<\/a>/g)).toHaveLength(1);
    expect(homeHtml).toContain(">Sign out</button>");
    expect(homeHtml).toContain("href=\"/sports/fixtures?tenant=tenant-a\"");
    expect(homeHtml).toContain("href=\"/sports/results?tenant=tenant-a\"");
    expect(unavailableHtml).toContain("trusted campus context");
    expect(unavailableHtml).toContain('href="/"');
    expect(unavailableHtml).not.toContain("Choose a university");
    expect(unavailableHtml).not.toContain('href="/select-university"');
    expect(unavailableHtml).not.toContain('href=""');
    expect(unavailableHtml).not.toContain("<form");
    expect(unavailableHtml).not.toContain(">Sign out</button>");
    expect(errorHtml).toContain("We couldn’t load your campus updates.");
    expect(errorHtml).toContain("Campus Home");
    expect(errorHtml).not.toContain("Choose a university");
    expect(errorHtml).not.toContain('href="/select-university"');
    expect(errorHtml).not.toContain("database");
  });

  it("renders a native same-page retry for Home and Publication load failures", () => {
    const homeErrorHtml = renderToStaticMarkup(
      createElement(CampusHomeErrorState),
    );
    const publicationErrorHtml = renderToStaticMarkup(
      createElement(CampusHomeErrorState, { surface: "publication" }),
    );
    const cursorRecoveryHtml = renderToStaticMarkup(
      createElement(CampusHomeErrorState, {
        recoveryTenantSlug: "trusted-campus",
      }),
    );

    expect(homeErrorHtml).toContain("We couldn’t load your campus updates.");
    expect(homeErrorHtml).toContain('href=""');
    expect(homeErrorHtml).toContain(">Try again</a>");
    expect(homeErrorHtml).not.toContain('href="/"');
    expect(homeErrorHtml.match(/<a\b[^>]*>/g)).toHaveLength(1);
    expect(homeErrorHtml).not.toContain("aria-describedby");

    expect(publicationErrorHtml).toContain("Publications");
    expect(publicationErrorHtml).toContain(
      "We couldn’t load this publication right now.",
    );
    expect(publicationErrorHtml).toContain('href=""');
    expect(publicationErrorHtml).toContain(">Try again</a>");
    const publicationHomeLink = publicationErrorHtml.match(
      /<a\b(?=[^>]*href="\/")[^>]*>(.*?)<\/a>/,
    );
    expect(publicationHomeLink?.[0]).toContain('href="/"');
    expect(publicationHomeLink?.[1]).toBe("Back to Campus Home");
    for (const className of [
      "min-h-11",
      "min-w-11",
      "focus-visible:outline-2",
      "focus-visible:outline-offset-4",
      "focus-visible:outline-slate-950",
    ]) {
      expect(publicationHomeLink?.[0]).toContain(className);
    }
    expect(publicationErrorHtml.match(/<a\b[^>]*>/g)).toHaveLength(2);
    expect(publicationErrorHtml).not.toContain("aria-describedby");

    expect(cursorRecoveryHtml).toContain(
      "This link to older updates is invalid.",
    );
    const recoveryAnchor = cursorRecoveryHtml.match(
      /<a\b(?=[^>]*href="([^"]+)")[^>]*>(.*?)<\/a>/,
    );
    const recoveryDescriptionId = recoveryAnchor?.[0].match(
      /\baria-describedby="([^"]+)"/,
    )?.[1];
    expect(recoveryDescriptionId).toBe("campus-home-cursor-error");
    expect(cursorRecoveryHtml).toMatch(
      /<p\b(?=[^>]*\bid="campus-home-cursor-error")(?=[^>]*\brole="status")[^>]*>This link to older updates is invalid\.<\/p>/,
    );
    expect(recoveryAnchor?.[1]).toBe("/?tenant=trusted-campus");
    expect(recoveryAnchor?.[2]).toBe("View latest updates");
    expect(recoveryAnchor?.[0]).toContain("min-h-11");
    expect(recoveryAnchor?.[0]).toContain("focus-visible:outline-2");
    expect(recoveryAnchor?.[0]).toContain("focus-visible:outline-offset-4");
    expect(recoveryAnchor?.[0]).toContain("focus-visible:outline-slate-950");
    expect(cursorRecoveryHtml.match(/<a\b[^>]*>/g)).toHaveLength(1);

    const privateCanaries = [
      "PRIVATE_PUBLICATION_ID_CANARY",
      "PRIVATE_TENANT_QUERY_CANARY",
      "PRIVATE_CURSOR_CANARY",
      "PRIVATE_PUBLICATION_ERROR_CANARY",
    ];
    for (const canary of privateCanaries) {
      expect(homeErrorHtml).not.toContain(canary);
      expect(publicationErrorHtml).not.toContain(canary);
    }
  });

  it("offers a fixed accessible university switch on Campus Home and publication detail without a tenant override", () => {
    const shared = {
      tenantSlug: "tenant-a",
      tenantDisplayName: "Campus A",
      tenantTimezone: "Africa/Nairobi",
    };
    const surfaces = [
      createElement(CampusHomePage, { ...shared, items: [], nextCursor: null }),
      createElement(PublicationDetail, { ...shared, publication: { ...publication, body: "Full notice body." } }),
      createElement(CampusHomeErrorState, { feedFailureTenantSlug: "tenant-a" }),
    ];
    for (const surface of surfaces) {
      const html = renderToStaticMarkup(surface);
      const links = html.match(/<a\b[^>]*>Switch university<\/a>/g) ?? [];
      expect(links).toHaveLength(1);
      expect(links[0]).toContain('href="/select-university"');
      expect(links[0]).toContain("min-h-11");
      expect(links[0]).toContain("min-w-11");
      expect(links[0]).toContain("focus-visible:outline-2");
    }
  });

  it("renders module recovery links with keyboard focus and 44-pixel targets after feed failure", () => {
    const html = renderToStaticMarkup(
      createElement(CampusHomeErrorState, {
        feedFailureTenantSlug: "trusted-campus",
      }),
    );
    const navigation = html.match(
      /<nav\b(?=[^>]*aria-label="Student navigation")[^>]*>([\s\S]*?)<\/nav>/,
    )?.[1];
    const moduleLinks = [
      ...(navigation?.matchAll(
        /<a\b(?=[^>]*href="([^"]+)")[^>]*>(.*?)<\/a>/g,
      ) ?? []),
    ];

    expect(moduleLinks.map(([, href, label]) => [label, href])).toEqual([
      ["Fixtures", "/sports/fixtures?tenant=trusted-campus"],
      ["Results", "/sports/results?tenant=trusted-campus"],
      ["Events", "/events?tenant=trusted-campus"],
      ["Opportunities", "/opportunities?tenant=trusted-campus"],
    ]);
    expect(navigation).not.toContain("Campus Home");
    for (const [anchor] of moduleLinks) {
      expect(anchor).toContain("min-h-11");
      expect(anchor).toContain("min-w-11");
      expect(anchor).toContain("focus-visible:outline-2");
      expect(anchor).toContain("focus-visible:outline-offset-4");
      expect(anchor).toContain("focus-visible:outline-slate-950");
    }
  });

  it("renders authorized detail content with a return link", () => {
    const longUniversityName = "University".repeat(12);
    const detail: CampusHomePublicationDetail = {
      ...publication,
      body: "Full notice body.",
    };
    const html = renderToStaticMarkup(
      createElement(PublicationDetail, {
        tenantSlug: "tenant-a",
        tenantTimezone: "Africa/Nairobi",
        tenantDisplayName: longUniversityName,
        publication: detail,
      }),
    );

    expect(longUniversityName).toHaveLength(120);
    expect(longUniversityName).not.toMatch(/\s/);
    expect(html).toContain("Full notice body.");
    expect(html).toContain(
      `<p class="mt-8 text-sm font-medium text-slate-600 wrap-anywhere">University: ${longUniversityName}</p>`,
    );
    expect(html).toContain("Notice · Priority");
    expect(html).toContain("Back to Campus Home");
    expect(html).toContain(">Sign out</button>");
    expect(html).toContain("href=\"/?tenant=tenant-a\"");
  });

  it("renders publication body blocks as escaped semantic paragraphs", () => {
    const body =
      "First <notice> & details.\ncontinues on this paragraph.\r\n \t\r\n\r\nSecond paragraph with <tags> & text.\n\n\t\nThird paragraph.\r\ncontinues here.";
    const html = renderToStaticMarkup(
      createElement(PublicationDetail, {
        tenantSlug: "tenant-a",
        tenantTimezone: "Africa/Nairobi",
        tenantDisplayName: "Campus A",
        publication: { ...publication, body },
      }),
    );
    const bodyContent = html.match(
      /<div class="[^"]*whitespace-pre-wrap[^"]*wrap-anywhere[^"]*space-y-8">([\s\S]*?)<\/div>/,
    )?.[1];

    expect(bodyContent).toBe(
      "<p>First &lt;notice&gt; &amp; details.\ncontinues on this paragraph.</p>" +
        "<p>Second paragraph with &lt;tags&gt; &amp; text.</p>" +
        "<p>Third paragraph.\r\ncontinues here.</p>",
    );
  });
});


describe("expanded Campus updates presentation", () => {
  const props = {
    tenantSlug: "tenant-a",
    tenantTimezone: "Africa/Kampala",
    tenantDisplayName: "Campus A",
    nextCursor: "next-page",
  };
  const other = { ...publication, id: "00000000-0000-4000-8000-000000000022", title: "Sports news", excerpt: "Match tomorrow", authorOfficeLabel: "Sports office" };
  it("keeps compact Home and presents a labelled bounded search and same-page navigation only in Browse", () => {
    const home = renderToStaticMarkup(createElement(CampusHomePage, { ...props, items: [publication, other] }));
    expect(home).toContain("Browse campus updates");
    expect(home).toContain('href="/?tenant=tenant-a&amp;view=updates"');
    expect(home).not.toContain("Search updates on this page");
    expect(home).toContain("Sports news");
    const browse = renderToStaticMarkup(createElement(CampusHomePage, { ...props, items: [publication, other], returnCursor: "page-cursor", browseUpdates: true, publicationQuery: "Registrar" }));
    expect(browse).toContain("Search updates on this page");
    expect(browse).toContain("1 match on this page");
    expect(browse).toContain("Registration notice");
    expect(browse).not.toContain("Sports news");
    expect(browse).toContain('href="/?tenant=tenant-a&amp;cursor=page-cursor&amp;view=updates"');
    expect(browse).toContain('href="/?tenant=tenant-a&amp;cursor=next-page&amp;view=updates&amp;q=Registrar"');
    expect(browse).toContain('/publications/00000000-0000-4000-8000-000000000021?tenant=tenant-a&amp;fromCursor=page-cursor&amp;fromView=updates&amp;fromQ=Registrar');
  });
  it("does not hide older-page navigation when a page search has no match; genuine empty remains distinct", () => {
    const noMatch = renderToStaticMarkup(createElement(PublicationFeed, { ...props, items: [publication], browseUpdates: true, publicationQuery: "unmatched" }));
    expect(noMatch).toContain("No updates on this page match your search.");
    expect(noMatch).toContain("View older updates");
    const empty = renderToStaticMarkup(createElement(PublicationFeed, { ...props, items: [], browseUpdates: true, publicationQuery: "unmatched" }));
    expect(empty).toContain("No campus updates on this page.");
    expect(empty).not.toContain("No updates on this page match your search.");
  });
  it("preserves a fixed same-campus Browse return without changing direct publication details", () => {
    const base = { ...props, publication: { ...publication, body: "Full notice body." }, returnCursor: "page-cursor" };
    const direct = renderToStaticMarkup(createElement(PublicationDetail, base));
    expect(direct).toContain("Back to Campus Home");
    expect(direct).toContain('href="/?tenant=tenant-a&amp;cursor=page-cursor"');
    const browse = renderToStaticMarkup(createElement(PublicationDetail, { ...base, browseUpdates: true, publicationQuery: "Registrar" }));
    expect(browse).toContain("Back to campus updates");
    expect(browse).toContain('href="/?tenant=tenant-a&amp;cursor=page-cursor&amp;view=updates&amp;q=Registrar"');
  });
});
