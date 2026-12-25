import "server-only";

const MAX_VERSION = 2147483647;
/** Minimal current relation state; inactive state holds a revision but no savedAt.
 * This is an offline model: persistence, retention and stale-after-purge policy are not implemented. */
export type OpportunitySavedState = Readonly<{ isSaved: true; version: number; savedAt: Date }> |
  Readonly<{ isSaved: false; version: number }>;
type Transition = Readonly<{ kind: "CREATE" | "UPDATE"; next: OpportunitySavedState }> |
  Readonly<{ kind: "NOOP" | "VERSION_CONFLICT" | "INVALID_STATE"; current: OpportunitySavedState | null }> |
  Readonly<{ kind: "INVALID_INPUT" }>;

function date(value: unknown): value is Date {
  return value instanceof Date && Number.isFinite(value.getTime());
}
function version(value: unknown, min: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= MAX_VERSION;
}
function exact(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(k => Object.prototype.hasOwnProperty.call(value, k));
}
function snapshot(value: unknown): OpportunitySavedState | null | undefined {
  if (value === null) return null;
  if (exact(value, ["isSaved","version","savedAt"]) && value.isSaved === true &&
      version(value.version,1) && date(value.savedAt)) return { isSaved:true,version:value.version,savedAt:new Date(value.savedAt) };
  if (exact(value, ["isSaved","version"]) && value.isSaved === false && version(value.version,1)) {
    return { isSaved:false,version:value.version };
  }
  return undefined;
}

/** Compute only a desired-state transition. The caller must already have evaluated current
 * GSC-14 and ownership and verified initial absence (not a purged/unknown generation).
 * A no-op is NOT a replay receipt. Future versions always conflict, stale opposite intents
 * never write. No implicit reset at integer overflow or any storage/notification/XP effects. */
export function resolveOpportunitySavedState(
  current: unknown, command: unknown, databaseTime: unknown,
): Transition {
  const state = snapshot(current);
  if (state === undefined || !date(databaseTime) ||
      !exact(command, ["desiredSaved","expectedVersion"]) || typeof command.desiredSaved !== "boolean" ||
      !version(command.expectedVersion,0)) return { kind:"INVALID_INPUT" };
  const currentVersion = state?.version ?? 0;
  if (command.expectedVersion > currentVersion) return {kind:"VERSION_CONFLICT",current:state};
  if ((state?.isSaved ?? false) === command.desiredSaved) return {kind:"NOOP",current:state};
  if (command.expectedVersion !== currentVersion) return {kind:"VERSION_CONFLICT",current:state};
  if (currentVersion === MAX_VERSION) return {kind:"INVALID_STATE",current:state};
  const next: OpportunitySavedState = command.desiredSaved
    ? {isSaved:true,version:currentVersion+1,savedAt:new Date(databaseTime)}
    : {isSaved:false,version:currentVersion+1};
  return {kind:state===null?"CREATE":"UPDATE",next};
}
