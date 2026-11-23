export type StudentSportsContent = Readonly<{
  brandLabel: string;
  universityAndTimezoneLabel: (displayName: string, timeZone: string) => string;
  navigation: Readonly<{
    accessibleName: string;
    campusHome: string;
    fixtures: string;
    results: string;
  }>;
  filters: Readonly<{
    sport: string;
    competition: string;
    team: string;
    allSports: string;
    allCompetitions: string;
    allTeams: string;
    apply: string;
    clear: string;
  }>;
  fixtures: Readonly<{
    heading: string;
    introduction: string;
    listAccessibleName: string;
    empty: string;
    stateLabel: (state: string) => string;
    matchupVisible: string;
    matchupAccessible: string;
    noteLabel: (reason: string) => string;
  }>;
  results: Readonly<{
    heading: string;
    introduction: string;
    listAccessibleName: string;
    empty: string;
    finalScoreAccessibleName: (homeScore: number, awayScore: number) => string;
    revisionSummary: (revisionNumber: number) => string;
    correctedSuffix: string;
    viewCorrectionHistory: string;
    viewCorrectionHistoryAccessibleName: (
      homeTeam: string,
      awayTeam: string,
      startsAt: string,
    ) => string;
    historyHeading: string;
    historyAccessibleName: string;
    historyRevisionLabel: (revisionNumber: number, score: string) => string;
    correctionReasonLabel: (reason: string) => string;
    historyPaginationAccessibleName: string;
    earlierRevisions: string;
    latestRevisions: string;
    emptyHistory: string;
    emptyEarlierHistory: string;
    invalidHistoryBoundary: string;
  }>;
  retry: Readonly<{
    heading: (surface: "Fixtures" | "Results" | "Correction history") => string;
    message: string;
    tryAgain: string;
  }>;
}>;

export const studentSportsContent = {
  brandLabel: "CampusHub · Sports",
  universityAndTimezoneLabel: (displayName: string, timeZone: string) =>
    `University: ${displayName} · Times shown in ${timeZone}`,
  navigation: {
    accessibleName: "Student sports navigation",
    campusHome: "Campus Home",
    fixtures: "Fixtures",
    results: "Results",
  },
  filters: {
    sport: "Sport",
    competition: "Competition",
    team: "Team",
    allSports: "All sports",
    allCompetitions: "All competitions",
    allTeams: "All teams",
    apply: "Apply filters",
    clear: "Clear filters",
  },
  fixtures: {
    heading: "Fixtures",
    introduction:
      "Browse upcoming and recent fixtures for your campus. Follow and reminder notifications are not part of this release.",
    listAccessibleName: "Fixture list",
    empty: "No fixtures match these filters.",
    stateLabel: (state: string) => `State: ${state}`,
    matchupVisible: "vs",
    matchupAccessible: "versus",
    noteLabel: (reason: string) => `Note: ${reason}`,
  },
  results: {
    heading: "Results",
    introduction:
      "Published final scores for completed Fixtures. Drafts are never shown to students.",
    listAccessibleName: "Published Result list",
    empty: "No published Results match these filters.",
    finalScoreAccessibleName: (homeScore, awayScore) =>
      `Final score: home ${homeScore}, away ${awayScore}`,
    revisionSummary: (revisionNumber: number) =>
      `Final score · Revision ${revisionNumber}`,
    correctedSuffix: " · Corrected ",
    viewCorrectionHistory: "View correction history",
    viewCorrectionHistoryAccessibleName: (
      homeTeam: string,
      awayTeam: string,
      startsAt: string,
    ) =>
      `View correction history for ${homeTeam} vs ${awayTeam}, ${startsAt}`,
    historyHeading: "Correction history",
    historyAccessibleName: "Result revisions",
    historyRevisionLabel: (revisionNumber: number, score: string) =>
      `Revision ${revisionNumber}: ${score}`,
    correctionReasonLabel: (reason: string) => `Reason: ${reason}`,
    historyPaginationAccessibleName: "Correction history pages",
    earlierRevisions: "Earlier revisions",
    latestRevisions: "Latest revisions",
    emptyHistory: "No revisions are available for this published result.",
    emptyEarlierHistory: "No earlier revisions are available before this revision.",
    invalidHistoryBoundary: "This revision page is unavailable. Return to the latest revisions.",
  },
  retry: {
    heading: (surface: "Fixtures" | "Results" | "Correction history") =>
      `We couldn’t load ${surface} right now.`,
    message: "Please try again in a moment.",
    tryAgain: "Try again",
  },
} as const satisfies StudentSportsContent;
