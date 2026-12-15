/**
 * Server-owned MFA session reference. It contains only the provider-subject
 * and exact session identifiers and must never be populated from browser
 * parameters or used as a reusable authorization permit.
 */
export type MfaSessionReference = Readonly<{
  identitySubjectId: string;
  sessionId: string;
}>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Strictly accepts only the two exact non-empty server-owned reference fields.
 * Missing, malformed, or extra fields fail closed by returning null.
 */
export function parseMfaSessionReference(
  value: unknown,
): MfaSessionReference | null {
  if (!isRecord(value)) {
    return null;
  }

  const keys = Object.keys(value);
  if (
    keys.length !== 2 ||
    !keys.includes("identitySubjectId") ||
    !keys.includes("sessionId")
  ) {
    return null;
  }

  const { identitySubjectId, sessionId } = value;
  if (!isNonEmptyString(identitySubjectId) || !isNonEmptyString(sessionId)) {
    return null;
  }

  return Object.freeze({ identitySubjectId, sessionId });
}
