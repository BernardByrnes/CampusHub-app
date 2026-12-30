import {
  createElement,
  isValidElement,
  type ReactNode,
} from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/auth/actions", () => ({ signOutAction: vi.fn() }));

import type { EventReadProjection } from "@/application/events/read-events";
import { eventListHref, normalizeEventListSearch, parseEventListCursor } from "./event-list-search";

import {
  EventDetailPage,
  EventUnavailableState,
  EventsErrorState,
  EventsPage,
  EventsUnavailableState,
} from "./event-surfaces";
import {
  createEventParticipationRecoveryState,
  EventParticipationActionMessage,
  EventParticipationControls,
} from "./event-participation-controls";

const {
  mockUseActionState,
  mockUseState,
  mockUseCallback,
  mockUseEffect,
  mockUseRef,
} = vi.hoisted(() => ({
  mockUseActionState: vi.fn(),
  mockUseState: vi.fn(),
  mockUseCallback: vi.fn((callback: unknown) => callback),
  mockUseEffect: vi.fn(),
  mockUseRef: vi.fn(),
}));

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    useActionState: mockUseActionState,
    useState: mockUseState,
    useCallback: mockUseCallback,
    useEffect: mockUseEffect,
    useRef: mockUseRef,
  };
});

vi.mock("@/server/events/student-rsvp-action", () => ({
  changeStudentEventParticipationAction: vi.fn(),
}));

const tenantId = "11111111-1111-4111-8111-111111111111";
const eventId = "22222222-2222-4222-8222-222222222222";
const membershipId = "55555555-5555-4555-8555-555555555555";
const beforeStart = new Date("2026-12-01T08:29:59.999Z");
const retryMessage = "We couldn’t confirm whether the save completed. Retry this same response safely.";
const capturedAttempt = {
  eventId,
  requestedState: "interested" as const,
  expectedParticipationVersion: 15,
  idempotencyKey: "66666666-6666-4666-8666-666666666666",
};
const retryActionState = {
  status: "retry" as const,
  ...capturedAttempt,
  message: retryMessage,
};

beforeEach(() => {
  mockUseActionState.mockImplementation((_action, initialState) => [initialState, vi.fn(), false]);
  mockUseState.mockReturnValue([null, vi.fn()]);
  mockUseEffect.mockImplementation(() => undefined);
  mockUseRef.mockImplementation(() => ({ current: null }));
});

describe("ordinary Event page navigation",()=>{
  const anchor="22222222-2222-4222-8222-222222229999";
  it("accepts a single UUID hint and never carries it into other views",()=>{
    expect(parseEventListCursor(undefined)).toEqual({valid:true,afterId:null});
    expect(parseEventListCursor([anchor,anchor])).toEqual({valid:false});
    expect(parseEventListCursor(anchor)).toEqual({valid:true,afterId:anchor});
    expect(eventListHref("campus-a","past","quiz","",anchor)).toBe("/events?tenant=campus-a&view=past&q=quiz&after="+anchor);
    expect(eventListHref("campus-a","week","quiz","",anchor)).toBe("/events?tenant=campus-a&view=week&q=quiz");
  });
  it("resets the page for new search and preserves both native navigation anchors",()=>{
    const markup=renderToStaticMarkup(createElement(EventsPage,{
      items:[event()],view:"upcoming",now:beforeStart,tenantSlug:"campus-a",tenantDisplayName:"Campus A",tenantTimezone:"UTC",
      pagination:{afterId:anchor,nextAfterId:eventId,previousBeforeId:eventId,complete:true}
    }));
    expect(markup).toContain("aria-label=\"Event pages\"");expect(markup).toContain("More upcoming events");
    expect(markup).toContain("First page");expect(markup).not.toContain("name=\"after\"");expect(markup).not.toContain("name=\"before\"");
    expect(markup).toContain("after="+anchor);expect(markup).toContain("before="+eventId);expect(markup).toContain("Previous page");expect(markup).toContain("across available events");
    const week=renderToStaticMarkup(createElement(EventsPage,{items:[event()],view:"week",now:beforeStart,tenantSlug:"campus-a",tenantDisplayName:"Campus A",tenantTimezone:"UTC"}));
    expect(week).not.toContain("aria-label=\"Event pages\"");
  });
});
function event(
  overrides: Partial<EventReadProjection> = {},
): EventReadProjection {
  return {
    id: eventId,
    tenantId,
    version: 1,
    title: "Welcome gathering",
    description: "Meet the campus community.",
    venue: "Main Hall",
    startsAt: new Date("2026-12-01T08:30:00.000Z"),
    endsAt: new Date("2026-12-01T10:00:00.000Z"),
    campusId: "33333333-3333-4333-8333-333333333333",
    organiserId: null,
    organiserName: null,
    visibility: "MEMBERS",
    rsvpEnabled: false,
    lifecycle: "published",
    postponedFrom: null,
    past: false,
    ...overrides,
  };
}

// Normalize only the approved decorative accent span, preserving all content, IDs and other markup.
const posterText=(markup:string)=>markup.replace(/<span class="cp-poster-accent">([^<]*)<\/span>/g,"$1");
function visibleTextForId(markup: string, id: string): string | undefined {
  const openingTag = Array.from(
    markup.matchAll(/<([a-z][\w-]*)\b[^>]*>/g),
  ).find((match) => new RegExp(`\\bid="${id}"`).test(match[0]));
  if (!openingTag || openingTag.index === undefined) return undefined;

  const tagName = openingTag[1];
  if (!tagName) return undefined;

  const elementTags = new RegExp(`<${tagName}\\b[^>]*>|</${tagName}>`, "g");
  elementTags.lastIndex = openingTag.index + openingTag[0].length;
  let depth = 1;
  let tag = elementTags.exec(markup);

  while (tag) {
    if (tag[0].startsWith("</")) {
      depth -= 1;
      if (depth === 0) {
        return markup
          .slice(openingTag.index + openingTag[0].length, tag.index)
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim();
      }
    } else {
      depth += 1;
    }
    tag = elementTags.exec(markup);
  }

  return undefined;
}

function renderReadyParticipationControls(
  actionState: unknown,
  pending: boolean,
  previousState: "going" | "interested" | "withdrawn" | null = "going",
): string {
  mockUseActionState.mockReturnValue([actionState, vi.fn(), pending]);
  return renderToStaticMarkup(
    createElement(EventParticipationControls, {
      eventId,
      tenantSlug: "campus-a",
      participation: {
        status: "READY",
        state: previousState,
        participationVersion: 12,
        idempotencyKey: "33333333-3333-4333-8333-333333333333",
      },
      canRespond: true,
    }),
  );
}

function renderWithRsvpFocusEffect(
  actionState: unknown,
  pending: boolean,
  status: HTMLParagraphElement,
  submitter: HTMLElement | null,
  retryButton: HTMLButtonElement | null = null,
): () => void {
  mockUseRef.mockReset();
  mockUseRef
    .mockReturnValueOnce({ current: submitter })
    .mockReturnValueOnce({ current: status })
    .mockReturnValueOnce({ current: retryButton });

  let settledEffect: (() => void) | undefined;
  mockUseEffect.mockReset();
  mockUseEffect.mockImplementation((effect: () => void) => {
    settledEffect = effect;
  });

  renderReadyParticipationControls(actionState, pending);
  if (!settledEffect) {
    throw new Error("RSVP focus restoration effect was not registered.");
  }
  return settledEffect;
}

function renderWithTransportRecoveryFocusEffect(
  submitter: HTMLElement | null,
  retryButton: HTMLButtonElement | null,
  canRespond = true,
): Readonly<{ html: string; effect: () => void }> {
  mockUseRef.mockReset();
  mockUseRef
    .mockReturnValueOnce({ current: submitter })
    .mockReturnValueOnce({ current: retryButton });

  let recoveryEffect: (() => void) | undefined;
  mockUseEffect.mockReset();
  mockUseEffect.mockImplementation((effect: () => void) => {
    recoveryEffect = effect;
  });

  const html = renderParticipationRecoveryFallback(
    { status: "idle" },
    false,
    canRespond,
  );
  if (!recoveryEffect) {
    throw new Error("RSVP transport-recovery focus effect was not registered.");
  }
  return { html, effect: recoveryEffect };
}

function renderParticipationRecoveryFallback(
  actionState: unknown,
  pending: boolean,
  canRespond = true,
  capturedResponseState: "going" | "interested" | "withdrawn" = capturedAttempt.requestedState,
): string {
  mockUseActionState.mockReturnValue([actionState, vi.fn(), pending]);
  mockUseState.mockReturnValue([
    { ...capturedAttempt, requestedState: capturedResponseState },
    vi.fn(),
  ]);

  const boundary = EventParticipationControls({
    eventId,
    tenantSlug: "campus-a",
    participation: {
      status: "READY",
      state: "going",
      participationVersion: 12,
      idempotencyKey: "33333333-3333-4333-8333-333333333333",
    },
    canRespond,
  });
  if (!isValidElement(boundary)) {
    throw new Error("Event participation boundary was not rendered.");
  }

  const fallback = (boundary.props as { fallback?: ReactNode }).fallback;
  if (!isValidElement(fallback)) {
    throw new Error("Event participation recovery fallback was not rendered.");
  }

  return renderToStaticMarkup(fallback);
}

function expectRecoveryStatusRegion(
  html: string,
  className: string,
  expectedText: string,
) {
  const regions = Array.from(
    html.matchAll(
      /<p\b(?=[^>]*\brole="status")(?=[^>]*\bclass="([^"]*)")[^>]*>([\s\S]*?)<\/p>/g,
    ),
  );

  expect(regions).toHaveLength(1);
  expect(regions[0]?.[1]).toBe(className);
  expect(regions[0]?.[2]).toBe(expectedText);
  expect(html.match(/Retrying your response…/g) ?? []).toHaveLength(
    expectedText === "" ? 0 : 1,
  );
}

function expectSavingStatusRegion(html: string, expectedText: string) {
  const regions = Array.from(
    html.matchAll(
      /<p\b(?=[^>]*\brole="status")(?=[^>]*\bclass="(?:sr-only|mt-4 text-sm text-slate-700)")[^>]*>([^<]*)<\/p>/g,
    ),
  );

  expect(regions).toHaveLength(1);
  expect(regions[0]?.[1]).toBe(expectedText);
  expect(html.match(/Saving your response…/g) ?? []).toHaveLength(expectedText === "" ? 0 : 1);
}

function expectCurrentResponseStatusRegion(html: string, expectedText: string): string {
  const region = html.match(
    /<p\b(?=[^>]*\baria-live="polite")(?=[^>]*\brole="status")(?=[^>]*\btabindex="-1")[^>]*>([\s\S]*?)<\/p>/,
  );

  expect(region).toBeDefined();
  expect(region?.[1]).toBe(expectedText);
  return region?.[0] ?? "";
}

