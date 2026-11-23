import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/actions", () => ({
  signOutAction: vi.fn(),
}));
import type {
  CampusHomePublicationCard,
  CampusHomePublicationDetail,
} from "@/application/content/campus-home";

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

describe("Campus Home presentation", () => {
  it("renders Notice and Priority semantics as an accessible linked card", () => {
    const html = renderToStaticMarkup(
      createElement(PublicationCard, { tenantSlug: "tenant-a", publication }),
    );

    expect(html).toContain("Notice");
    expect(html).toContain("Priority");
    expect(html).toContain("Registration notice");
    expect(html).toContain(
      "href=\"/publications/00000000-0000-4000-8000-000000000021?tenant=tenant-a\"",
    );
    expect(html).toContain("<time");
  });

  it("renders News, multiple cards, and a keyset Load more link", () => {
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
        items: [publication, news],
        nextCursor: "cursor-value",
      }),
    );

    expect(html).toContain("Campus news");
    expect(html).toContain("Campus publications");
    expect(html).toContain("Load more");
    expect(html).toContain("/?tenant=tenant-a&amp;cursor=cursor-value");
  });

  it("renders 44 by 44 targets with visible keyboard focus on the scoped controls", () => {
    const homeHtml = renderToStaticMarkup(
      createElement(CampusHomePage, {
        tenantSlug: "tenant-a",
        tenantDisplayName: "Campus A",
        items: [publication],
        nextCursor: null,
      }),
    );
    const navHtml = homeHtml.match(/<nav\b[^>]*>([\s\S]*?)<\/nav>/)?.[1] ?? "";
    const navLinks = navHtml.match(/<a\b[^>]*>/g) ?? [];
    expect(navLinks).toHaveLength(4);
    for (const link of navLinks) {
      expect(link).toContain("min-h-11");
      expect(link).toContain("min-w-11");
      expect(link).toContain("focus-visible:outline-2");
    }

    const publicationLink = homeHtml.match(
      /<a\b[^>]*>Registration notice<\/a>/,
    )?.[0];
    expect(publicationLink).toContain("min-h-11");
    expect(publicationLink).toContain("min-w-11");
    expect(publicationLink).toContain("focus-visible:outline-2");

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
  it("renders the calm empty state without hidden-content metadata", () => {
    const html = renderToStaticMarkup(
      createElement(PublicationFeed, {
        tenantSlug: "tenant-a", items: [], nextCursor: null }),
    );

    expect(html).toContain("Nothing new has been published for you yet.");
    expect(html).not.toContain("hidden");
    expect(html).toMatch(
      /<h2\b(?=[^>]*\bid="campus-updates-heading")(?=[^>]*\btabindex="-1")[^>]*>Campus updates<\/h2>/,
    );
  });

  it("renders the Home heading and safe generic states", () => {
    const homeHtml = renderToStaticMarkup(
      createElement(CampusHomePage, {
        tenantSlug: "tenant-a",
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
    expect(unavailableHtml).not.toContain('href=""');
    expect(errorHtml).toContain("We couldn’t load your campus updates.");
    expect(errorHtml).toContain("Campus Home");
    expect(errorHtml).not.toContain("database");
  });

  it("renders a native same-page retry for Home and Publication load failures", () => {
    const homeErrorHtml = renderToStaticMarkup(
      createElement(CampusHomeErrorState),
    );
    const publicationErrorHtml = renderToStaticMarkup(
      createElement(CampusHomeErrorState, { surface: "publication" }),
    );

    expect(homeErrorHtml).toContain("We couldn’t load your campus updates.");
    expect(homeErrorHtml).toContain('href=""');
    expect(homeErrorHtml).toContain(">Try again</a>");
    expect(homeErrorHtml).not.toContain('href="/"');

    expect(publicationErrorHtml).toContain("Publications");
    expect(publicationErrorHtml).toContain(
      "We couldn’t load this publication right now.",
    );
    expect(publicationErrorHtml).toContain('href=""');
    expect(publicationErrorHtml).toContain(">Try again</a>");
    expect(publicationErrorHtml).not.toContain('href="/"');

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

  it("renders authorized detail content with a return link", () => {
    const detail: CampusHomePublicationDetail = {
      ...publication,
      body: "Full notice body.",
    };
    const html = renderToStaticMarkup(
      createElement(PublicationDetail, {
        tenantSlug: "tenant-a",
        tenantDisplayName: "Campus A",
        publication: detail,
      }),
    );

    expect(html).toContain("Full notice body.");
    expect(html).toContain("University: Campus A");
    expect(html).toContain("Notice · Priority");
    expect(html).toContain("Back to Campus Home");
    expect(html).toContain(">Sign out</button>");
    expect(html).toContain("href=\"/?tenant=tenant-a\"");
  });
});
