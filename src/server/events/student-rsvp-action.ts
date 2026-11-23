"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { parseEventRsvpCommand } from "@/domain/events/event-rsvp";
import type { EventParticipationActionState } from "@/components/events/event-participation-state";
import { studentEventsContent } from "@/components/events/student-events-content";
import { resolveStudentHomeContext } from "@/server/context/student-home-context";

const COMMAND_FIELDS = [
  "eventId",
  "requestedState",
  "expectedParticipationVersion",
  "idempotencyKey",
] as const;

function readUniqueTextField(formData: FormData, name: (typeof COMMAND_FIELDS)[number]): string | null {
  const values = formData.getAll(name);
  if (values.length !== 1 || typeof values[0] !== "string") return null;
  return values[0];
}

function parseSafeVersion(value: string): number | null {
  if (!/^(0|[1-9][0-9]*)$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function eventPath(eventId: string): string {
  return `/events/${encodeURIComponent(eventId)}`;
}

function refreshState(eventId: string): EventParticipationActionState {
  return {
    status: "refresh",
    eventId,
    message: studentEventsContent.participation.retry.currentStatusUnavailable,
  };
}

export async function changeStudentEventParticipationAction(
  _previousState: EventParticipationActionState,
  formData: FormData,
): Promise<EventParticipationActionState> {
  const allowedFields = new Set<string>(COMMAND_FIELDS);
  for (const name of formData.keys()) {
    if (!name.startsWith("$ACTION_") && !allowedFields.has(name)) {
      return {
        status: "refresh",
        eventId: "",
        message: studentEventsContent.participation.retry.invalidRequest,
      };
    }
  }

  const eventId = readUniqueTextField(formData, "eventId");
  const requestedState = readUniqueTextField(formData, "requestedState");
  const versionText = readUniqueTextField(formData, "expectedParticipationVersion");
  const idempotencyKey = readUniqueTextField(formData, "idempotencyKey");
  const expectedParticipationVersion = versionText === null ? null : parseSafeVersion(versionText);
  const command = parseEventRsvpCommand({
    eventId,
    requestedState,
    expectedParticipationVersion,
    idempotencyKey,
  });

  if (command === null) {
    return {
      status: "refresh",
      eventId: typeof eventId === "string" ? eventId : "",
      message: studentEventsContent.participation.retry.invalidRequest,
    };
  }

  const access = await resolveStudentHomeContext({ mode: "current" });
  if (access.status === "AUTH_REQUIRED") redirect("/sign-in");
  if (access.status === "SELECTION_REQUIRED") redirect("/select-university");
  if (access.status !== "READY") return refreshState(command.eventId);

  try {
    const { createEventRsvpServices } = await import(
      "@/server/events/create-event-rsvp-services"
    );
    const result = await createEventRsvpServices().participation.changeParticipation({
      trustedContext: access.request.context,
      participation: command,
    });

    if (result.ok) {
      revalidatePath(eventPath(command.eventId));
      return {
        status: "confirmed",
        eventId: command.eventId,
        state: result.value.state,
        participationVersion: result.value.participationVersion,
        idempotencyKey: randomUUID(),
      };
    }

    if (result.error === "PERSISTENCE_FAILED") {
      return {
        status: "retry",
        eventId: command.eventId,
        requestedState: command.requestedState,
        expectedParticipationVersion: command.expectedParticipationVersion,
        idempotencyKey: command.idempotencyKey,
        message: studentEventsContent.participation.retry.serverSaveUnconfirmed,
      };
    }

    revalidatePath(eventPath(command.eventId));
    return refreshState(command.eventId);
  } catch {
    // Keep the original operation key when the service throws so a retry can
    // safely replay a mutation whose commit outcome may be unknown.
    return {
      status: "retry",
      eventId: command.eventId,
      requestedState: command.requestedState,
      expectedParticipationVersion: command.expectedParticipationVersion,
      idempotencyKey: command.idempotencyKey,
      message: studentEventsContent.participation.retry.serverSaveUnconfirmed,
    };
  }
}