describe("Student Event presentation", () => {
  it("keeps the saving status region mounted while idle and during initial submission", () => {
    const idleHtml = renderReadyParticipationControls({ status: "idle" }, false);
    expectSavingStatusRegion(idleHtml, "");

    const submittingHtml = renderReadyParticipationControls({ status: "idle" }, true);
    expectSavingStatusRegion(submittingHtml, "Saving your response…");
    expect(submittingHtml.match(/<button\b/g)).toHaveLength(2);
    expect(submittingHtml.match(/<button\b[^>]*disabled=""/g)).toHaveLength(2);
    expect(submittingHtml).toMatch(
      /<button\b(?=[^>]*\bdisabled="")[^>]*>Interested<\/button>/,
    );
    expect(submittingHtml).toMatch(
      /<button\b(?=[^>]*\bdisabled="")[^>]*>Withdraw response<\/button>/,
    );
  });

  it("shows one retry failure alert with the original retry fields", () => {
    const html = renderReadyParticipationControls(retryActionState, false);

    expectCurrentResponseStatusRegion(html, "");
    expect(html).not.toContain("Your response: Going.");
    expectSavingStatusRegion(html, "");
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    expect(html.match(new RegExp(retryMessage, "g"))).toHaveLength(1);
    expect(html.match(/<button\b/g)).toHaveLength(1);
    expect(html).toContain(">Retry same response: Interested</button>");
    expect(html).toContain(`<input type="hidden" name="eventId" value="${eventId}"/>`);
    expect(html).toContain('<input type="hidden" name="expectedParticipationVersion" value="15"/>');
    expect(html).toContain(`<input type="hidden" name="idempotencyKey" value="${retryActionState.idempotencyKey}"/>`);
    expect(html).toContain('value="interested" name="requestedState"');
  });

  it("labels each retry with the response carried by its requestedState button", () => {
    const retries = [
      { requestedState: "going" as const, label: "Going" },
      { requestedState: "interested" as const, label: "Interested" },
      { requestedState: "withdrawn" as const, label: "Withdraw response" },
    ];

    function expectRetryButton(html: string, requestedState: typeof retries[number]["requestedState"], label: string) {
      const button = html.match(/<button\b[^>]*>[^<]*<\/button>/)?.[0];

      expect(button).toBeDefined();
      expect(button).toContain('name="requestedState"');
      expect(button).toContain(`value="${requestedState}"`);
      expect(button).toContain(`>Retry same response: ${label}</button>`);
    }

    for (const { requestedState, label } of retries) {
      const actionRetryHtml = renderReadyParticipationControls(
        { ...retryActionState, requestedState },
        false,
      );
      const recoveryRetryHtml = renderParticipationRecoveryFallback(
        { status: "idle" },
        false,
        true,
        requestedState,
      );

      expectRetryButton(actionRetryHtml, requestedState, label);
      expectRetryButton(recoveryRetryHtml, requestedState, label);
    }
  });

  it("omits the empty-response label during a retry when no response was loaded", () => {
    const html = renderReadyParticipationControls(retryActionState, false, null);

    expectCurrentResponseStatusRegion(html, "");
    expect(html).not.toContain("No response yet.");
    expect(html).toContain(retryMessage);
  });

  it("clears the retry alert and shows one saving status while the retry is pending", () => {
    const html = renderReadyParticipationControls(retryActionState, true);

    expectCurrentResponseStatusRegion(html, "");
    expect(html).not.toContain("Your response: Going.");
    expect(html).not.toContain(retryMessage);
    expect(html.match(/role="alert"/g) ?? []).toHaveLength(0);
    expectSavingStatusRegion(html, "Saving your response…");
    expect(html).toContain(">Saving…</button>");
    expect(html.match(/<button\b[^>]*disabled=""/g)).toHaveLength(1);
    expect(html).toContain(`<input type="hidden" name="eventId" value="${eventId}"/>`);
    expect(html).toContain('<input type="hidden" name="expectedParticipationVersion" value="15"/>');
    expect(html).toContain(`<input type="hidden" name="idempotencyKey" value="${retryActionState.idempotencyKey}"/>`);
    expect(html).toContain('value="interested" name="requestedState"');
  });

  it("omits the stale response during refresh and offers the tenant-scoped reload", () => {
    const refreshMessage = "We couldn’t confirm that response. Reload the event to check its current status.";
    const html = renderReadyParticipationControls(
      { status: "refresh", eventId, message: refreshMessage },
      false,
    );

    expectCurrentResponseStatusRegion(html, "");
    expect(html).not.toContain("Your response: Going.");
    expect(html).not.toContain("No response yet.");
    expect(html).toContain(refreshMessage);
    const reloadLink = html.match(/<a\b[^>]*>Reload event<\/a>/)?.[0];
    expect(reloadLink).toBeDefined();
    expect(reloadLink).toContain(`href="/events/${eventId}?tenant=campus-a"`);
  });

  it("shows a confirmed response in the existing response status region", () => {
    const html = renderReadyParticipationControls(
      {
        status: "confirmed",
        eventId,
        state: "interested",
        participationVersion: 16,
        idempotencyKey: "77777777-7777-4777-8777-777777777777",
      },
      false,
    );

    const responseStatus = expectCurrentResponseStatusRegion(html, "Your response: Interested.");
    expect(responseStatus).toContain('tabindex="-1"');
    expect(responseStatus).toContain("focus-visible:outline-2");
    expect(responseStatus).toContain("focus-visible:outline-offset-2");
    expect(responseStatus).toContain("focus-visible:outline-slate-950");
    expect(html).not.toContain("Your response: Going.");
  });

  it("restores focus after a confirmed response only when the submitted button was focused and removed", () => {
    const body = {} as HTMLElement;
    const otherControl = {} as HTMLElement;
    const confirmedActionState = {
      status: "confirmed",
      eventId,
      state: "interested",
      participationVersion: 16,
      idempotencyKey: "77777777-7777-4777-8777-777777777777",
    };

    function syntheticStatus(activeElement: HTMLElement) {
      return {
        ownerDocument: { activeElement, body },
        focus: vi.fn(),
      } as unknown as HTMLParagraphElement;
    }

    function disconnectedSubmitter() {
      return {
        isConnected: false,
        ownerDocument: { activeElement: body },
      } as unknown as HTMLElement;
    }

    const confirmedStatus = syntheticStatus(body);
    const confirmedEffect = renderWithRsvpFocusEffect(
      confirmedActionState,
      false,
      confirmedStatus,
      disconnectedSubmitter(),
    );
    confirmedEffect();
    confirmedEffect();
    expect(confirmedStatus.focus).toHaveBeenCalledTimes(1);

    const focusElsewhereStatus = syntheticStatus(otherControl);
    renderWithRsvpFocusEffect(
      confirmedActionState,
      false,
      focusElsewhereStatus,
      disconnectedSubmitter(),
    )();
    expect(focusElsewhereStatus.focus).not.toHaveBeenCalled();

    const pendingStatus = syntheticStatus(body);
    renderWithRsvpFocusEffect(
      confirmedActionState,
      true,
      pendingStatus,
      disconnectedSubmitter(),
    )();
    expect(pendingStatus.focus).not.toHaveBeenCalled();

    const failedStatus = syntheticStatus(body);
    renderWithRsvpFocusEffect(
      retryActionState,
      false,
      failedStatus,
      disconnectedSubmitter(),
    )();
    expect(failedStatus.focus).not.toHaveBeenCalled();

    const initialStatus = syntheticStatus(body);
    renderWithRsvpFocusEffect(
      { status: "idle" },
      false,
      initialStatus,
      disconnectedSubmitter(),
    )();
    expect(initialStatus.focus).not.toHaveBeenCalled();

    const uncapturedStatus = syntheticStatus(body);
    renderWithRsvpFocusEffect(
      confirmedActionState,
      false,
      uncapturedStatus,
      null,
    )();
    expect(uncapturedStatus.focus).not.toHaveBeenCalled();
  });

  it("moves focus to an enabled action-returned retry once when focus falls to the document body", () => {
    const body = {} as HTMLElement;
    const otherControl = {} as HTMLElement;

    function syntheticStatus(activeElement: HTMLElement) {
      return {
        ownerDocument: { activeElement, body },
        focus: vi.fn(),
      } as unknown as HTMLParagraphElement;
    }

    function capturedSubmitter(isConnected: boolean) {
      return {
        isConnected,
        ownerDocument: { activeElement: body },
      } as unknown as HTMLElement;
    }

    function syntheticRetryButton(
      activeElement: HTMLElement,
      isConnected = true,
      disabled = false,
    ) {
      return {
        ownerDocument: { activeElement, body },
        isConnected,
        disabled,
        focus: vi.fn(),
      } as unknown as HTMLButtonElement;
    }

    const initialRetryStatus = syntheticStatus(body);
    const initialRetryButton = syntheticRetryButton(body);
    const initialRetryEffect = renderWithRsvpFocusEffect(
      retryActionState,
      false,
      initialRetryStatus,
      capturedSubmitter(false),
      initialRetryButton,
    );
    initialRetryEffect();
    initialRetryEffect();
    expect(initialRetryButton.focus).toHaveBeenCalledTimes(1);
    expect(initialRetryStatus.focus).not.toHaveBeenCalled();

    const resubmittedRetryButton = syntheticRetryButton(body);
    const resubmittedRetryEffect = renderWithRsvpFocusEffect(
      retryActionState,
      false,
      syntheticStatus(body),
      capturedSubmitter(true),
      resubmittedRetryButton,
    );
    resubmittedRetryEffect();
    resubmittedRetryEffect();
    expect(resubmittedRetryButton.focus).toHaveBeenCalledTimes(1);

    const pendingRetryButton = syntheticRetryButton(body);
    renderWithRsvpFocusEffect(
      retryActionState,
      true,
      syntheticStatus(body),
      capturedSubmitter(false),
      pendingRetryButton,
    )();
    expect(pendingRetryButton.focus).not.toHaveBeenCalled();

    const otherControlRetryButton = syntheticRetryButton(otherControl);
    renderWithRsvpFocusEffect(
      retryActionState,
      false,
      syntheticStatus(otherControl),
      capturedSubmitter(false),
      otherControlRetryButton,
    )();
    expect(otherControlRetryButton.focus).not.toHaveBeenCalled();

    const uncapturedRetryButton = syntheticRetryButton(body);
    renderWithRsvpFocusEffect(
      retryActionState,
      false,
      syntheticStatus(body),
      null,
      uncapturedRetryButton,
    )();
    expect(uncapturedRetryButton.focus).not.toHaveBeenCalled();

    const missingRetryButtonStatus = syntheticStatus(body);
    renderWithRsvpFocusEffect(
      retryActionState,
      false,
      missingRetryButtonStatus,
      capturedSubmitter(false),
    )();
    expect(missingRetryButtonStatus.focus).not.toHaveBeenCalled();

    const disconnectedRetryButton = syntheticRetryButton(body, false);
    renderWithRsvpFocusEffect(
      retryActionState,
      false,
      syntheticStatus(body),
      capturedSubmitter(false),
      disconnectedRetryButton,
    )();
    expect(disconnectedRetryButton.focus).not.toHaveBeenCalled();

    const disabledRetryButton = syntheticRetryButton(body, true, true);
    renderWithRsvpFocusEffect(
      retryActionState,
      false,
      syntheticStatus(body),
      capturedSubmitter(false),
      disabledRetryButton,
    )();
    expect(disabledRetryButton.focus).not.toHaveBeenCalled();
  });

  it("moves focus to the transport-recovery retry once when focus falls to the document body", () => {
    const body = {} as HTMLElement;
    const otherControl = {} as HTMLElement;

    type FocusDocument = { body: HTMLElement; activeElement: HTMLElement };

    function focusDocument(activeElement = body): FocusDocument {
      return { body, activeElement };
    }

    function capturedSubmitter(ownerDocument: FocusDocument) {
      return {
        isConnected: false,
        ownerDocument,
      } as unknown as HTMLElement;
    }

    function syntheticRetryButton(
      ownerDocument: FocusDocument,
      isConnected = true,
      disabled = false,
    ) {
      const button = {
        ownerDocument: ownerDocument as unknown as Document,
        isConnected,
        disabled,
        focus: vi.fn(),
      };
      button.focus.mockImplementation(() => {
        ownerDocument.activeElement = button as unknown as HTMLElement;
      });
      return button as unknown as HTMLButtonElement;
    }

    const retryDocument = focusDocument();
    const retryButton = syntheticRetryButton(retryDocument);
    const { html, effect } = renderWithTransportRecoveryFocusEffect(
      capturedSubmitter(retryDocument),
      retryButton,
    );
    expect(html).toContain(">Retry same response: Interested</button>");
    effect();
    effect();
    expect(retryButton.focus).toHaveBeenCalledTimes(1);
    expect(retryDocument.activeElement).toBe(retryButton);

    const otherControlDocument = focusDocument(otherControl);
    const otherControlRetryButton = syntheticRetryButton(otherControlDocument);
    renderWithTransportRecoveryFocusEffect(
      capturedSubmitter(otherControlDocument),
      otherControlRetryButton,
    ).effect();
    expect(otherControlRetryButton.focus).not.toHaveBeenCalled();
    expect(otherControlDocument.activeElement).toBe(otherControl);

    const uncapturedDocument = focusDocument();
    const uncapturedRetryButton = syntheticRetryButton(uncapturedDocument);
    renderWithTransportRecoveryFocusEffect(
      null,
      uncapturedRetryButton,
    ).effect();
    expect(uncapturedRetryButton.focus).not.toHaveBeenCalled();
    expect(uncapturedDocument.activeElement).toBe(body);

    const missingButtonDocument = focusDocument();
    renderWithTransportRecoveryFocusEffect(
      capturedSubmitter(missingButtonDocument),
      null,
    ).effect();
    expect(missingButtonDocument.activeElement).toBe(body);

    const reloadOnlyDocument = focusDocument();
    const reloadOnly = renderWithTransportRecoveryFocusEffect(
      capturedSubmitter(reloadOnlyDocument),
      null,
      false,
    );
    expect(reloadOnly.html).toContain("Reload the event");
    expect(reloadOnly.html).not.toContain("Retry same response");
    reloadOnly.effect();
    expect(reloadOnlyDocument.activeElement).toBe(body);

    const disconnectedDocument = focusDocument();
    const disconnectedRetryButton = syntheticRetryButton(disconnectedDocument, false);
    renderWithTransportRecoveryFocusEffect(
      capturedSubmitter(disconnectedDocument),
      disconnectedRetryButton,
    ).effect();
    expect(disconnectedRetryButton.focus).not.toHaveBeenCalled();
    expect(disconnectedDocument.activeElement).toBe(body);

    const disabledDocument = focusDocument();
    const disabledRetryButton = syntheticRetryButton(disabledDocument, true, true);
    renderWithTransportRecoveryFocusEffect(
      capturedSubmitter(disabledDocument),
      disabledRetryButton,
    ).effect();
    expect(disabledRetryButton.focus).not.toHaveBeenCalled();
    expect(disabledDocument.activeElement).toBe(body);
  });

  it("announces retry progress in the actual transport-recovery fallback", () => {
    const idleHtml = renderParticipationRecoveryFallback({ status: "idle" }, false);

    expectRecoveryStatusRegion(idleHtml, "sr-only", "");
    expect(idleHtml.match(/role="alert"/g)).toHaveLength(1);
    expect(idleHtml).toContain(retryMessage);
    expect(idleHtml).toContain(">Retry same response: Interested</button>");

    const pendingHtml = renderParticipationRecoveryFallback(
      { status: "idle" },
      true,
    );

    expectRecoveryStatusRegion(
      pendingHtml,
      "text-sm text-slate-700",
      "Retrying your response…",
    );
    expect(pendingHtml.match(/role="alert"/g) ?? []).toHaveLength(0);
    expect(pendingHtml).not.toContain(retryMessage);
    expect(pendingHtml.match(/<button\b[^>]*disabled=""/g)).toHaveLength(1);
    expect(pendingHtml).toContain(">Retrying…</button>");
    expect(pendingHtml).toContain(
      '<input type="hidden" name="eventId" value="' + capturedAttempt.eventId + '"/>',
    );
    expect(pendingHtml).toContain(
      '<input type="hidden" name="expectedParticipationVersion" value="15"/>',
    );
    expect(pendingHtml).toContain(
      '<input type="hidden" name="idempotencyKey" value="' +
        capturedAttempt.idempotencyKey +
        '"/>',
    );
    expect(pendingHtml).toContain('value="interested" name="requestedState"');
  });

  it("reloads a closed event from the transport-recovery fallback", () => {
    const html = renderParticipationRecoveryFallback(
      { status: "idle" },
      false,
      false,
    );

    expect(html).toContain("Responses are closed for this event.");
    expect(html).toContain(
      "We couldn’t confirm that response. Reload the event to check its current status.",
    );
    const reloadLink = html.match(/<a\b[^>]*>Reload event<\/a>/)?.[0];
    expect(reloadLink).toBeDefined();
    expect(reloadLink).toContain(
      `href="/events/${eventId}?tenant=campus-a"`,
    );
    expect(reloadLink).toContain("min-h-11");
    expect(reloadLink).toContain("min-w-11");
    expect(reloadLink).toContain("focus-visible:outline-2");
    expect(reloadLink).toContain("focus-visible:outline-offset-4");
    expect(reloadLink).toContain("focus-visible:outline-slate-950");
    expect(html).not.toContain(retryMessage);
    expect(html).not.toContain("Retry same response");
    expect(html).not.toContain("Retrying your response…");
    expect(html.match(/<button\b/g) ?? []).toHaveLength(0);
    expect(html.match(/<form\b/g) ?? []).toHaveLength(0);
    expect(html).not.toContain('name="eventId"');
    expect(html).not.toContain('name="expectedParticipationVersion"');
    expect(html).not.toContain('name="idempotencyKey"');
    expect(html).not.toContain('name="requestedState"');
  });

  it("keeps closure and refresh feedback when a closed recovery action refreshes", () => {
    const refreshMessage = "This response changed on another request.";
    const html = renderParticipationRecoveryFallback(
      { status: "refresh", eventId, message: refreshMessage },
      false,
      false,
    );

    expect(html).toContain("Responses are closed for this event.");
    expect(html).toContain(refreshMessage);
    expect(html).toContain(
      `href="/events/${eventId}?tenant=campus-a"`,
    );
    expect(html).not.toContain(retryMessage);
    expect(html).not.toContain("Retry same response");
    expect(html).not.toContain("Retrying your response…");
    expect(html.match(/<button\b/g) ?? []).toHaveLength(0);
    expect(html.match(/<form\b/g) ?? []).toHaveLength(0);
    expect(html).not.toContain('name="eventId"');
    expect(html).not.toContain('name="expectedParticipationVersion"');
    expect(html).not.toContain('name="idempotencyKey"');
    expect(html).not.toContain('name="requestedState"');
  });

  it("retains the exact submitted response for an uncertain transport failure", () => {
    const submission = new FormData();
    submission.set("eventId", eventId);
    submission.set("requestedState", "interested");
    submission.set("expectedParticipationVersion", "15");
    submission.set("idempotencyKey", "66666666-6666-4666-8666-666666666666");

    expect(createEventParticipationRecoveryState(submission)).toEqual({
      status: "retry",
      eventId,
      requestedState: "interested",
      expectedParticipationVersion: 15,
      idempotencyKey: "66666666-6666-4666-8666-666666666666",
      message: "We couldn’t confirm whether the save completed. Retry this same response safely.",
    });
  });

  it("requires a reload when an uncertain submission cannot be safely reconstructed", () => {
    const submission = new FormData();
    submission.set("eventId", eventId);
    submission.set("requestedState", "interested");
    submission.set("expectedParticipationVersion", "15");

    expect(createEventParticipationRecoveryState(submission)).toEqual({
      status: "refresh",
      eventId,
      message: "We couldn’t confirm that response. Reload the event to check its current status.",
    });
  });

  it("keeps retry and current-status RSVP messages on their existing native status paths", () => {
    const retryHtml = renderToStaticMarkup(
      createElement(EventParticipationActionMessage, {
        state: retryActionState,
        eventId,
        tenantSlug: "campus-a",
      }),
    );
    expect(retryHtml).toContain(retryMessage);
    expect(retryHtml).toContain('aria-live="polite"');
    expect(retryHtml).toContain('role="status"');

    const refreshHtml = renderToStaticMarkup(
      createElement(EventParticipationActionMessage, {
        state: {
          status: "refresh",
          eventId,
          message: "We couldn’t confirm that response. Reload the event to check its current status.",
        },
        eventId,
        tenantSlug: "campus-a",
      }),
    );
    expect(refreshHtml).toContain("We couldn’t confirm that response.");
    expect(refreshHtml).toContain(">Reload event</a>");
    expect(refreshHtml).toContain(
      `href="/events/${eventId}?tenant=campus-a"`,
    );
  });

  it("offers an accessible native current-page retry for temporary Event errors", () => {
    const html = renderToStaticMarkup(createElement(EventsErrorState));

    expect(html).toContain("We couldn’t load events right now.");
    expect(html).toMatch(/<a href=""[^>]*>Try again<\/a>/);
    const campusHomeLink = html.match(/<a\b[^>]*>Campus Home<\/a>/)?.[0];
    expect(campusHomeLink).toBeDefined();
    expect(campusHomeLink).toContain("href=\"/\"");
    expect(html.match(/<a\b/g)).toHaveLength(2);
    expect(campusHomeLink).toContain("min-h-11");
    expect(campusHomeLink).toContain("min-w-11");
    expect(campusHomeLink).toContain("focus-visible:outline-2");
    expect(campusHomeLink).toContain("focus-visible:outline-offset-4");
    expect(campusHomeLink).toContain("focus-visible:outline-slate-950");
    expect(html).not.toContain("PRIVATE_TENANT_HINT_CANARY");
    expect(html).not.toContain("PRIVATE_QUERY_HINT_CANARY");
  });

  it("offers a focusable scoped Back to Events link on a resolved detail error", () => {
    const html = renderToStaticMarkup(
      createElement(EventsErrorState, { returnToEventsTenantSlug: "campus-a" }),
    );
    const backToEventsLink = html.match(/<a\b[^>]*>Back to Events<\/a>/)?.[0];

    expect(backToEventsLink).toBeDefined();
    expect(backToEventsLink).toContain('href="/events?tenant=campus-a"');
    expect(backToEventsLink).toContain("min-h-11");
    expect(backToEventsLink).toContain("min-w-11");
    expect(backToEventsLink).toContain("focus-visible:outline-2");
    expect(backToEventsLink).toContain("focus-visible:outline-offset-4");
    expect(backToEventsLink).toContain("focus-visible:outline-slate-950");
  });

  it("offers a focusable Campus Home link on the generic unavailable state", () => {
    const html = renderToStaticMarkup(createElement(EventsUnavailableState));
    const campusHomeLink = html.match(/<a\b[^>]*>Campus Home<\/a>/)?.[0];

    expect(html).toContain("Events unavailable");
    expect(html).toContain("We can’t show events for this request.");
    expect(campusHomeLink).toBeDefined();
    expect(campusHomeLink).toContain('href="/"');
    expect(html.match(/<a\b/g)).toHaveLength(1);
    expect(campusHomeLink).toContain("min-h-11");
    expect(campusHomeLink).toContain("min-w-11");
    expect(campusHomeLink).toContain("focus-visible:outline-2");
    expect(campusHomeLink).toContain("focus-visible:outline-offset-4");
    expect(campusHomeLink).toContain("focus-visible:outline-slate-950");
    expect(html).not.toContain("?tenant=");
    expect(html).not.toContain(eventId);
  });


  it("uses the approved actual poster with genuine category only and unchanged read-only route semantics", () => {
    const title="Welcoming campus orientation";
    const args={items:[event({title})], now:beforeStart,tenantSlug:"campus-a",tenantDisplayName:"Campus A",tenantTimezone:"Africa/Kampala",localReadOnlyProof:true};
    const generic=renderToStaticMarkup(createElement(EventsPage,args));
    expect(generic).toContain('cp-ticket cp-live-ticket');expect(generic).toContain('cp-generic-event-art');expect(generic).toContain('Campus event');expect(generic).not.toContain('data-category=');expect(generic).not.toContain('Propose an event');
    expect(visibleTextForId(generic,"event-title-"+eventId)).toBe(title);
    expect(generic).toContain('href="/events/'+eventId+'?tenant=campus-a"');
    const actual=renderToStaticMarkup(createElement(EventsPage,{...args,localReadOnlyProof:false,eventCategories:{[eventId]:{category:"arts",customCategory:null}},proposalAccess:{canReview:false}}));
    expect(actual).toContain('data-category="music"');expect(actual).toContain('data-art="music"');expect(actual).toContain('Music &amp; Arts');expect(actual).not.toContain('cp-generic-event-art');
    expect(actual).toContain('Propose an event');
  });
  it("renders the eligible Event projection with Tenant links and an empty state", () => {
    const html = renderToStaticMarkup(
      createElement(EventsPage, {
        items: [event()],
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
      }),
    );

    expect(html).toContain("Events");
    expect(html).toContain("Campus A");
    expect(html).toContain("Campus Home");
    expect(posterText(html)).toContain("Welcome gathering");
    expect(html).toMatch(/<ul\b(?=[^>]*\brole="list")[^>]*>/);
    expect(html).toContain("Main Hall");
    expect(html).toContain("Upcoming and in-progress events published for your campus.");
    expect(html).toContain("Times shown in Africa/Kampala.");
    expect(html).toContain("Starts:");
    expect(html).toContain("Venue:");
    expect(html).toContain("href=\"/events/22222222-2222-4222-8222-222222222222?tenant=campus-a\"");
    expect(html).toContain("href=\"/?tenant=campus-a\"");
    expect(html).toContain("Africa/Kampala");

    const emptyHtml = renderToStaticMarkup(
      createElement(EventsPage, {
        items: [],
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
      }),
    );
    expect(emptyHtml).toContain("No events are available right now.");
  });

  it("preserves multiline venue directions on the list and detail", () => {
    const venue = "Great Hall\nEntrance B\r\n  Ask for <Desk A> & show your pass.";
    const projection = event({ venue });
    const listHtml = renderToStaticMarkup(
      createElement(EventsPage, {
        items: [projection],
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
      }),
    );
    const detailHtml = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: projection,
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: {
          status: "READY",
          state: "going",
          participationVersion: 2,
          idempotencyKey: "33333333-3333-4333-8333-333333333333",
        },
      }),
    );
    const escapedVenue =
      "Great Hall\nEntrance B\r\n  Ask for &lt;Desk A&gt; &amp; show your pass.";
    const venueId = `event-venue-${projection.id}`;
    const listVenue = listHtml.match(
      new RegExp(`<p id="${venueId}" class="([^"]*)">([\\s\\S]*?)</p>`),
    );
    const detailVenue = detailHtml.match(
      /<dt class="font-semibold text-slate-950">Venue<\/dt><dd class="([^"]*)">([\s\S]*?)<\/dd>/,
    );
    const eventLink = Array.from(listHtml.matchAll(/<a\b[^>]*>/g), ([tag]) => tag).find(
      (tag) => tag.includes(`href="/events/${projection.id}?tenant=campus-a"`),
    );

    expect(listVenue).toBeDefined();
    expect(listVenue?.[1]).toContain("whitespace-pre-wrap");
    expect(listVenue?.[1]).toContain("wrap-anywhere");
    expect(listVenue?.[2]).toMatch(/^<svg aria-hidden="true"[^>]*>[\s\S]*?<\/svg><span>/);
    expect(listVenue?.[2]?.replace(/^<svg aria-hidden="true"[^>]*>[\s\S]*?<\/svg><span>/,"").replace(/<\/span>$/,"")).toBe(
      `<span class="font-semibold">Venue:</span> ${escapedVenue}`,
    );
    expect(detailVenue).toBeDefined();
    expect(detailVenue?.[1]).toContain("whitespace-pre-wrap");
    expect(detailVenue?.[1]).toContain("wrap-anywhere");
    expect(detailVenue?.[2]).toBe(escapedVenue);
    expect(eventLink).toBeDefined();
    expect(eventLink).toContain(`href="/events/${projection.id}?tenant=campus-a"`);
    expect(eventLink).toContain(
      `aria-labelledby="event-title-${projection.id} event-schedule-${projection.id} ${venueId}"`,
    );
  });

  it("distinguishes same-title Events by their university-local schedule and venue", () => {
    const firstEvent = event({
      id: "77777777-7777-4777-8777-777777777777",
      startsAt: new Date("2026-12-02T08:30:00.000Z"),
      endsAt: new Date("2026-12-02T10:00:00.000Z"),
      venue: "North Hall",
    });
    const secondEvent = event({
      id: "88888888-8888-4888-8888-888888888888",
      startsAt: new Date("2026-12-03T14:45:00.000Z"),
      endsAt: new Date("2026-12-03T16:15:00.000Z"),
      venue: "East Courtyard",
    });
    const html = renderToStaticMarkup(
      createElement(EventsPage, {
        items: [firstEvent, secondEvent],
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
      }),
    );
    const eventLinks = Array.from(
      html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g),
      (match) => match[0],
    ).filter((link) => link.includes('href="/events/'));

    expect(firstEvent.title).toBe(secondEvent.title);
    expect(firstEvent.id).not.toBe(secondEvent.id);
    expect(firstEvent.startsAt).not.toEqual(secondEvent.startsAt);
    expect(firstEvent.venue).not.toBe(secondEvent.venue);
    expect(eventLinks).toHaveLength(2);

    for (const entry of [
      {
        event: firstEvent,
        scheduleText:
          "Starts: Wed, 2 Dec 2026, 11:30 GMT+3 to Wed, 2 Dec 2026, 13:00 GMT+3",
      },
      {
        event: secondEvent,
        scheduleText:
          "Starts: Thu, 3 Dec 2026, 17:45 GMT+3 to Thu, 3 Dec 2026, 19:15 GMT+3",
      },
    ]) {
      const titleId = `event-title-${entry.event.id}`;
      const scheduleId = `event-schedule-${entry.event.id}`;
      const venueId = `event-venue-${entry.event.id}`;
      const destination = `/events/${entry.event.id}?tenant=campus-a`;
      const link = eventLinks.find((candidate) =>
        candidate.includes(`href="${destination}"`),
      );

      expect(link).toBeDefined();
      expect(link).toContain(`aria-labelledby="${titleId} ${scheduleId} ${venueId}"`);
      expect(link).toContain(`href="${destination}"`);
      expect(link).toContain("min-h-11");
      expect(link).toContain("min-w-11");
      expect(link).toContain("focus-visible:outline-2");
      expect(link).toContain("focus-visible:outline-offset-4");
      expect(link).toContain("focus-visible:outline-slate-950");
      expect(visibleTextForId(html, titleId)).toBe("Welcome gathering");
      expect(visibleTextForId(html, scheduleId)).toBe(entry.scheduleText);
      expect(visibleTextForId(html, venueId)).toBe(`Venue: ${entry.event.venue}`);
    }
  });

  it("distinguishes same-schedule Events by their end time and omits an absent end", () => {
    const sharedOrganiser = {
      organiserId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      organiserName: "Student Affairs",
    };
    const firstEvent = event({
      id: "77777777-7777-4777-8777-777777777777",
      startsAt: new Date("2026-12-02T08:30:00.000Z"),
      endsAt: new Date("2026-12-02T09:00:00.000Z"),
      ...sharedOrganiser,
    });
    const secondEvent = event({
      id: "88888888-8888-4888-8888-888888888888",
      startsAt: new Date("2026-12-02T08:30:00.000Z"),
      endsAt: new Date("2026-12-02T10:00:00.000Z"),
      ...sharedOrganiser,
    });
    const eventWithoutEnd = event({
      id: "99999999-9999-4999-8999-999999999999",
      startsAt: new Date("2026-12-02T08:30:00.000Z"),
      endsAt: null,
      ...sharedOrganiser,
    });
    const items = [firstEvent, secondEvent, eventWithoutEnd];
    const html = renderToStaticMarkup(
      createElement(EventsPage, {
        items,
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
      }),
    );
    const eventLinks = Array.from(
      html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g),
      (match) => match[0],
    ).filter((link) => link.includes('href="/events/'));

    expect(firstEvent.title).toBe(secondEvent.title);
    expect(firstEvent.startsAt).toEqual(secondEvent.startsAt);
    expect(firstEvent.venue).toBe(secondEvent.venue);
    expect(firstEvent.organiserName).toBe(secondEvent.organiserName);
    expect(firstEvent.endsAt).not.toEqual(secondEvent.endsAt);
    expect(eventLinks).toHaveLength(3);

    for (const entry of [
      {
        event: firstEvent,
        scheduleText: "Starts: Wed, 2 Dec 2026, 11:30 GMT+3 to Wed, 2 Dec 2026, 12:00 GMT+3",
      },
      {
        event: secondEvent,
        scheduleText: "Starts: Wed, 2 Dec 2026, 11:30 GMT+3 to Wed, 2 Dec 2026, 13:00 GMT+3",
      },
      {
        event: eventWithoutEnd,
        scheduleText: "Starts: Wed, 2 Dec 2026, 11:30 GMT+3",
      },
    ]) {
      const titleId = `event-title-${entry.event.id}`;
      const scheduleId = `event-schedule-${entry.event.id}`;
      const venueId = `event-venue-${entry.event.id}`;
      const organiserId = `event-organiser-${entry.event.id}`;
      const destination = `/events/${entry.event.id}?tenant=campus-a`;
      const link = eventLinks.find((candidate) =>
        candidate.includes(`href="${destination}"`),
      );

      expect(link).toBeDefined();
      expect(link).toContain(
        `aria-labelledby="${titleId} ${scheduleId} ${venueId} ${organiserId}"`,
      );
      expect(link).toContain(`href="${destination}"`);
      expect(visibleTextForId(html, titleId)).toBe("Welcome gathering");
      expect(visibleTextForId(html, scheduleId)).toBe(entry.scheduleText);
      expect(visibleTextForId(html, venueId)).toBe("Venue: Main Hall");
      expect(visibleTextForId(html, organiserId)).toBe(
        "Organiser: Student Affairs",
      );
    }
  });

  it("attributes same-schedule Events to their organisers in list order", () => {
    const firstEvent = event({
      id: "77777777-7777-4777-8777-777777777777",
      organiserId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      organiserName: "Student Affairs",
    });
    const secondEvent = event({
      id: "88888888-8888-4888-8888-888888888888",
      organiserId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      organiserName: "Faculty of Science",
    });
    const thirdEvent = event({
      id: "99999999-9999-4999-8999-999999999999",
      organiserId: null,
      organiserName: null,
    });
    const items = [firstEvent, secondEvent, thirdEvent];
    const html = renderToStaticMarkup(
      createElement(EventsPage, {
        items,
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
      }),
    );
    const eventLinks = Array.from(
      html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g),
      (match) => match[0],
    ).filter((link) => link.includes('href="/events/'));
    const expectedNames = [
      {
        event: firstEvent,
        organiserText: "Organiser: Student Affairs",
        nameReferences: [
          `event-title-${firstEvent.id}`,
          `event-schedule-${firstEvent.id}`,
          `event-venue-${firstEvent.id}`,
          `event-organiser-${firstEvent.id}`,
        ],
      },
      {
        event: secondEvent,
        organiserText: "Organiser: Faculty of Science",
        nameReferences: [
          `event-title-${secondEvent.id}`,
          `event-schedule-${secondEvent.id}`,
          `event-venue-${secondEvent.id}`,
          `event-organiser-${secondEvent.id}`,
        ],
      },
      {
        event: thirdEvent,
        organiserText: undefined,
        nameReferences: [
          `event-title-${thirdEvent.id}`,
          `event-schedule-${thirdEvent.id}`,
          `event-venue-${thirdEvent.id}`,
        ],
      },
    ];

    expect(
      items.map(({ title, startsAt, endsAt, venue }) => [
        title,
        startsAt.toISOString(),
        endsAt?.toISOString(),
        venue,
      ]),
    ).toEqual([
      [
        "Welcome gathering",
        "2026-12-01T08:30:00.000Z",
        "2026-12-01T10:00:00.000Z",
        "Main Hall",
      ],
      [
        "Welcome gathering",
        "2026-12-01T08:30:00.000Z",
        "2026-12-01T10:00:00.000Z",
        "Main Hall",
      ],
      [
        "Welcome gathering",
        "2026-12-01T08:30:00.000Z",
        "2026-12-01T10:00:00.000Z",
        "Main Hall",
      ],
    ]);
    expect(eventLinks.map((link) => link.match(/\bhref="([^"]+)"/)?.[1])).toEqual(
      items.map((entry) => `/events/${entry.id}?tenant=campus-a`),
    );

    for (const entry of expectedNames) {
      const nameIds = entry.nameReferences;
      const link = eventLinks.find((candidate) =>
        candidate.includes(`href="/events/${entry.event.id}?tenant=campus-a"`),
      );

      expect(link).toBeDefined();
      expect(link).toContain(`aria-labelledby="${nameIds.join(" ")}"`);
      expect(link).toContain(
        `href="/events/${entry.event.id}?tenant=campus-a"`,
      );
      expect(visibleTextForId(html, nameIds[0]!)).toBe("Welcome gathering");
      expect(visibleTextForId(html, nameIds[1]!)).toBe(
        "Starts: Tue, 1 Dec 2026, 11:30 GMT+3 to Tue, 1 Dec 2026, 13:00 GMT+3",
      );
      expect(visibleTextForId(html, nameIds[2]!)).toBe("Venue: Main Hall");
      expect(
        entry.organiserText === undefined
          ? visibleTextForId(html, `event-organiser-${entry.event.id}`)
          : visibleTextForId(html, nameIds[3]!),
      ).toBe(entry.organiserText);
      if (entry.event.organiserId) {
        expect(html).not.toContain(entry.event.organiserId);
      }
    }
  });

  it("distinguishes a cancelled Event from a published Event with the same schedule", () => {
    const publishedEvent = event({
      id: "99999999-9999-4999-8999-999999999999",
      lifecycle: "published",
    });
    const cancelledEvent = event({
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      lifecycle: "cancelled",
    });
    const html = renderToStaticMarkup(
      createElement(EventsPage, {
        items: [publishedEvent, cancelledEvent],
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
      }),
    );
    const eventLinks = Array.from(
      html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g),
      (match) => match[0],
    ).filter((link) => link.includes('href="/events/'));

    expect(publishedEvent.title).toBe(cancelledEvent.title);
    expect(publishedEvent.id).not.toBe(cancelledEvent.id);
    expect(publishedEvent.startsAt).toEqual(cancelledEvent.startsAt);
    expect(publishedEvent.venue).toBe(cancelledEvent.venue);
    expect(publishedEvent.lifecycle).toBe("published");
    expect(cancelledEvent.lifecycle).toBe("cancelled");
    expect(eventLinks).toHaveLength(2);

    for (const entry of [
      {
        event: publishedEvent,
        statusText: "Upcoming",
        labelledBy: [
          "event-title-" + publishedEvent.id,
          "event-schedule-" + publishedEvent.id,
          "event-venue-" + publishedEvent.id,
        ].join(" "),
      },
      {
        event: cancelledEvent,
        statusText: "Cancelled",
        labelledBy: [
          "event-title-" + cancelledEvent.id,
          "event-status-" + cancelledEvent.id,
          "event-schedule-" + cancelledEvent.id,
          "event-venue-" + cancelledEvent.id,
        ].join(" "),
      },
    ]) {
      const titleId = "event-title-" + entry.event.id;
      const statusId = "event-status-" + entry.event.id;
      const scheduleId = "event-schedule-" + entry.event.id;
      const venueId = "event-venue-" + entry.event.id;
      const destination = "/events/" + entry.event.id + "?tenant=campus-a";
      const link = eventLinks.find((candidate) =>
        candidate.includes('href="' + destination + '"'),
      );

      expect(link).toBeDefined();
      expect(link).toContain('aria-labelledby="' + entry.labelledBy + '"');
      expect(link).toContain('href="' + destination + '"');
      expect(link).toContain("min-h-11");
      expect(link).toContain("min-w-11");
      expect(link).toContain("focus-visible:outline-2");
      expect(link).toContain("focus-visible:outline-offset-4");
      expect(link).toContain("focus-visible:outline-slate-950");
      expect(visibleTextForId(html, titleId)).toBe("Welcome gathering");
      expect(visibleTextForId(html, statusId)).toBe(entry.statusText);
      expect(visibleTextForId(html, scheduleId)).toBe(
        "Starts: Tue, 1 Dec 2026, 11:30 GMT+3 to Tue, 1 Dec 2026, 13:00 GMT+3",
      );
      expect(visibleTextForId(html, venueId)).toBe("Venue: Main Hall");
    }
  });

  it("announces a postponed Event's status and previous start from its list link", () => {
    const publishedEvent = event({
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      lifecycle: "published",
    });
    const postponedEvent = event({
      id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      lifecycle: "postponed",
      postponedFrom: new Date("2026-11-30T08:30:00.000Z"),
    });
    const html = renderToStaticMarkup(
      createElement(EventsPage, {
        items: [publishedEvent, postponedEvent],
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
      }),
    );
    const eventLinks = Array.from(
      html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g),
      (match) => match[0],
    ).filter((link) => link.includes('href="/events/'));
    const publishedTitleId = `event-title-${publishedEvent.id}`;
    const publishedScheduleId = `event-schedule-${publishedEvent.id}`;
    const publishedVenueId = `event-venue-${publishedEvent.id}`;
    const postponedTitleId = `event-title-${postponedEvent.id}`;
    const postponedStatusId = `event-status-${postponedEvent.id}`;
    const postponedScheduleId = `event-schedule-${postponedEvent.id}`;
    const postponedVenueId = `event-venue-${postponedEvent.id}`;
    const postponedFromId = `event-postponed-from-${postponedEvent.id}`;
    const publishedDestination = `/events/${publishedEvent.id}?tenant=campus-a`;
    const postponedDestination = `/events/${postponedEvent.id}?tenant=campus-a`;
    const publishedLink = eventLinks.find((link) =>
      link.includes(`href="${publishedDestination}"`),
    );
    const postponedLink = eventLinks.find((link) =>
      link.includes(`href="${postponedDestination}"`),
    );
    const publishedNameIds = [
      publishedTitleId,
      publishedScheduleId,
      publishedVenueId,
    ];
    const postponedNameIds = [
      postponedTitleId,
      postponedStatusId,
      postponedScheduleId,
      postponedVenueId,
    ];

    expect(publishedEvent.title).toBe(postponedEvent.title);
    expect(publishedEvent.startsAt).toEqual(postponedEvent.startsAt);
    expect(publishedEvent.venue).toBe(postponedEvent.venue);
    expect(eventLinks).toHaveLength(2);
    expect(publishedLink).toContain(
      `aria-labelledby="${publishedNameIds.join(" ")}"`,
    );
    expect(publishedLink).toContain(`href="${publishedDestination}"`);
    expect(publishedLink).not.toContain("aria-describedby=");
    expect(
      publishedNameIds.map((id) => visibleTextForId(html, id)),
    ).toEqual([
      "Welcome gathering",
      "Starts: Tue, 1 Dec 2026, 11:30 GMT+3 to Tue, 1 Dec 2026, 13:00 GMT+3",
      "Venue: Main Hall",
    ]);

    expect(postponedLink).toContain(
      `aria-labelledby="${postponedNameIds.join(" ")}"`,
    );
    expect(postponedLink).toContain(`href="${postponedDestination}"`);
    expect(postponedLink).toContain(`aria-describedby="${postponedFromId}"`);
    expect(
      postponedNameIds.map((id) => visibleTextForId(html, id)),
    ).toEqual([
      "Welcome gathering",
      "Postponed",
      "Starts: Tue, 1 Dec 2026, 11:30 GMT+3 to Tue, 1 Dec 2026, 13:00 GMT+3",
      "Venue: Main Hall",
    ]);
    expect(visibleTextForId(html, postponedFromId)).toBe(
      "Postponed from Mon, 30 Nov 2026, 11:30 GMT+3",
    );
    for (const className of [
      "min-h-11",
      "min-w-11",
      "focus-visible:outline-2",
      "focus-visible:outline-offset-4",
      "focus-visible:outline-slate-950",
    ]) {
      expect(postponedLink).toContain(className);
    }

    const postponedWithoutPreviousStart = event({
      id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
      lifecycle: "postponed",
      postponedFrom: null,
    });
    const withoutPreviousStartHtml = renderToStaticMarkup(
      createElement(EventsPage, {
        items: [postponedWithoutPreviousStart],
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
      }),
    );
    const withoutPreviousStartLink = withoutPreviousStartHtml.match(
      /<a\b[^>]*href="\/events\/dddddddd-dddd-4ddd-8ddd-dddddddddddd\?tenant=campus-a"[^>]*>[\s\S]*?<\/a>/,
    )?.[0];

    expect(withoutPreviousStartLink).toBeDefined();
    expect(withoutPreviousStartLink).not.toContain("aria-describedby=");
    expect(withoutPreviousStartLink).toContain(
      `href="/events/${postponedWithoutPreviousStart.id}?tenant=campus-a"`,
    );
    expect(
      visibleTextForId(
        withoutPreviousStartHtml,
        `event-postponed-from-${postponedWithoutPreviousStart.id}`,
      ),
    ).toBeUndefined();
  });

  it("wraps a long university name in both headers and retains tenant-scoped links", () => {
    const universityName = "U".repeat(120);
    const listHtml = renderToStaticMarkup(
      createElement(EventsPage, {
        items: [event()],
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: universityName,
        tenantTimezone: "Africa/Kampala",
      }),
    );
    const listHeader = listHtml.match(/<header\b[^>]*>[\s\S]*?<\/header>/)?.[0];
    const listNavigation = listHtml.match(/<nav\b(?=[^>]*aria-label="Student navigation")[^>]*>[\s\S]*?<\/nav>/)?.[0];
    const campusHomeLink = listNavigation?.match(/<a\b[^>]*>Campus Home<\/a>/)?.[0];
    expect(listNavigation).toContain('aria-current="page"');

    expect(listHeader).toContain('<div class="min-w-0">');
    expect(listHeader).toContain(
      `<p class="mt-2 text-sm text-slate-600 wrap-anywhere">${universityName}</p>`,
    );
    expect(campusHomeLink).toContain('href="/?tenant=campus-a"');
    expect(listHeader?.match(/<a\b[^>]*>Switch university<\/a>/)?.[0]).toContain('href="/select-university"');
    expect(listHeader?.match(/<button\b[^>]*>Sign out<\/button>/g)).toHaveLength(1);

    const detailHtml = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: event(),
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: universityName,
        tenantTimezone: "Africa/Kampala",
        participation: { status: "UNAVAILABLE" },
      }),
    );
    const detailHeader = detailHtml.match(/<header\b[^>]*>[\s\S]*?<\/header>/)?.[0];
    const backToEventsLink = detailHtml.match(/<a\b[^>]*>Back to Events<\/a>/)?.[0];

    expect(detailHeader).toContain(
      `<p class="text-sm font-semibold uppercase tracking-[0.16em] text-slate-600 wrap-anywhere">${universityName}</p>`,
    );
    expect(backToEventsLink).toContain('href="/events?tenant=campus-a"');
    expect(detailHeader?.match(/<a\b[^>]*>Switch university<\/a>/)?.[0]).toContain('href="/select-university"');
    expect(detailHeader?.match(/<button\b[^>]*>Sign out<\/button>/g)).toHaveLength(1);
    expect(posterText(detailHtml)).toContain("Welcome gathering");
  });

  it("shows the projected previous start beside the replacement schedule on a postponed card", () => {
    const projection = event({
      lifecycle: "postponed",
      startsAt: new Date("2026-12-01T10:15:00.000Z"),
      endsAt: new Date("2026-12-01T11:45:00.000Z"),
      postponedFrom: new Date("2026-11-30T08:30:00.000Z"),
    });
    const html = renderToStaticMarkup(
      createElement(EventsPage, {
        items: [projection],
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
      }),
    );

    expect(html).toContain("Postponed from");
    expect(html).toContain(
      '<time dateTime="2026-11-30T08:30:00.000Z">Mon, 30 Nov 2026, 11:30 GMT+3</time>',
    );
    expect(html).toContain(
      '<time dateTime="2026-12-01T10:15:00.000Z">Tue, 1 Dec 2026, 13:15 GMT+3</time>',
    );
    expect(html).toContain(
      'href="/events/22222222-2222-4222-8222-222222222222?tenant=campus-a"',
    );
  });

  it("omits previous-start copy for non-postponed Events and postponed Events without one", () => {
    const projections = [
      event({
        lifecycle: "published",
        postponedFrom: new Date("2026-11-30T08:30:00.000Z"),
      }),
      event({ lifecycle: "postponed", postponedFrom: null }),
    ];

    for (const projection of projections) {
      const listHtml = renderToStaticMarkup(
        createElement(EventsPage, {
          items: [projection],
          now: beforeStart,
          tenantSlug: "campus-a",
          tenantDisplayName: "Campus A",
          tenantTimezone: "Africa/Kampala",
        }),
      );
      const detailHtml = renderToStaticMarkup(
        createElement(EventDetailPage, {
          event: projection,
          now: beforeStart,
          tenantSlug: "campus-a",
          tenantDisplayName: "Campus A",
          tenantTimezone: "Africa/Kampala",
          participation: { status: "UNAVAILABLE" },
        }),
      );

      expect(listHtml).not.toContain("Postponed from");
      expect(detailHtml).not.toContain("Postponed from");
    }
  });

  it("renders authored description blocks as separate paragraphs", () => {
    const description =
      "First line\ncontinues\n\nSecond <block> & details\r\n \t\r\n\r\nThird block";
    const html = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: event({ description, rsvpEnabled: true }),
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: {
          status: "READY",
          state: "going",
          participationVersion: 2,
          idempotencyKey: "33333333-3333-4333-8333-333333333333",
        },
      }),
    );

    const aboutSectionMatch = html.match(
      /<section class="mt-8 border-t border-slate-200 pt-6"><h2 class="text-lg font-semibold">About this event<\/h2>([\s\S]*?)<\/section>/,
    );
    expect(aboutSectionMatch).toBeDefined();
    const aboutSection = aboutSectionMatch?.[1] ?? "";
    const paragraphs = Array.from(
      aboutSection.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g),
      (match) => match[1] ?? "",
    );

    expect(paragraphs).toEqual([
      "First line\ncontinues",
      "Second &lt;block&gt; &amp; details",
      "Third block",
    ]);
    expect(paragraphs.every((paragraph) => paragraph.trim().length > 0)).toBe(true);
    expect(html).toContain(
      "<time dateTime=\"2026-12-01T08:30:00.000Z\">Tue, 1 Dec 2026, 11:30 GMT+3</time>",
    );
    expect(html).toContain("Interested</button>");
    expect(html).toContain("Withdraw response</button>");
    const backToEventsLink = html.match(/<a\b[^>]*>Back to Events<\/a>/)?.[0];
    expect(backToEventsLink).toBeDefined();
    expect(backToEventsLink).toContain("href=\"/events?tenant=campus-a\"");
  });

  it("formats dates in the trusted university timezone and shows organiser and lifecycle details", () => {
    const html = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: event({
          organiserId: "44444444-4444-4444-8444-444444444444",
          organiserName: "Student Affairs",
          lifecycle: "postponed",
          postponedFrom: new Date("2026-11-30T08:30:00.000Z"),
        }),
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: {
          status: "READY",
          state: null,
          participationVersion: 0,
          idempotencyKey: "33333333-3333-4333-8333-333333333333",
        },
      }),
    );

    expect(html).toContain("Postponed");
    expect(html).toContain("Student Affairs");
    expect(html).toContain(">When</dt>");
    expect(html).toContain(">Venue</dt>");
    expect(html).toContain(">Organiser</dt>");
    expect(html).toContain("Postponed from");
    expect(html).not.toContain("Originally scheduled");
    expect(html).toContain(
      '<time dateTime="2026-11-30T08:30:00.000Z">Mon, 30 Nov 2026, 11:30 GMT+3</time>',
    );
    expect(html).toContain(
      '<time dateTime="2026-12-01T08:30:00.000Z">Tue, 1 Dec 2026, 11:30 GMT+3</time>',
    );
    expect(html).toContain("Times shown in Africa/Kampala.");
    const visibleText = html.replace(/<[^>]*>/g, "");
    expect(visibleText).toContain("Mon, 30 Nov 2026, 11:30 GMT+3");
    expect(visibleText).toContain("Tue, 1 Dec 2026, 11:30 GMT+3");
    expect(visibleText).not.toContain("08:30");

    expect(html).toContain("Meet the campus community.");
    const aboutSectionMatch = html.match(
      /<section class="mt-8 border-t border-slate-200 pt-6"><h2 class="text-lg font-semibold">About this event<\/h2>([\s\S]*?)<\/section>/,
    );
    const aboutSection = aboutSectionMatch?.[1] ?? "";
    const aboutParagraphs = aboutSection.match(/<p\b[^>]*>/g) ?? [];
    expect(aboutParagraphs).toHaveLength(1);
    expect(html).toContain("About this event");
    expect(html).toContain("Back to Events");
    expect(html).not.toContain("Going</button>");
    expect(html).not.toContain("Interested</button>");
    expect(html).not.toContain(tenantId);
  });

  it("wraps a maximum-length organiser name and keeps the tenant event link", () => {
    const longOrganiserName = "A".repeat(120);
    const html = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: event({
          organiserId: "44444444-4444-4444-8444-444444444444",
          organiserName: longOrganiserName,
        }),
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: { status: "UNAVAILABLE" },
      }),
    );
    const organiserDefinition = html.match(
      /<dt class="font-semibold text-slate-950">Organiser<\/dt><dd class="wrap-anywhere">([^<]+)<\/dd>/,
    );
    const backToEventsLink = html.match(/<a\b[^>]*>Back to Events<\/a>/)?.[0];

    expect(longOrganiserName).toHaveLength(120);
    expect(organiserDefinition?.[1]).toBe(longOrganiserName);
    expect(backToEventsLink).toBeDefined();
    expect(backToEventsLink).toContain('href="/events?tenant=campus-a"');

    const withoutOrganiserHtml = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: event(),
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: { status: "UNAVAILABLE" },
      }),
    );
    expect(withoutOrganiserHtml).not.toContain(">Organiser</dt>");
  });

  it("shows only the current student's confirmed response and response controls", () => {
    const html = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: event({ rsvpEnabled: true }),
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: {
          status: "READY",
          state: "going",
          participationVersion: 2,
          idempotencyKey: "33333333-3333-4333-8333-333333333333",
        },
      }),
    );

    expect(html).toContain("Your response: Going.");
    expect(html).toContain("Interested</button>");
    expect(html).toContain("Withdraw response</button>");
    expect(html).not.toContain("Withdrawn</button>");
    expect(html.replace(/<[^>]*>/g, "")).not.toContain(
      "33333333-3333-4333-8333-333333333333",
    );
    expect(html).not.toContain("goingCount");
    expect(html).not.toContain("interestedCount");
    expect(html).not.toContain(membershipId);
  });

  it.each([
    { label: "just before start", now: new Date("2026-12-01T08:29:59.999Z"), actions: true, badge: "Upcoming" },
    { label: "at start", now: new Date("2026-12-01T08:30:00.000Z"), actions: true, badge: "In progress" },
    { label: "just before explicit end", now: new Date("2026-12-01T09:59:59.999Z"), actions: true, badge: "In progress" },
    { label: "at explicit end", now: new Date("2026-12-01T10:00:00.000Z"), actions: false, badge: "Past event" },
    { label: "no end just before 12 hours", now: new Date("2026-12-01T20:29:59.999Z"), actions: true, badge: "In progress", noEnd: true },
    { label: "no end at 12 hours", now: new Date("2026-12-01T20:30:00.000Z"), actions: false, badge: "Past event", noEnd: true },
    { label: "in a multi-day event", now: new Date("2026-12-02T10:00:00.000Z"), actions: true, badge: "In progress", multiDay: true },
  ])("uses the actual completion rule for RSVP controls $label", ({ now, actions, badge, noEnd, multiDay }) => {
    const html = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: event({
          rsvpEnabled: true,
          startsAt: new Date("2026-12-01T08:30:00.000Z"),
          endsAt: noEnd ? null : new Date(multiDay ? "2026-12-03T10:00:00.000Z" : "2026-12-01T10:00:00.000Z"),
          past: !actions,
        }),
        now,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: {
          status: "READY",
          state: "interested",
          participationVersion: 3,
          idempotencyKey: "33333333-3333-4333-8333-333333333333",
        },
      }),
    );

    expect(html).toContain("Your response: Interested.");
    expect(html).toContain(badge);
    expect(html.includes('name="requestedState"')).toBe(actions);
    expect(html.includes("Responses are closed for this event.")).toBe(!actions);
  });

  it.each([
    {
      label: "a published Event before its start",
      overrides: {},
      now: beforeStart,
      status: "Upcoming",
    },
    {
      label: "a published Event after its start and before its end",
      overrides: {
        startsAt: new Date("2026-12-01T08:00:00.000Z"),
        endsAt: new Date("2026-12-01T10:00:00.000Z"),
      },
      now: new Date("2026-12-01T09:00:00.000Z"),
      status: "In progress",
    },
    {
      label: "an ended published Event",
      overrides: { past: true },
      now: new Date("2026-12-01T11:00:00.000Z"),
      status: "Past event",
    },
    {
      label: "a postponed Event even when its prior schedule ended",
      overrides: { lifecycle: "postponed" as const, past: true },
      now: new Date("2026-12-01T11:00:00.000Z"),
      status: "Postponed",
    },
    {
      label: "a cancelled Event even when its prior schedule ended",
      overrides: { lifecycle: "cancelled" as const, past: true },
      now: new Date("2026-12-01T11:00:00.000Z"),
      status: "Cancelled",
    },
  ])("labels $label consistently on the list and detail", ({ overrides, now, status }) => {
    const projection = event(overrides);
    const listHtml = renderToStaticMarkup(
      createElement(EventsPage, {
        items: [projection],
        now,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
      }),
    );
    const detailHtml = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: projection,
        now,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: { status: "UNAVAILABLE" },
      }),
    );

    expect(listHtml).toContain(status);
    expect(detailHtml).toContain(status);
  });

  it("keeps the withdrawn response state label separate from the action copy", () => {
    const html = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: event({ rsvpEnabled: true }),
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: {
          status: "READY",
          state: "withdrawn",
          participationVersion: 4,
          idempotencyKey: "33333333-3333-4333-8333-333333333333",
        },
      }),
    );

    expect(html).toContain("Your response: Withdrawn.");
    expect(html).not.toContain("Withdraw response</button>");
    expect(html).not.toContain('value="withdrawn"');
  });

  it("keeps failed own-state reads unavailable instead of presenting an empty response", () => {
    const html = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: event({ rsvpEnabled: true }),
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: { status: "UNAVAILABLE" },
      }),
    );

    expect(posterText(html)).toContain("Welcome gathering");
    expect(html).toContain("Your response status is unavailable right now.");
    const retryLink = html.match(/<a\b[^>]*>Reload event<\/a>/)?.[0];
    expect(retryLink).toBeDefined();
    expect(retryLink).toContain(`href="/events/${eventId}?tenant=campus-a"`);
    expect(retryLink).toContain("min-h-11");
    expect(retryLink).toContain("min-w-11");
    expect(retryLink).toContain("focus-visible:outline-2");
    expect(retryLink).toContain("focus-visible:outline-offset-4");
    expect(retryLink).toContain("focus-visible:outline-slate-950");
    expect(html).not.toContain("No response yet.");
    expect(html).not.toContain("Responses are closed for this event.");
    expect(html).not.toContain("name=\"requestedState\"");
  });

  it("keeps RSVP closure visible when own-state reads are unavailable", () => {
    const html = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: event({ rsvpEnabled: false }),
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: { status: "UNAVAILABLE" },
      }),
    );

    expect(html).toContain("Responses are closed for this event.");
    expect(html).toContain("Your response status is unavailable right now.");
    const retryLink = html.match(/<a\b[^>]*>Reload event<\/a>/)?.[0];
    expect(retryLink).toBeDefined();
    expect(retryLink).toContain(`href="/events/${eventId}?tenant=campus-a"`);
    expect(html).not.toContain("name=\"requestedState\"");
    expect(html.match(/<button\b/g) ?? []).toHaveLength(2);
    expect(html).toContain(">Sign out</button>");
    expect(html).toContain("Download calendar file (.ics)");
  });

  it("reloads a closed Event after an unconfirmed RSVP without showing retry guidance", () => {
    mockUseActionState.mockReturnValue([retryActionState, vi.fn(), false]);
    const html = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: event({ rsvpEnabled: false }),
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: {
          status: "READY",
          state: "going",
          participationVersion: 12,
          idempotencyKey: "33333333-3333-4333-8333-333333333333",
        },
      }),
    );

    expect(html).toContain("Responses are closed for this event.");
    expect(html).toContain(
      "We couldn’t confirm that response. Reload the event to check its current status.",
    );
    const reloadLink = html.match(/<a\b[^>]*>Reload event<\/a>/)?.[0];
    expect(reloadLink).toBeDefined();
    expect(reloadLink).toContain(`href="/events/${eventId}?tenant=campus-a"`);
    expect(reloadLink).toContain("min-h-11");
    expect(reloadLink).toContain("min-w-11");
    expect(reloadLink).toContain("focus-visible:outline-2");
    expect(reloadLink).toContain("focus-visible:outline-offset-4");
    expect(reloadLink).toContain("focus-visible:outline-slate-950");
    expect(html).not.toContain(retryMessage);
    expect(html).not.toContain("Retry same response");
    expect(html).not.toContain("Retrying your response…");
    expect(html).not.toContain("Your response: Going.");
    expect(html).not.toContain('name="requestedState"');
    expect(html.match(/<button\b/g) ?? []).toHaveLength(2);
    expect(html).toContain(">Sign out</button>");
    expect(html).toContain("Download calendar file (.ics)");
  });

  it("keeps the empty response and closed-event copy visible when no response exists", () => {
    const html = renderToStaticMarkup(
      createElement(EventDetailPage, {
        event: event(),
        now: beforeStart,
        tenantSlug: "campus-a",
        tenantDisplayName: "Campus A",
        tenantTimezone: "Africa/Kampala",
        participation: {
          status: "READY",
          state: null,
          participationVersion: 0,
          idempotencyKey: "33333333-3333-4333-8333-333333333333",
        },
      }),
    );

    expect(html).toContain("No response yet.");
    expect(html).toContain("Responses are closed for this event.");
  });

  it("renders a tenant-consistent recovery anchor for a refresh-required action result", () => {
    const html = renderToStaticMarkup(
      createElement(EventParticipationActionMessage, {
        state: {
          status: "refresh",
          eventId,
          message: "This response changed on another request.",
        },
        eventId,
        tenantSlug: "campus-a",
      }),
    );

    expect(html).toContain("Reload event");
    expect(html).toContain('href="/events/22222222-2222-4222-8222-222222222222?tenant=campus-a"');
  });

  it("renders identical detail denial content without exposing the requested ID", () => {
    const first = renderToStaticMarkup(
      createElement(EventUnavailableState, { tenantSlug: "campus-a" }),
    );
    const second = renderToStaticMarkup(
      createElement(EventUnavailableState, { tenantSlug: "campus-a" }),
    );

    expect(first).toBe(second);
    expect(first).toContain("This event is not available.");
    expect(first).not.toContain(eventId);

    const backToEventsLink = first.match(/<a\b[^>]*>Back to Events<\/a>/)?.[0];
    expect(backToEventsLink).toBeDefined();
    expect(backToEventsLink).toContain('href="/events?tenant=campus-a"');
    expect(backToEventsLink).toContain("min-h-11");
    expect(backToEventsLink).toContain("min-w-11");
    expect(backToEventsLink).toContain("focus-visible:outline-2");
    expect(backToEventsLink).toContain("focus-visible:outline-offset-4");
    expect(backToEventsLink).toContain("focus-visible:outline-slate-950");
  });
});


