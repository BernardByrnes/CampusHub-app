import { beforeEach, describe, expect, it, vi } from "vitest";

import { INITIAL_EVENT_PARTICIPATION_ACTION_STATE } from "@/components/events/event-participation-state";

const mocks = vi.hoisted(() => ({
  access: null as unknown,
  contextCalls: [] as unknown[],
  changeCalls: [] as unknown[],
  changeResult: null as unknown,
  changeThrows: false,
  revalidatedPaths: [] as string[],
}));

vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => mocks.revalidatedPaths.push(path),
}));

vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error("REDIRECT:" + path);
  },
}));

vi.mock("@/server/context/student-home-context", () => ({
  resolveStudentHomeContext: async (input: unknown) => {
    mocks.contextCalls.push(input);
    return mocks.access;
  },
}));

vi.mock("@/server/events/create-event-rsvp-services", () => ({
  createEventRsvpServices: () => ({
    participation: {
      changeParticipation: async (input: unknown) => {
        mocks.changeCalls.push(input);
        if (mocks.changeThrows) throw new Error("private persistence failure");
        return mocks.changeResult;
      },
    },
  }),
}));

const eventId = "22222222-2222-4222-8222-222222222222";
const tenantContext = {
  identitySubjectId: "synthetic-student",
  tenantId: "11111111-1111-4111-8111-111111111111",
  membershipId: "55555555-5555-4555-8555-555555555555",
  tenantStatus: "active",
  membershipStatus: "verified",
  assuranceLevel: "L2",
} as const;

function readyAccess() {
  return {
    status: "READY",
    tenantSlug: "campus-a",
    request: { context: tenantContext },
  };
}

function formData(
  overrides: Partial<Record<string, string>> = {},
): FormData {
  const data = new FormData();
  data.set("eventId", eventId);
  data.set("requestedState", "going");
  data.set("expectedParticipationVersion", "0");
  data.set("idempotencyKey", "33333333-3333-4333-8333-333333333333");
  for (const [name, value] of Object.entries(overrides)) {
    if (value !== undefined) data.set(name, value);
  }
  return data;
}

describe("student Event participation Server Action", () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.access = readyAccess();
    mocks.contextCalls.length = 0;
    mocks.changeCalls.length = 0;
    mocks.changeResult = {
      ok: true,
      value: {
        outcome: "CHANGED",
        state: "going",
        participationVersion: 1,
        changed: true,
      },
    };
    mocks.changeThrows = false;
    mocks.revalidatedPaths.length = 0;
  });

  it("freshly resolves the student context and forwards only the four parsed fields", async () => {
    const { changeStudentEventParticipationAction } = await import(
      "./student-rsvp-action"
    );
    const submission = formData({
      requestedState: "interested",
      expectedParticipationVersion: "7",
    });
    submission.set("$ACTION_ID_1", "framework-metadata");

    const result = await changeStudentEventParticipationAction(
      INITIAL_EVENT_PARTICIPATION_ACTION_STATE,
      submission,
    );

    expect(mocks.contextCalls).toEqual([{ mode: "current" }]);
    expect(mocks.changeCalls).toEqual([{
      trustedContext: tenantContext,
      participation: {
        eventId,
        requestedState: "interested",
        expectedParticipationVersion: 7,
        idempotencyKey: "33333333-3333-4333-8333-333333333333",
      },
    }]);
    expect(mocks.revalidatedPaths).toEqual([`/events/${eventId}`]);
    expect(result).toMatchObject({
      status: "confirmed",
      eventId,
      state: "going",
      participationVersion: 1,
    });
    expect(result.status === "confirmed" && result.idempotencyKey).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it("rejects noncanonical or unsafe versions and browser authority fields before context or persistence", async () => {
    const { changeStudentEventParticipationAction } = await import(
      "./student-rsvp-action"
    );
    const invalidVersion = await changeStudentEventParticipationAction(
      INITIAL_EVENT_PARTICIPATION_ACTION_STATE,
      formData({ expectedParticipationVersion: "01" }),
    );
    const forged = formData();
    forged.set("tenantId", "99999999-9999-4999-8999-999999999999");
    const forgedAuthority = await changeStudentEventParticipationAction(
      INITIAL_EVENT_PARTICIPATION_ACTION_STATE,
      forged,
    );

    expect(invalidVersion).toMatchObject({
      status: "refresh",
      eventId,
      message: "We couldn’t confirm that response. Reload the event and try again.",
    });
    expect(forgedAuthority).toEqual({
      status: "refresh",
      eventId: "",
      message: "We couldn’t confirm that response. Reload the event and try again.",
    });
    expect(mocks.contextCalls).toEqual([]);
    expect(mocks.changeCalls).toEqual([]);
  });

  it("redirects an unauthenticated submission before loading the RSVP service", async () => {
    mocks.access = { status: "AUTH_REQUIRED" };
    const { changeStudentEventParticipationAction } = await import(
      "./student-rsvp-action"
    );

    await expect(
      changeStudentEventParticipationAction(
        INITIAL_EVENT_PARTICIPATION_ACTION_STATE,
        formData(),
      ),
    ).rejects.toThrow("REDIRECT:/sign-in");
    expect(mocks.changeCalls).toEqual([]);
  });

  it("returns a refresh path for a stale version without claiming success", async () => {
    mocks.changeResult = { ok: false, error: "VERSION_CONFLICT" };
    const { changeStudentEventParticipationAction } = await import(
      "./student-rsvp-action"
    );

    const result = await changeStudentEventParticipationAction(
      INITIAL_EVENT_PARTICIPATION_ACTION_STATE,
      formData(),
    );

    expect(result).toMatchObject({
      status: "refresh",
      eventId,
      message: "We couldn’t confirm that response. Reload the event to check its current status.",
    });
    expect(mocks.revalidatedPaths).toEqual([`/events/${eventId}`]);
    expect(result.status).not.toBe("confirmed");
  });

  it("retains the same key and intent after an uncertain persistence failure", async () => {
    mocks.changeResult = { ok: false, error: "PERSISTENCE_FAILED" };
    const { changeStudentEventParticipationAction } = await import(
      "./student-rsvp-action"
    );

    const result = await changeStudentEventParticipationAction(
      INITIAL_EVENT_PARTICIPATION_ACTION_STATE,
      formData({
        requestedState: "interested",
        expectedParticipationVersion: "4",
      }),
    );

    expect(result).toMatchObject({
      status: "retry",
      eventId,
      requestedState: "interested",
      expectedParticipationVersion: 4,
      idempotencyKey: "33333333-3333-4333-8333-333333333333",
      message: "We couldn’t confirm the save. Retry this same response safely.",
    });
    expect(mocks.revalidatedPaths).toEqual([]);
  });

  it("retains the same key and intent when persistence throws after an uncertain commit", async () => {
    mocks.changeThrows = true;
    const { changeStudentEventParticipationAction } = await import(
      "./student-rsvp-action"
    );

    const result = await changeStudentEventParticipationAction(
      INITIAL_EVENT_PARTICIPATION_ACTION_STATE,
      formData({
        requestedState: "interested",
        expectedParticipationVersion: "15",
      }),
    );

    expect(result).toMatchObject({
      status: "retry",
      eventId,
      requestedState: "interested",
      expectedParticipationVersion: 15,
      idempotencyKey: "33333333-3333-4333-8333-333333333333",
      message: "We couldn’t confirm the save. Retry this same response safely.",
    });
    expect(mocks.revalidatedPaths).toEqual([]);
  });
});
