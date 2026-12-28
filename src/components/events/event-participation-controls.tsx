"use client";
import { Celebration } from "@/components/ui/celebration";

import {
  Component,
  useActionState,
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type RefObject,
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

function responseActionLabel(state: EventParticipationState): string {
  return state === "withdrawn" ? participationContent.withdrawResponse : stateLabel(state);
}

function eventHref(eventId: string, tenantSlug: string): string {
  return `/events/${encodeURIComponent(eventId)}?tenant=${encodeURIComponent(tenantSlug)}`;
}

export function EventParticipationActionMessage({
  state,
  eventId,
  tenantSlug,
}: Readonly<{
  state: EventParticipationActionState;
  eventId: string;
  tenantSlug: string;
}>) {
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
  focusedSubmitterRef,
  canRespond,
}: Readonly<{
  eventId: string;
  tenantSlug: string;
  attempt: EventParticipationAttempt | null;
  focusedSubmitterRef: RefObject<HTMLElement | null>;
  canRespond: boolean;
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
  const retryButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const submitter = focusedSubmitterRef.current;
    focusedSubmitterRef.current = null;
    const retryButton = retryButtonRef.current;
    if (
      submitter &&
      attempt?.eventId === eventId &&
      retryButton?.isConnected &&
      !retryButton.disabled &&
      retryButton.ownerDocument.activeElement === retryButton.ownerDocument.body
    ) {
      retryButton.focus();
    }
  }, [attempt, eventId, focusedSubmitterRef]);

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
      {!canRespond && confirmed === null ? (
        <p className="mt-3 text-sm text-slate-600">
          {participationContent.responsesClosed}
        </p>
      ) : null}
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
      ) : !canRespond ? (
        <div className="mt-3">
          <EventParticipationActionMessage
            state={{
              status: "refresh",
              eventId,
              message: participationContent.retry.currentStatusUnavailable,
            }}
            eventId={eventId}
            tenantSlug={tenantSlug}
          />
        </div>
      ) : (
        <div className="mt-3 grid justify-items-start gap-3">
          {!pending ? (
            <p aria-live="polite" className="text-sm text-amber-900" role="alert">
              {retry?.message ?? participationContent.retry.transportOutcomeUnknown}
            </p>
          ) : null}
          <p role="status" className={pending ? "text-sm text-slate-700" : "sr-only"}>
            {pending ? participationContent.retryingStatus : null}
          </p>
          <form action={action}>
            <input name="eventId" type="hidden" value={retryAttempt.eventId} />
            <input name="expectedParticipationVersion" type="hidden" value={retryAttempt.expectedParticipationVersion} />
            <input name="idempotencyKey" type="hidden" value={retryAttempt.idempotencyKey} />
            <button
              className={buttonClass}
              disabled={pending}
              name="requestedState"
              ref={retryButtonRef}
              type="submit"
              value={retryAttempt.requestedState}
            >
              {pending
                ? participationContent.retryingButton
                : participationContent.retrySameResponse(responseActionLabel(retryAttempt.requestedState))}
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
  focusedSubmitterRef,
}: Readonly<{
  eventId: string;
  tenantSlug: string;
  participation: InitialParticipation;
  canRespond: boolean;
  onSubmission: (attempt: EventParticipationAttempt | null) => void;
  focusedSubmitterRef: RefObject<HTMLElement | null>;
}>) {
  const [actionState, action, pending] = useActionState(
    changeStudentEventParticipationAction,
    INITIAL_EVENT_PARTICIPATION_ACTION_STATE,
  );
  const responseStatusRef = useRef<HTMLParagraphElement>(null);
  const retryButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (pending || actionState.status === "idle") return;

    const submitter = focusedSubmitterRef.current;
    focusedSubmitterRef.current = null;
    const status = responseStatusRef.current;
    if (
      actionState.status === "confirmed" &&
      submitter &&
      !submitter.isConnected &&
      status &&
      status.ownerDocument.activeElement === status.ownerDocument.body
    ) {
      status.focus();
    }

    const retryButton = retryButtonRef.current;
    if (
      actionState.status === "retry" &&
      submitter &&
      retryButton?.isConnected &&
      !retryButton.disabled &&
      retryButton.ownerDocument.activeElement === retryButton.ownerDocument.body
    ) {
      retryButton.focus();
    }
  }, [actionState, pending, focusedSubmitterRef]);

  const closedMessage = !canRespond ? <p className="mt-3 text-sm text-slate-600">{participationContent.responsesClosed}</p> : null;

  if (participation.status === "UNAVAILABLE") {
    return (
      <section aria-labelledby="event-response-title" className="mt-8 border-t border-slate-200 pt-6">
        <h2 className="text-lg font-semibold" id="event-response-title">{participationContent.heading}</h2>
        <p className="mt-3 text-sm text-slate-700" role="status">
          {participationContent.unavailable}{" "}
          <a
            className={`${focusClass} inline-flex min-h-11 min-w-11 items-center font-semibold underline underline-offset-4`}
            href={eventHref(eventId, tenantSlug)}
          >
            {participationContent.reloadEvent}
          </a>
        </p>
        {closedMessage}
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
  const showRetry = canShowActions && retry !== null;
  const actionMessageState: EventParticipationActionState =
    retry !== null && !canRespond
      ? {
          status: "refresh",
          eventId,
          message: participationContent.retry.currentStatusUnavailable,
        }
      : actionState;

  function responseForm(requestedState: EventParticipationState, retrying = false) {
    const eventVersion = retry?.expectedParticipationVersion ?? version;
    const key = retry?.idempotencyKey ?? idempotencyKey;
    const desiredState = retry?.requestedState ?? requestedState;
    function captureSubmission(event: FormEvent<HTMLFormElement>) {
      const submitter = (event.nativeEvent as SubmitEvent).submitter;
      focusedSubmitterRef.current =
        submitter && submitter.ownerDocument.activeElement === submitter
          ? submitter
          : null;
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
          ref={retrying ? retryButtonRef : undefined}
          type="submit"
          value={desiredState}
        >
          {pending && retrying
            ? participationContent.savingButton
            : retrying
              ? participationContent.retrySameResponse(responseActionLabel(desiredState))
              : responseActionLabel(requestedState)}
        </button>
      </form>
    );
  }

  return (
    <section aria-labelledby="event-response-title" className="mt-8 border-t border-slate-200 pt-6">
      <h2 className="text-lg font-semibold" id="event-response-title">{participationContent.heading}</h2>
      {confirmed?.state === "going" && !pending && <Celebration />}
      <p
        aria-live="polite"
        className="mt-2 text-sm text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-950"
        ref={responseStatusRef}
        role="status"
        tabIndex={-1}
      >
        {retry === null && refresh === null
          ? state === null
            ? participationContent.noResponseYet
            : participationContent.responseStatus(stateLabel(state))
          : null}
      </p>

      {showRetry ? (
        <div className="mt-4 grid justify-items-start gap-3">
          {!pending ? <p className="text-sm text-amber-900" role="alert">{retry.message}</p> : null}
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

      {closedMessage}

      <p role="status" className={pending ? "mt-4 text-sm text-slate-700" : "sr-only"}>
        {pending ? participationContent.savingStatus : null}
      </p>

      {!showRetry && !pending ? (
        <div className="mt-4">
          <EventParticipationActionMessage state={actionMessageState} eventId={eventId} tenantSlug={tenantSlug} />
        </div>
      ) : null}
    </section>
  );
}

export function EventParticipationControls(props: Readonly<{
  eventId: string;
  tenantSlug: string;
  participation: InitialParticipation;
  canRespond: boolean;
}>) {
  const focusedSubmitterRef = useRef<HTMLElement | null>(null);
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
          focusedSubmitterRef={focusedSubmitterRef}
          canRespond={props.canRespond}
        />
      )}
    >
      <EventParticipationControlsContent
        {...props}
        onSubmission={onSubmission}
        focusedSubmitterRef={focusedSubmitterRef}
      />
    </EventParticipationActionErrorBoundary>
  );
}