it("groups the authorized event list by campus-local start date and labels today", () => {
  const html = renderToStaticMarkup(
    createElement(EventsPage, {
      items: [
        event({ title: "Late campus event", startsAt: new Date("2026-11-30T21:15:00Z") }),
        event({ id: "22222222-2222-4222-8222-222222222223", title: "Morning campus event", startsAt: new Date("2026-12-01T07:00:00Z") }),
        event({ id: "22222222-2222-4222-8222-222222222224", title: "Postponed campus event", startsAt: new Date("2026-12-01T21:15:00Z"), lifecycle: "postponed" }),
      ],
      now: new Date("2026-11-30T21:05:00Z"),
      tenantSlug: "campus-a",
      tenantDisplayName: "Campus A",
      tenantTimezone: "Africa/Kampala",
    }),
  );
  const groups = Array.from(html.matchAll(/<section aria-labelledby="(event-day-[^"]+)"[^>]*>([\s\S]*?)<\/section>/g));
  expect(groups.map((group) => group[1])).toEqual(["event-day-2026-12-01", "event-day-2026-12-02"]);
  expect(visibleTextForId(groups[0]![2]!, "event-day-2026-12-01")).toBe("Today · Tue, 1 Dec 2026");
  expect(posterText(groups[0]![2])).toContain("Late campus event");
  expect(posterText(groups[0]![2])).toContain("Morning campus event");
  expect(posterText(groups[0]![2])).not.toContain("Postponed campus event");
  expect(visibleTextForId(groups[1]![2]!, "event-day-2026-12-02")).toBe("Wed, 2 Dec 2026");
  expect(posterText(groups[1]![2])).toContain("Postponed campus event");
  expect(groups[1]![2]).toContain(">Postponed<");
});

