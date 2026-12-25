import "server-only";

import { createHmac } from "node:crypto";

import { isUuid } from "@/domain/identifiers/uuid";
import { isValidIanaTimezone } from "@/domain/tenancy/tenant";

// Explicit Product choices approved 25 December 2026. This pure module is
// unexposed; content policy and future runtime authority are separate.
export const QUIZ_QUESTION_COUNT = 5 as const;
export const QUIZ_GRACE_MS = 15 * 60_000;
export const QUIZ_COMPLETION_XP = 5 as const;
export const QUIZ_XP_PER_CORRECT = 1 as const;
export const QUIZ_MAX_XP = 10 as const;

export type QuizEdition = Readonly<{
  tenantId: string;
  id: string;
  day: string;
  timezone: string;
  opensAt: Date;
  closesAt: Date;
}>;
export type QuizOption = Readonly<{ id: string; text: string }>;
/** Synthetic/trusted approval and eligibility evidence; not actual bank authority. */
export type QuizQuestionSnapshot = Readonly<{
  tenantId: string;
  sourceQuestionId: string;
  sourceVersion: number;
  id: string;
  text: string;
  options: readonly QuizOption[];
  correctOptionId: string;
  active: true;
  tenantApproved: true;
  eligible: true;
}>;
export type QuizSnapshot = Readonly<{
  tenantId: string;
  editionId: string;
  editionDay: string;
  id: string;
  revision: number;
  questions: readonly QuizQuestionSnapshot[];
}>;
export type QuizAnswer = Readonly<{ questionId: string; optionId: string }>;
export type QuizScore = Readonly<{ correct: number; questions: typeof QUIZ_QUESTION_COUNT; potentialXp: number }>;

export function isQuizVersion(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 2147483647;
}
export function isQuizDate(value: unknown): value is Date {
  return value instanceof Date && Number.isFinite(value.getTime());
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function nonempty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
export function isQuizDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const instant = new Date(value + "T00:00:00.000Z");
  return isQuizDate(instant) && instant.toISOString().slice(0, 10) === value;
}
function localParts(instant: Date, timezone: string) {
  return Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  }).formatToParts(instant).map(({ type, value }) => [type, value]));
}
/** Pure check from an authoritative UTC instant. The future transaction still
 * derives that instant and its timezone under the approved DB lock boundary. */
export function quizLocalDay(instant: unknown, timezone: unknown): string | null {
  if (!isQuizDate(instant) || !isValidIanaTimezone(timezone)) return null;
  try {
    const p = localParts(instant, timezone);
    const day = p.year.padStart(4, "0") + "-" + p.month + "-" + p.day;
    return isQuizDay(day) ? day : null;
  } catch {
    return null;
  }
}
function nextDay(day: string): string {
  const utcCalendar = new Date(day + "T00:00:00.000Z");
  utcCalendar.setUTCDate(utcCalendar.getUTCDate() + 1);
  return utcCalendar.toISOString().slice(0, 10);
}
function midnight(instant: Date, timezone: string): boolean {
  const p = localParts(instant, timezone);
  return p.hour === "00" && p.minute === "00" && p.second === "00" && instant.getUTCMilliseconds() === 0;
}
/** Validates immutable edition UTC boundaries, not a browser-created day.
 * Fail closed if a separately reviewed timezone/calendar case cannot be validated. */
