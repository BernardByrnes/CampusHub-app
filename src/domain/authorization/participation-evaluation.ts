import "server-only";

/** GSC-14 semantic order. Physical lock order and identity admission are separate.
 * This pure function does not establish trust, read resources, mutate state or authorize transport. */
export const PARTICIPATION_STAGES = [
  "tenant", "module", "resource", "membership", "assurance", "audience", "verifiedAttributes", "prerequisites",
] as const;
type Stage = (typeof PARTICIPATION_STAGES)[number];
type Denial = Readonly<{ code: string }>;
export type ParticipationChecks<T extends Denial> = Readonly<Record<Stage, () => T | null>>;
export type OrderedParticipationDecision<T extends Denial> =
  Readonly<{ allowed: true }> | Readonly<{ allowed: false; denial: T }>;

/** Every stage is required. First denial wins; malformed/unavailable stage fails closed.
 * Callers provide only trusted, already scoped facts. No returned decision is a reusable permit. */
export function evaluateOrderedParticipation<T extends Denial>(
  checks: ParticipationChecks<T>, fallback: T,
): OrderedParticipationDecision<T> {
  for (const stage of PARTICIPATION_STAGES) {
    try {
      const check = checks?.[stage];
      if (typeof check !== "function") return { allowed: false, denial: fallback };
      const result = check();
      if (result === null) continue;
      if (!result || typeof result.code !== "string" || result.code.length === 0) {
        return { allowed: false, denial: fallback };
      }
      return { allowed: false, denial: result };
    } catch {
      return { allowed: false, denial: fallback };
    }
  }
  return { allowed: true };
}