it("shows the appropriate selected event-time link and recent-past empty state", () => {
  const props = { items: [], now: beforeStart, tenantSlug: "campus-a", tenantDisplayName: "Campus A", tenantTimezone: "Africa/Kampala" };
  const upcoming = renderToStaticMarkup(createElement(EventsPage, props));
  const past = renderToStaticMarkup(createElement(EventsPage, { ...props, view: "past" }));
  const selected = (html: string) => html.match(/<a\b[^>]*aria-current="page"[^>]*>[^<]*<\/a>/g) ?? [];
  expect(selected(upcoming).some(link => link.includes(">Upcoming<"))).toBe(true);
  expect(selected(past).some(link => link.includes(">Past events<"))).toBe(true);
  expect(past).toContain("No recent past events are available.");
  expect(past).toContain("href=\"/events?tenant=campus-a&amp;view=past\"");
});

it("returns an ordinary past event detail to the recent-past list", () => {
  const html = renderToStaticMarkup(createElement(EventDetailPage, {
    event: event({ past: true }), now: new Date("2026-12-02T10:00:00Z"), tenantSlug: "campus-a",
    tenantDisplayName: "Campus A", tenantTimezone: "Africa/Kampala", participation: { status: "UNAVAILABLE" },
  }));
  expect(html).toContain('href="/events?tenant=campus-a&amp;view=past"');
  expect(html).toContain("Back to Past events");
});