export function isQuizEdition(value: unknown): value is QuizEdition {
  if (!record(value) || !isUuid(value.tenantId) || !isUuid(value.id) ||
      !isQuizDay(value.day) || !isValidIanaTimezone(value.timezone) ||
      !isQuizDate(value.opensAt) || !isQuizDate(value.closesAt) || value.opensAt >= value.closesAt) return false;
  try {
    return quizLocalDay(value.opensAt, value.timezone) === value.day &&
      quizLocalDay(value.closesAt, value.timezone) === nextDay(value.day) &&
      midnight(value.opensAt, value.timezone) && midnight(value.closesAt, value.timezone);
  } catch {
    return false;
  }
}
export function canStartQuiz(edition: unknown, now: unknown): boolean {
  return isQuizEdition(edition) && isQuizDate(now) && now >= edition.opensAt && now < edition.closesAt;
}
export function quizSubmissionWindow(edition: unknown, startedAt: unknown, acceptedAt: unknown): "OPEN" | "ABANDONED" | "INVALID" {
  if (!isQuizEdition(edition) || !isQuizDate(startedAt) || !isQuizDate(acceptedAt) ||
      !canStartQuiz(edition, startedAt) || acceptedAt < startedAt) return "INVALID";
  return acceptedAt.getTime() <= edition.closesAt.getTime() + QUIZ_GRACE_MS ? "OPEN" : "ABANDONED";
}
function isQuestion(value: unknown): value is QuizQuestionSnapshot {
  if (!record(value) || !isUuid(value.tenantId) || !isUuid(value.sourceQuestionId) ||
      !isUuid(value.id) || !isQuizVersion(value.sourceVersion) || !nonempty(value.text) ||
      value.active !== true || value.tenantApproved !== true || value.eligible !== true ||
      !isUuid(value.correctOptionId) || !Array.isArray(value.options) ||
      value.options.length < 3 || value.options.length > 4) return false;
  const ids = new Set<string>(), texts = new Set<string>();
  for (const option of value.options) {
    if (!record(option) || !isUuid(option.id) || !nonempty(option.text) ||
        ids.has(option.id) || texts.has(option.text.trim())) return false;
    ids.add(option.id); texts.add(option.text.trim());
  }
  return ids.has(value.correctOptionId);
}
function cloneQuestion(q: QuizQuestionSnapshot): QuizQuestionSnapshot {
  return Object.freeze({
    tenantId:q.tenantId, sourceQuestionId:q.sourceQuestionId, sourceVersion:q.sourceVersion,
    id:q.id, text:q.text, options:Object.freeze(q.options.map(o=>Object.freeze({ id:o.id, text:o.text }))),
    correctOptionId:q.correctOptionId, active:true as const, tenantApproved:true as const, eligible:true as const,
  });
}
/** Select exactly five distinct valid approved candidates in supplied trusted
 * order. The caller supplies exclusions under the separate no-repeat policy;
 * no unapproved 50-bank, seven-day or forced reuse thresholds here. */
export function createQuizSnapshot(
  edition: unknown, snapshotId: unknown, revision: unknown,
  orderedCandidates: unknown, excludedSourceIds: unknown,
): QuizSnapshot | null {
  if (!isQuizEdition(edition) || !isUuid(snapshotId) || !isQuizVersion(revision) ||
      !Array.isArray(orderedCandidates) || !(excludedSourceIds instanceof Set) ||
      [...excludedSourceIds].some(id => !isUuid(id))) return null;
  const chosen: QuizQuestionSnapshot[] = [], sourceIds = new Set<string>(), questionIds = new Set<string>();
  for (const question of orderedCandidates) {
    if (!isQuestion(question) || question.tenantId !== edition.tenantId ||
        excludedSourceIds.has(question.sourceQuestionId) || sourceIds.has(question.sourceQuestionId) ||
        questionIds.has(question.id)) continue;
    sourceIds.add(question.sourceQuestionId); questionIds.add(question.id);
    chosen.push(cloneQuestion(question));
    if (chosen.length === QUIZ_QUESTION_COUNT) break;
  }
  return chosen.length === QUIZ_QUESTION_COUNT ? Object.freeze({
    tenantId:edition.tenantId, editionId:edition.id, editionDay:edition.day,
    id:snapshotId, revision, questions:Object.freeze(chosen),
  }) : null;
}
export function isQuizSnapshotForEdition(value: unknown, edition: unknown): value is QuizSnapshot {
  if (!isQuizEdition(edition) || !record(value) || value.tenantId !== edition.tenantId ||
      value.editionId !== edition.id || value.editionDay !== edition.day ||
      !isUuid(value.id) || !isQuizVersion(value.revision) ||
      !Array.isArray(value.questions) || value.questions.length !== QUIZ_QUESTION_COUNT ||
      !value.questions.every(q=>isQuestion(q)&&q.tenantId===edition.tenantId)) return false;
  return new Set(value.questions.map(q=>q.sourceQuestionId)).size===QUIZ_QUESTION_COUNT &&
    new Set(value.questions.map(q=>q.id)).size===QUIZ_QUESTION_COUNT;
}
/** Immutable content fingerprint for the private attempt lineage. Not a DTO,
 * hash of raw answer submissions, or proof of an actual approved source. */
