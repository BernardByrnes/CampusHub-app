import { SPORTS_NAME_MAX_LENGTH } from "@/domain/sports/sports";

export function createStudentSportsDateTimeFormatter(
  timeZone: string,
): Intl.DateTimeFormat {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "shortOffset",
  });
}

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
    filterHelp: string;
    listAccessibleName: string;
    empty: string;
    emptyUnfiltered: string;
    emptyAfterPage: string;
    emptyAfterPageUnfiltered: string;
    pageAccessibleName: string;
    nextPage: string;
    firstPage: string;
    invalidPage: string;
    invalidRequest: string;
    statusFilter: string;
    allStatuses: string;
    appliedStateLabel: (state: string) => string;
    stateLabel: (state: string) => string;
    matchupVisible: string;
    matchupAccessible: string;
    noteLabel: (reason: string) => string;
  }>;
  results: Readonly<{
    heading: string;
    introduction: string;
    filterHelp: string;
    listAccessibleName: string;
    empty: string;
    emptyUnfiltered: string;
    emptyAfterPage: string;
    pageAccessibleName: string;
    nextPage: string;
    latestResults: string;
    invalidPage: string;
    invalidRequest: string;
    finalScoreAccessibleName: (homeScore: number, awayScore: number) => string;
    revisionSummary: (revisionNumber: number) => string;
    correctedSuffix: string;
    viewCorrectionHistory: string;
    viewCorrectionHistoryAccessibleName: (
      homeTeam: string,
      awayTeam: string,
      startsAt: string,
      sportName: string,
      competitionName: string,
      venue: string,
    ) => string;
    historyHeading: string;
    historySubtitle: string;
    historyAccessibleName: string;
    historyRevisionLabel: (
      revisionNumber: number,
      homeScore: number,
      awayScore: number,
    ) => string;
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
    backToCampusHome: string;
  }>;
  unavailable: Readonly<{
    heading: (surface: "Fixtures" | "Results" | "Correction history") => string;
    message: string;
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
    filterHelp:
      `Enter full names of up to ${SPORTS_NAME_MAX_LENGTH} characters and match their capitalization. You can use a suggestion or type a name. Leave a field blank to skip that filter.`,
    listAccessibleName: "Fixture list",
    empty: "No fixtures match these filters.",
    emptyUnfiltered: "No fixtures are available right now.",
    emptyAfterPage: "No more fixtures match these filters.",
    emptyAfterPageUnfiltered: "No more fixtures are available.",
    pageAccessibleName: "Fixture pages",
    nextPage: "Next page",
    firstPage: "First page",
    invalidPage: "This fixture page is unavailable. Return to the first page.",
    invalidRequest: "These fixture filters are invalid. Clear filters to start again.",
    statusFilter: "Fixture status",
    allStatuses: "All statuses",
    appliedStateLabel: (state: string) => `Fixture status filter: ${state}`,
    stateLabel: (state: string) => `State: ${state}`,
    matchupVisible: "vs",
    matchupAccessible: "versus",
    noteLabel: (reason: string) => `Note: ${reason}`,
  },
  results: {
    heading: "Results",
    introduction:
      "Published final scores for completed Fixtures. Drafts are never shown to students.",
    filterHelp:
      `Use full names of up to ${SPORTS_NAME_MAX_LENGTH} characters and match their capitalization. Leave a field blank to skip that filter.`,
    listAccessibleName: "Published Result list",
    empty: "No published Results match these filters.",
    emptyUnfiltered: "No published results are available right now.",
    emptyAfterPage: "No more published Results appear after this page.",
    pageAccessibleName: "Results pages",
    nextPage: "Next page",
    latestResults: "Latest results",
    invalidPage:
      "This results page is unavailable. Return to the latest results.",
    invalidRequest:
      "This Results request is invalid. Clear filters or enter new ones and try again.",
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
      sportName: string,
      competitionName: string,
      venue: string,
    ) =>
      `View correction history for ${homeTeam} vs ${awayTeam}, ${startsAt}, ${sportName}, ${competitionName}, ${venue}`,
    historyHeading: "Correction history",
    historySubtitle: "Published Result correction history",
    historyAccessibleName: "Result revisions",
    historyRevisionLabel: (
      revisionNumber: number,
      homeScore: number,
      awayScore: number,
    ) => `Revision ${revisionNumber} · Home ${homeScore}, away ${awayScore}`,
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
    backToCampusHome: "Back to Campus Home",
  },
  unavailable: {
    heading: (surface: "Fixtures" | "Results" | "Correction history") =>
      `${surface} unavailable`,
    message: "We can’t show this page for this request.",
  },
} as const satisfies StudentSportsContent;