it("searches only visible fields in the listed events and retains the query with the time view", () => {
  const props = {
    items: [
      event({ title: "Guild briefing", venue: "Hall A" }),
      event({ id: "22222222-2222-4222-8222-222222222223", title: "Movie night", venue: "Guild pavilion" }),
      event({ id: "22222222-2222-4222-8222-222222222224", title: "Community day", organiserName: "Guild Society" }),
      event({ id: "22222222-2222-4222-8222-222222222225", title: "Other event", description: "Guild details" }),
    ], now: beforeStart, tenantSlug: "campus-a", tenantDisplayName: "Campus A", tenantTimezone: "Africa/Kampala",
    view: "past" as const, searchQuery: "  GUILD  ",
  };
  const html = renderToStaticMarkup(createElement(EventsPage, props));
  expect(html).toContain("Search listed events");
  expect(html).toContain('name="q"');
  expect(html).toContain('value="GUILD"');
  expect(html).toContain('name="view" value="past"');
  expect(posterText(html)).toContain("Guild briefing");
  expect(posterText(html)).toContain("Movie night");
  expect(posterText(html)).toContain("Community day");
  expect(posterText(html)).not.toContain("Other event");
  expect(html).toContain('href="/events?tenant=campus-a&amp;q=GUILD"');
  expect(html).toContain('href="/events?tenant=campus-a&amp;view=past&amp;q=GUILD"');
  expect(html).toContain('href="/events/22222222-2222-4222-8222-222222222223?tenant=campus-a&amp;view=past&amp;q=GUILD"');
  expect(html).toContain("Clear search");
});