export type QuizFingerprintKey = Readonly<{id:string; material:Uint8Array}>;
/** Explicit server-private key evidence. This pure code neither generates nor
 * provisions production keys; their lifecycle/retention remains gated. */
export function isQuizFingerprintKey(value:unknown):value is QuizFingerprintKey{
  return record(value)&&isUuid(value.id)&&value.material instanceof Uint8Array&&
    value.material.byteLength===32&&value.material.some(byte=>byte!==0);
}
/** Keyed, separate purposes prevent offline guesses of the five low-entropy
 * answer choices or correct-key vector from a leaked fingerprint alone. */
export function privateQuizFingerprint(key:QuizFingerprintKey,purpose:"snapshot"|"intent",canonical:unknown):string{
  return createHmac("sha256",key.material).update("campushub:quiz:"+purpose+":v1\0").update(key.id).update("\0")
    .update(JSON.stringify(canonical)).digest("hex");
}
export function quizSnapshotDigest(edition:unknown,snapshot:unknown,key:unknown):string|null{
  if(!isQuizFingerprintKey(key)||!isQuizSnapshotForEdition(snapshot,edition)||!isQuizEdition(edition))return null;
  const canonical=snapshot.questions.map(q=>({
    tenantId:q.tenantId,sourceQuestionId:q.sourceQuestionId,sourceVersion:q.sourceVersion,id:q.id,text:q.text,
    options:q.options.map(({id,text})=>({id,text})),correctOptionId:q.correctOptionId,
  }));
  return privateQuizFingerprint(key,"snapshot",{tenantId:edition.tenantId,editionId:edition.id,editionDay:edition.day,snapshotId:snapshot.id,revision:snapshot.revision,questions:canonical});
}
/** Only the question DTO, never keys, approval/source IDs or explanation. The
 * caller must first authorize the exact owned open attempt. */
export function projectQuizQuestions(edition: unknown, snapshot: unknown) {
  if (!isQuizSnapshotForEdition(snapshot, edition)) return null;
  return snapshot.questions.map(q=>({id:q.id,text:q.text,options:q.options.map(o=>({id:o.id,text:o.text}))}));
}
export function normalizeQuizAnswers(value: unknown): readonly QuizAnswer[] | null {
  if (!Array.isArray(value) || value.length !== QUIZ_QUESTION_COUNT) return null;
  const ids = new Set<string>(), answers: QuizAnswer[] = [];
  for (const answer of value) {
    if (!record(answer) || Object.keys(answer).length !== 2 ||
        !Object.prototype.hasOwnProperty.call(answer,"questionId") || !Object.prototype.hasOwnProperty.call(answer,"optionId") || !isUuid(answer.questionId) ||
        !isUuid(answer.optionId) || ids.has(answer.questionId)) return null;
    ids.add(answer.questionId); answers.push({questionId:answer.questionId,optionId:answer.optionId});
  }
  return answers.sort((a,b)=>a.questionId.localeCompare(b.questionId));
}
export function scoreQuizSnapshot(edition: unknown, snapshot: unknown, value: unknown): QuizScore | null {
  if (!isQuizSnapshotForEdition(snapshot, edition)) return null;
  const answers = normalizeQuizAnswers(value);
  if (!answers) return null;
  const byId = new Map(answers.map(a=>[a.questionId,a.optionId]));
  let correct = 0;
  for (const question of snapshot.questions) {
    const answer = byId.get(question.id);
    if (!question.options.some(option=>option.id===answer)) return null;
    if (answer === question.correctOptionId) correct++;
  }
  return {correct,questions:QUIZ_QUESTION_COUNT,potentialXp:QUIZ_COMPLETION_XP+correct*QUIZ_XP_PER_CORRECT};
}
