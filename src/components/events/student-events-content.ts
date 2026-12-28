import type { EventParticipationState } from "./event-participation-state";

export type StudentEventsContent = Readonly<{
  campusHome: string;
  postponedFrom: string;
  organiser: string;
  status: Readonly<{
    postponed: string;
    cancelled: string;
    past: string;
    inProgress: string;
    upcoming: string;
  }>;
  list: Readonly<{
    heading: string;
    today: string;
    introduction: string;
    pastIntroduction: string;
    weekIntroduction: string;
    monthIntroduction: string;
    responsesIntroduction: string;
    responsesTab: string;
    responsesEmpty: string;
    responsesSearchEmpty: string;
    responsesIncomplete: string;
    responsesUnavailable: string;
    recordedResponse: (stateLabel: string) => string;
    upcomingTab: string;
    pastTab: string;
    weekTab: string;
    monthTab: string;
    timeFilterLabel: string;
    pastEmpty: string;
    weekEmpty: string;
    monthEmpty: string;
    searchLabel: string;
    searchHelp: string;
    searchButton: string;
    clearSearch: string;
    searchEmpty: string;
    timeZoneLabel: (timeZone: string) => string;
    empty: string;
    starts: string;
    timeRangeSeparator: string;
    venue: string;
  }>;
  detail: Readonly<{
    when: string;
    timeRangeSeparator: string;
    venue: string;
    timeZoneLabel: (timeZone: string) => string;
    about: string;
    backToEvents: string;
    backToPast: string;
    backToWeek: string;
    backToMonth: string;
    backToResponses: string;
    backToNotifications: string;
  }>;
  eventsUnavailable: Readonly<{
    heading: string;
    message: string;
  }>;
  eventsError: Readonly<{
    heading: string;
    message: string;
    detailHeading: string;
    detailMessage: string;
    tryAgain: string;
  }>;
  eventUnavailable: Readonly<{
    heading: string;
    message: string;
    backToEvents: string;
  }>;
  participation: Readonly<{
    heading: string;
    stateLabels: Readonly<Record<EventParticipationState, string>>;
    responseStatus: (stateLabel: string) => string;
    noResponseYet: string;
    loading: string;
    unavailable: string;
    responsesClosed: string;
    savingStatus: string;
    savingButton: string;
    retryingStatus: string;
    retryingButton: string;
    retrySameResponse: (responseLabel: string) => string;
    withdrawResponse: string;
    reloadEvent: string;
    reloadTheEvent: string;
    returnToEvent: string;
    responseNotConfirmed: string;
    retry: Readonly<{
      transportOutcomeUnknown: string;
      currentStatusUnavailable: string;
      invalidRequest: string;
      serverSaveUnconfirmed: string;
    }>;
  }>;
}>;

export const studentEventsContent = {
  campusHome: "Campus Home",
  postponedFrom: "Postponed from",
  organiser: "Organiser",
  status: {
    postponed: "Postponed",
    cancelled: "Cancelled",
    past: "Past event",
    inProgress: "In progress",
    upcoming: "Upcoming",
  },
  list: {
    heading: "Events",
    today: "Today",
    introduction: "Upcoming and in-progress events published for your campus.",
    pastIntroduction: "Recent completed events published for your campus, newest dates first.",
    weekIntroduction: "Listed events that start today or in the next six days, in campus time.",
    monthIntroduction: "Plan around start dates in the loaded upcoming and in-progress list. This is not a complete campus calendar.",
    responsesIntroduction: "Your recorded responses in the loaded upcoming and in-progress events for this university. This is not a complete RSVP history. Postponed events keep their actual event status. Events no longer listed are not included.",
    responsesTab: "My responses",
    responsesEmpty: "No recorded responses in the loaded events.",
    responsesSearchEmpty: "No confirmed responses in the loaded events match your search.",
    responsesIncomplete: "Some response statuses could not be checked. Only confirmed responses are shown.",
    responsesUnavailable: "We could not confirm any responses in the checked list right now. Try again.",
    recordedResponse: (stateLabel: string) => `Your recorded response: ${stateLabel}`,

    upcomingTab: "Upcoming",
    pastTab: "Past events",
    weekTab: "Next 7 days",
    monthTab: "Month planner",
    timeFilterLabel: "Event time",
    pastEmpty: "No recent past events are available.",
    weekEmpty: "No listed events start in the next 7 days.",
    monthEmpty: "No listed events start in this month.",
    searchLabel: "Search listed events",
    searchHelp: "Find by title, venue or organiser within this list.",
    searchButton: "Search",
    clearSearch: "Clear search",
    searchEmpty: "No listed events match your search.",
    timeZoneLabel: (timeZone: string) => `Times shown in ${timeZone}.`,
    empty: "No events are available right now.",
    starts: "Starts:",
    timeRangeSeparator: "to",
    venue: "Venue:",
  },
  detail: {
    when: "When",
    timeRangeSeparator: "to",
    venue: "Venue",
    timeZoneLabel: (timeZone: string) => `Times shown in ${timeZone}.`,
    about: "About this event",
    backToEvents: "Back to Events",
    backToPast: "Back to Past events",
    backToWeek: "Back to Next 7 days",
    backToMonth: "Back to Month planner",
    backToResponses: "Back to My responses",
    backToNotifications: "Back to Notifications",
  },
  eventsUnavailable: {
    heading: "Events unavailable",
    message: "We can’t show events for this request.",
  },
  eventsError: {
    heading: "Events unavailable",
    message: "We couldn’t load events right now.",
    detailHeading: "Event details unavailable",
    detailMessage: "We couldn’t load this event right now.",
    tryAgain: "Try again",
  },
  eventUnavailable: {
    heading: "Event unavailable",
    message: "This event is not available.",
    backToEvents: "Back to Events",
  },
  participation: {
    heading: "Your response",
    stateLabels: {
      going: "Going",
      interested: "Interested",
      withdrawn: "Withdrawn",
    },
    responseStatus: (stateLabel: string) => `Your response: ${stateLabel}.`,
    noResponseYet: "No response yet.",
    loading: "Checking your response…",
    unavailable: "Your response status is unavailable right now.",
    responsesClosed: "Responses are closed for this event.",
    savingStatus: "Saving your response…",
    savingButton: "Saving…",
    retryingStatus: "Retrying your response…",
    retryingButton: "Retrying…",
    retrySameResponse: (responseLabel: string) => `Retry same response: ${responseLabel}`,
    withdrawResponse: "Withdraw response",
    reloadEvent: "Reload event",
    reloadTheEvent: "Reload the event",
    returnToEvent: "Return to event",
    responseNotConfirmed: "We couldn’t confirm that response.",
    retry: {
      transportOutcomeUnknown:
        "We couldn’t confirm whether the save completed. Retry this same response safely.",
      currentStatusUnavailable:
        "We couldn’t confirm that response. Reload the event to check its current status.",
      invalidRequest:
        "We couldn’t confirm that response. Reload the event and try again.",
      serverSaveUnconfirmed:
        "We couldn’t confirm the save. Retry this same response safely.",
    },
  },
} as const satisfies StudentEventsContent;