it("distinguishes a listed search with no matches from a truly empty current list", () => {
  const props = { now: beforeStart, tenantSlug: "campus-a", tenantDisplayName: "Campus A", tenantTimezone: "Africa/Kampala", searchQuery: "Nothing nearby" };
  const noMatch = renderToStaticMarkup(createElement(EventsPage, { ...props, items: [event()] }));
  const empty = renderToStaticMarkup(createElement(EventsPage, { ...props, items: [] }));
  expect(noMatch).toContain("No listed events match your search.");
  expect(posterText(noMatch)).not.toContain("Welcome gathering");
  expect(empty).toContain("No events are available right now.");
  expect(empty).not.toContain("No listed events match your search.");
});

it("keeps a filtered detail Back query and optionally the fixed Notifications return, without replacing the ordinary link", () => {
  const props = {
    event: event({ past: true }), now: new Date("2026-12-02T10:00:00Z"), tenantSlug: "campus-a",
    tenantDisplayName: "Campus A", tenantTimezone: "Africa/Kampala", participation: { status: "UNAVAILABLE" as const },
    searchQuery: "Rose Hall", searchView: "past" as const,
  };
  const ordinary = renderToStaticMarkup(createElement(EventDetailPage, props));
  const opened = renderToStaticMarkup(createElement(EventDetailPage, { ...props, returnToNotifications: true }));
  const openedUnread = renderToStaticMarkup(createElement(EventDetailPage, { ...props, returnToNotifications: true, returnNotificationView: "unread" }));
  const hintOnly = renderToStaticMarkup(createElement(EventDetailPage, { ...props, returnNotificationView: "unread" }));
  expect(ordinary).toContain('href="/events?tenant=campus-a&amp;view=past&amp;q=Rose%20Hall"');
  expect(ordinary).not.toContain("Back to Notifications");
  expect(opened).toContain('href="/notifications?tenant=campus-a"');
  expect(opened).toContain("Back to Notifications");
  expect(opened).toContain("Back to Past events");
  expect(openedUnread).toContain('href="/notifications?tenant=campus-a&amp;view=unread"');
  expect(openedUnread).toContain("Back to Past events");
  expect(hintOnly).not.toContain("Back to Notifications");
});

