export type CampusHomeContent = Readonly<{
  studentHome: string;
  loadingStatus: string;
  noScriptStatus: string;
  signOut: string;
  skipToCampusUpdates: string;
  navigation: Readonly<{
    accessibleName: string;
    campusHome: string;
    fixtures: string;
    results: string;
    events: string;
    opportunities: string;
  }>;
  campus: Readonly<{
    eyebrow: string;
    heading: string;
    introduction: string;
    olderUpdatesIntroduction: string;
    browserTitle: string;
    olderUpdatesBrowserTitle: string;
  }>;
  feed: Readonly<{
    eyebrow: string;
    heading: string;
    publicationsAccessibleName: string;
    empty: string;
    viewOlderUpdates: string;
  }>;
  highlights: Readonly<Record<"heading" | "jump" | "event" | "opportunity" | "fixture" | "result", string>>;
  publicationTypes: Readonly<Record<"notice" | "news", string>>;
  priority: string;
  viewLatestUpdates: string;
  publicationDetail: Readonly<{
    browserTitle: string;
    unavailableHeading: string;
    backToCampusHome: string;
    universityLabel: (displayName: string) => string;
    prioritySuffix: string;
  }>;
  unavailable: Readonly<{
    campusHomeLabel: string;
    heading: string;
    message: string;
    tryAgain: string;
    selectUniversity: string;
  }>;
  error: Readonly<{
    campusHomeLabel: string;
    publicationLabel: string;
    campusHomeHeading: string;
    publicationHeading: string;
    message: string;
    tryAgain: string;
    invalidCursorMessage: string;
  }>;
}>;

export function formatPublicationTimeLabel(
  publishedAtLabel: string,
  publishedAt: Date,
  tenantTimezone: string,
): string {
  const timeZoneName = new Intl.DateTimeFormat("en-GB", {
    timeZone: tenantTimezone,
    timeZoneName: "shortOffset",
  })
    .formatToParts(publishedAt)
    .find((part) => part.type === "timeZoneName")?.value;

  return timeZoneName
    ? `${publishedAtLabel} ${timeZoneName}`
    : publishedAtLabel;
}

export const campusHomeContent = {
  studentHome: "Student Home",
  loadingStatus: "Loading student content…",
  noScriptStatus: "JavaScript is turned off. Turn it on and reload this page to see your campus updates.",
  signOut: "Sign out",
  skipToCampusUpdates: "Skip to campus updates",
  navigation: {
    accessibleName: "Student navigation",
    campusHome: "Campus Home",
    fixtures: "Fixtures",
    results: "Results",
    events: "Events",
    opportunities: "Opportunities",
  },
  campus: {
    eyebrow: "Your campus",
    heading: "Campus Home",
    introduction:
      "The latest notices and news that your campus has published for you.",
    olderUpdatesIntroduction:
      "Older notices and news that your campus has published for you.",
    browserTitle: "Campus Home | CampusHub",
    olderUpdatesBrowserTitle: "Older campus updates | CampusHub",
  },
  feed: {
    eyebrow: "Published for you",
    heading: "Campus updates",
    publicationsAccessibleName: "Campus publications",
    empty: "No campus updates on this page.",
    viewOlderUpdates: "View older updates",
  },
  highlights: {
    heading: "Around campus",
    jump: "Jump to Around campus",
    event: "Upcoming event",
    opportunity: "Opportunity deadline",
    fixture: "Next fixture",
    result: "Recent published result",
  },
  publicationTypes: {
    notice: "Notice",
    news: "News",
  },
  priority: "Priority",
  viewLatestUpdates: "View latest updates",
  publicationDetail: {
    browserTitle: "Publication details | CampusHub",
    unavailableHeading: "This publication is unavailable.",
    backToCampusHome: "Back to Campus Home",
    universityLabel: (displayName: string) => `University: ${displayName}`,
    prioritySuffix: " · Priority",
  },
  unavailable: {
    campusHomeLabel: "Campus Home",
    heading: "Campus updates are not available for this request.",
    message: "A trusted campus context is required before updates can be shown.",
    tryAgain: "Try again",
    selectUniversity: "Choose a university",
  },
  error: {
    campusHomeLabel: "Campus Home",
    publicationLabel: "Publications",
    campusHomeHeading: "We couldn’t load your campus updates.",
    publicationHeading: "We couldn’t load this publication right now.",
    message: "Please try again in a moment.",
    tryAgain: "Try again",
    invalidCursorMessage: "This link to older updates is invalid.",
  },
} as const satisfies CampusHomeContent;
