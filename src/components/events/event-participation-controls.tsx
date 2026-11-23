"use client";

import {
  Component,
  useActionState,
  useCallback,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";

import { changeStudentEventParticipationAction } from "@/server/events/student-rsvp-action";

import {
  INITIAL_EVENT_PARTICIPATION_ACTION_STATE,
  type EventParticipationActionState,
  type EventParticipationState,
} from "./event-participation-state";
import { studentEventsContent } from "./student-events-content";

const participationContent = studentEventsContent.participation;

type InitialParticipation = Readonly<{
  status: "READY";
  state: EventParticipationState | null;
  participationVersion: number;
  idempotencyKey: string;
}> | Readonly<{ status: "UNAVAILABLE" }>;

const focusClass = "rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-slate-950";
const buttonClass = `${focusClass} inline-flex min-h-11 items-center justify-center rounded-full border border-slate-500 bg-white px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-slate-100 disabled:cursor-wait disabled:opacity-60`;

function stateLabel(state: EventParticipationState): string {
  if (state === "going") return participationContent.stateLabels.going;
  if (state === "interested") return participationContent.stateLabels.interested;
  return participationContent.stateLabels.withdrawn;
}

function eventHref(eventId: string, tenantSlug: string): string {
  return `/events/${encodeURIComponent(eventId)}?tenant=${encodeURIComponent(tenantSlug)}`;
}

export function EventParticipationActionMessage({
  state,
  pending,
  eventId,
  tenantSlug,
}: Readonly<{
  state: EventParticipationActionState;
  pending: boolean;
  eventId: string;
  tenantSlug: string;
}>) {
  if (pending) {
    return <p aria-live="polite" className="text-sm text-slate-700">{participationContent.savingStatus}</p>;
  }
  if (state.status === "retry") {
    return <p aria-live="polite" className="text-sm text-amber-900" role="status">{state.message}</p>;
  }
  if (state.status === "refresh") {
    return (
      <p aria-live="polite" className="text-sm text-slate-700" role="status">
        {state.message}{" "}
        <a className={`${focusClass} inline-flex min-h-11 min-w-11 items-center font-semibold underline underline-offset-4`} href={eventHref(eventId, tenantSlug)}>
          {participationContent.reloadEvent}
        </a>
      </p>
    );
  }
  return null;
}

type EventParticipationAttempt = Readonly<{
  eventId: string;
  requestedState: EventParticipationState;
  expectedParticipationVersion: number;
  idempotencyKey: string;
}>;

function oneTextField(formData: FormData, name: string): string | null {
  const values = formData.getAll(name);
  return values.length === 1 && typeof values[0] === "string" ? values[0] : null;
}

function readAttempt(formData: FormData): EventParticipationAttempt | null {
  const eventId = oneTextField(formData, "eventId");
  const requestedState = oneTextField(formData, "requestedState");
  const versionText = oneTextField(formData, "expectedParticipationVersion");
  const idempotencyKey = oneTextField(formData, "idempotencyKey");

  if (
    eventId === null ||
    !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(eventId) ||
    (requestedState !== "going" && requestedState !== "interested" && requestedState !== "withdrawn") ||
    versionText === null ||
    !/^(0|[1-9][0-9]*)$/.test(versionText) ||
    idempotencyKey === null ||
    idempotencyKey.trim().length === 0 ||
    idempotencyKey.length > 200
  ) {
    return null;
  }

  const expectedParticipationVersion = Number(versionText);
  if (!Number.isSafeInteger(expectedParticipationVersion)) return null;

  return {
    eventId,
    requestedState,
    expectedParticipationVersion,
    idempotencyKey,
  };
}

export function createEventParticipationRecoveryState(
  formData: FormData,
): EventParticipationActionState {
  const attempt = readAttempt(formData);
  if (attempt === null) {
    return {
      status: "refresh",
      eventId: oneTextField(formData, "eventId") ?? "",
      message: participationContent.retry.currentStatusUnavailable,
    };
  }

  return {
    status: "retry",
    ...attempt,
    message: participationContent.retry.transportOutcomeUnknown,
  };
}

function isNextNavigationSignal(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("digest" in error)) return false;
  const digest = (error as { digest?: unknown }).digest;
  return typeof digest === "string" &&
    (digest.startsWith("NEXT_REDIRECT;") || digest.startsWith("NEXT_HTTP_ERROR_FALLBACK;"));
}

