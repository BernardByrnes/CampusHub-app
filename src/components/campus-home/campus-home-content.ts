export type CampusHomeContent = Readonly<{
  studentHome: string;
  loadingStatus: string;
  signOut: string;
  skipToCampusUpdates: string;
  navigation: Readonly<{
    accessibleName: string;
    campusHome: string;
    fixtures: string;
    results: string;
    events: string;
  }>;
  campus: Readonly<{
    eyebrow: string;
    heading: string;
    introduction: string;
  }>;
  feed: Readonly<{
    eyebrow: string;
    heading: string;
    publicationsAccessibleName: string;
    empty: string;
    loadMore: string;
  }>;
  publicationTypes: Readonly<Record<"notice" | "news", string>>;
  priority: string;
  publicationDetail: Readonly<{
    backToCampusHome: string;
    universityLabel: (displayName: string) => string;
    prioritySuffix: string;
  }>;
  unavailable: Readonly<{
    campusHomeLabel: string;
    heading: string;
    message: string;
    tryAgain: string;
  }>;
  error: Readonly<{
    campusHomeLabel: string;
    publicationLabel: string;
    campusHomeHeading: string;
    publicationHeading: string;
    message: string;
    tryAgain: string;
  }>;
}>;

export const campusHomeContent = {
  studentHome: "Student Home",
  loadingStatus: "Loading student content…",
  signOut: "Sign out",
  skipToCampusUpdates: "Skip to campus updates",
  navigation: {
    accessibleName: "Student navigation",
    campusHome: "Campus Home",
    fixtures: "Fixtures",
    results: "Results",
    events: "Events",
  },
  campus: {
    eyebrow: "Your campus",
    heading: "Campus Home",
    introduction:
      "The latest notices and news that your campus has published for you.",
  },
  feed: {
    eyebrow: "Published for you",
    heading: "Campus updates",
    publicationsAccessibleName: "Campus publications",
    empty: "Nothing new has been published for you yet.",
    loadMore: "Load more",
  },
  publicationTypes: {
    notice: "Notice",
    news: "News",
  },
  priority: "Priority",
  publicationDetail: {
    backToCampusHome: "Back to Campus Home",
    universityLabel: (displayName: string) => `University: ${displayName}`,
    prioritySuffix: " · Priority",
  },
  unavailable: {
    campusHomeLabel: "Campus Home",
    heading: "Campus updates are not available for this request.",
    message: "A trusted campus context is required before updates can be shown.",
    tryAgain: "Try again",
  },
  error: {
    campusHomeLabel: "Campus Home",
    publicationLabel: "Publications",
    campusHomeHeading: "We couldn’t load your campus updates.",
    publicationHeading: "We couldn’t load this publication right now.",
    message: "Please try again in a moment.",
    tryAgain: "Try again",
  },
} as const satisfies CampusHomeContent;
