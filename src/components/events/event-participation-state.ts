export type EventParticipationState = "going" | "interested" | "withdrawn";

export type EventParticipationActionState =
  | Readonly<{ status: "idle" }>
  | Readonly<{
      status: "confirmed";
      eventId: string;
      state: EventParticipationState;
      participationVersion: number;
      idempotencyKey: string;
    }>
  | Readonly<{
      status: "retry";
      eventId: string;
      requestedState: EventParticipationState;
      expectedParticipationVersion: number;
      idempotencyKey: string;
      message: string;
    }>
  | Readonly<{
      status: "refresh";
      eventId: string;
      message: string;
    }>;

export const INITIAL_EVENT_PARTICIPATION_ACTION_STATE: EventParticipationActionState = {
  status: "idle",
};