it("bounds ordinary event search display hints and preserves complete characters", () => {
  expect(normalizeEventListSearch("  " + "🎓".repeat(81) + "  ")).toBe("🎓".repeat(80));
  expect(normalizeEventListSearch(["one", "two"])).toBe("");
  expect(normalizeEventListSearch("   ")).toBe("");
});

it("exposes an ordinary future calendar download without expanding the hosted proof boundary",()=>{
  const props={event:event(),now:beforeStart,tenantSlug:"campus-a",tenantDisplayName:"Campus A",tenantTimezone:"Africa/Kampala",participation:{status:"UNAVAILABLE" as const}};
  const html=renderToStaticMarkup(createElement(EventDetailPage,props));
  expect(html).toContain("Download calendar file (.ics)");expect(html).toContain("not an RSVP");
  expect(html).toContain("Changes are not synced");
  for(const extra of [{localReadOnlyProof:true},{remoteHostedProof:true,localReadOnlyProof:true},{event:event({lifecycle:"cancelled"})},{event:event({lifecycle:"postponed"})},{event:event({past:true})},{now:new Date("2026-12-02T10:00:00Z")}]){
    expect(renderToStaticMarkup(createElement(EventDetailPage,{...props,...extra}))).not.toContain("Download calendar file (.ics)");
  }
  expect(renderToStaticMarkup(createElement(EventUnavailableState,{tenantSlug:"campus-a"}))).not.toContain("Download calendar file (.ics)");
});

it("allows a bounded fictional hosted calendar snapshot only with the explicitly admitted event detail",()=>{
 const props={event:event(),now:beforeStart,tenantSlug:"campus-a",tenantDisplayName:"Campus A",tenantTimezone:"Africa/Kampala",participation:{status:"UNAVAILABLE" as const},localReadOnlyProof:true,remoteHostedProof:true,fictionalCalendarDownload:true};
 const html=renderToStaticMarkup(createElement(EventDetailPage,props));expect(html).toContain("Download calendar file (.ics)");expect(html).toContain("Event responses are not enabled");
 for(const extra of [{fictionalCalendarDownload:false},{event:event({lifecycle:"cancelled"})},{event:event({lifecycle:"postponed"})},{event:event({past:true})},{now:new Date("2026-12-02T10:00:00Z")}])expect(renderToStaticMarkup(createElement(EventDetailPage,{...props,...extra}))).not.toContain("Download calendar file (.ics)");
});