class EventParticipationActionErrorBoundary extends Component<
  Readonly<{ children: ReactNode; fallback: ReactNode }>,
  Readonly<{ hasError: boolean }>
> {
  state = { hasError: false };

  static getDerivedStateFromError(error: unknown): Readonly<{ hasError: boolean }> {
    if (isNextNavigationSignal(error)) throw error;
    return { hasError: true };
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

function EventParticipationRecovery({
  eventId,
  tenantSlug,
  attempt,
}: Readonly<{
  eventId: string;
  tenantSlug: string;
  attempt: EventParticipationAttempt | null;
}>) {
  const recoverAction = useCallback(async (
    previousState: EventParticipationActionState,
    formData: FormData,
  ): Promise<EventParticipationActionState> => {
    try {
      return await changeStudentEventParticipationAction(previousState, formData);
    } catch (error) {
      if (isNextNavigationSignal(error)) throw error;
      return createEventParticipationRecoveryState(formData);
    }
  }, []);
  const [actionState, action, pending] = useActionState(
    recoverAction,
    INITIAL_EVENT_PARTICIPATION_ACTION_STATE,
  );

  if (attempt === null) {
    return (
      <section aria-labelledby="event-response-title" className="mt-8 border-t border-slate-200 pt-6">
        <h2 className="text-lg font-semibold" id="event-response-title">{participationContent.heading}</h2>
        <p className="mt-3 text-sm text-slate-700" role="status">
          {participationContent.responseNotConfirmed}{" "}
          <a className={`${focusClass} inline-flex min-h-11 min-w-11 items-center font-semibold underline underline-offset-4`} href={eventHref(eventId, tenantSlug)}>
            {participationContent.reloadTheEvent}
          </a>
        </p>
      </section>
    );
  }

  const confirmed = actionState.status === "confirmed" ? actionState : null;
  const retry = actionState.status === "retry" ? actionState : null;
  const refresh = actionState.status === "refresh" ? actionState : null;
  const retryAttempt = retry ?? attempt;

  return (
    <section aria-labelledby="event-response-title" className="mt-8 border-t border-slate-200 pt-6">
      <h2 className="text-lg font-semibold" id="event-response-title">{participationContent.heading}</h2>
      {confirmed ? (
        <p aria-live="polite" className="mt-3 text-sm text-slate-700" role="status">
          {participationContent.responseStatus(stateLabel(confirmed.state))}{" "}
          <a className={`${focusClass} inline-flex min-h-11 min-w-11 items-center font-semibold underline underline-offset-4`} href={eventHref(eventId, tenantSlug)}>
            {participationContent.returnToEvent}
          </a>
        </p>
      ) : refresh ? (
        <p aria-live="polite" className="mt-3 text-sm text-slate-700" role="status">
          {refresh.message}{" "}
            <a className={`${focusClass} inline-flex min-h-11 min-w-11 items-center font-semibold underline underline-offset-4`} href={eventHref(eventId, tenantSlug)}>
            {participationContent.reloadTheEvent}
          </a>
        </p>
      ) : (
        <div className="mt-3 grid justify-items-start gap-3">
          <p aria-live="polite" className="text-sm text-amber-900" role="alert">
            {pending ? participationContent.retryingStatus : retry?.message ?? participationContent.retry.transportOutcomeUnknown}
          </p>
          <form action={action}>
            <input name="eventId" type="hidden" value={retryAttempt.eventId} />
            <input name="expectedParticipationVersion" type="hidden" value={retryAttempt.expectedParticipationVersion} />
            <input name="idempotencyKey" type="hidden" value={retryAttempt.idempotencyKey} />
            <button
              className={buttonClass}
              disabled={pending}
              name="requestedState"
              type="submit"
              value={retryAttempt.requestedState}
            >
              {pending ? participationContent.retryingButton : participationContent.retrySameResponse}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}

function EventParticipationControlsContent({
  eventId,
  tenantSlug,
  participation,
  canRespond,
  onSubmission,
}: Readonly<{
  eventId: string;
  tenantSlug: string;
  participation: InitialParticipation;
  canRespond: boolean;
  onSubmission: (attempt: EventParticipationAttempt | null) => void;
}>) {
  const [actionState, action, pending] = useActionState(
    changeStudentEventParticipationAction,
    INITIAL_EVENT_PARTICIPATION_ACTION_STATE,
  );

  if (participation.status === "UNAVAILABLE") {
    return (
      <section aria-labelledby="event-response-title" className="mt-8 border-t border-slate-200 pt-6">
        <h2 className="text-lg font-semibold" id="event-response-title">{participationContent.heading}</h2>
        <p className="mt-3 text-sm text-slate-700" role="status">
          {participationContent.unavailable}
        </p>
      </section>
    );
  }

  const confirmed = actionState.status === "confirmed" ? actionState : null;
  const state = confirmed?.state ?? participation.state;
  const version = confirmed?.participationVersion ?? participation.participationVersion;
  const idempotencyKey = confirmed?.idempotencyKey ?? participation.idempotencyKey;
  const retry = actionState.status === "retry" ? actionState : null;
  const refresh = actionState.status === "refresh" ? actionState : null;
  const canShowActions = canRespond && refresh === null;

  function responseForm(requestedState: EventParticipationState, retrying = false) {
    const eventVersion = retry?.expectedParticipationVersion ?? version;
    const key = retry?.idempotencyKey ?? idempotencyKey;
    const desiredState = retry?.requestedState ?? requestedState;
    function captureSubmission(event: FormEvent<HTMLFormElement>) {
      const submitter = (event.nativeEvent as SubmitEvent).submitter;
      const formData = submitter === null
        ? new FormData(event.currentTarget)
        : new FormData(event.currentTarget, submitter);
      onSubmission(readAttempt(formData));
    }
    return (
      <form action={action} key={requestedState} onSubmit={captureSubmission}>
        <input name="eventId" type="hidden" value={eventId} />
        <input name="expectedParticipationVersion" type="hidden" value={eventVersion} />
        <input name="idempotencyKey" type="hidden" value={key} />
        <button
          className={buttonClass}
          disabled={pending}
          name="requestedState"
          type="submit"
          value={desiredState}
        >
          {pending
            ? participationContent.savingButton
            : retrying
              ? participationContent.retrySameResponse
              : requestedState === "withdrawn"
                ? participationContent.withdrawResponse
                : stateLabel(requestedState)}
        </button>
      </form>
    );
  }

  return (
    <section aria-labelledby="event-response-title" className="mt-8 border-t border-slate-200 pt-6">
      <h2 className="text-lg font-semibold" id="event-response-title">{participationContent.heading}</h2>
      <p aria-live="polite" className="mt-2 text-sm text-slate-700" role="status">
        {state === null
          ? participationContent.noResponseYet
          : participationContent.responseStatus(stateLabel(state))}
      </p>

      {canShowActions && retry ? (
        <div className="mt-4 grid justify-items-start gap-3">
          <p className="text-sm text-amber-900" role="alert">{retry.message}</p>
          {responseForm(retry.requestedState, true)}
        </div>
      ) : null}

      {canShowActions && !retry ? (
        <div className="mt-4 flex flex-wrap gap-3">
          {state !== "going" ? responseForm("going") : null}
          {state !== "interested" ? responseForm("interested") : null}
          {state !== null && state !== "withdrawn" ? responseForm("withdrawn") : null}
        </div>
      ) : null}

      {!canRespond ? (
        <p className="mt-3 text-sm text-slate-600">{participationContent.responsesClosed}</p>
      ) : null}

      <div className="mt-4">
        <EventParticipationActionMessage state={actionState} pending={pending} eventId={eventId} tenantSlug={tenantSlug} />
      </div>
    </section>
  );
}

export function EventParticipationControls(props: Readonly<{
  eventId: string;
  tenantSlug: string;
  participation: InitialParticipation;
  canRespond: boolean;
}>) {
  const [attempt, setAttempt] = useState<EventParticipationAttempt | null>(null);
  const onSubmission = useCallback((nextAttempt: EventParticipationAttempt | null) => {
    setAttempt(nextAttempt);
  }, []);

  return (
    <EventParticipationActionErrorBoundary
      key={props.eventId}
      fallback={(
        <EventParticipationRecovery
          eventId={props.eventId}
          tenantSlug={props.tenantSlug}
          attempt={attempt}
        />
      )}
    >
      <EventParticipationControlsContent {...props} onSubmission={onSubmission} />
    </EventParticipationActionErrorBoundary>
  );
}
