import "server-only";

import { createHash, timingSafeEqual } from "node:crypto";
import { isUuid } from "@/domain/identifiers/uuid";
import { XP_PILOT_DAILY_CAP } from "@/domain/xp/xp-ledger";
import {
  QUIZ_COMPLETION_XP, QUIZ_MAX_XP, QUIZ_QUESTION_COUNT,
  canStartQuiz, isQuizDate, isQuizDay, isQuizEdition, isQuizSnapshotForEdition, isQuizVersion,
  normalizeQuizAnswers, projectQuizQuestions, quizLocalDay, quizSnapshotDigest, quizSubmissionWindow, scoreQuizSnapshot,
  isQuizFingerprintKey, privateQuizFingerprint, type QuizFingerprintKey,
  type QuizAnswer, type QuizEdition,
} from "./daily-quiz-catalog";
import {
  evaluateQuizParticipation, quizScopeBound, type QuizParticipationFacts,
} from "./daily-quiz-policy";

// Owner-approved FG07 exact retry window; UTC elapsed time, not tenant calendar.
export const QUIZ_RECEIPT_WINDOW_MS = 48 * 60 * 60_000;

// Offline proposal types. No actual A10 source kind/enum, persistence,
// transactions, migration, roles, or route is introduced here.
export type QuizLogicalSource = Readonly<{tenantId:string;membershipId:string;quizDay:string}>;
export type QuizAttemptLineage = Readonly<{
  attemptId:string; generation:number; snapshotId:string; snapshotRevision:number; snapshotDigest:string; fingerprintKeyId:string;
  version:number; startedAt:Date; completedVersion?:number;
}>;
type QuizAttemptCore = Readonly<{
  source:QuizLogicalSource;
  editionId:string;
  editionDigest:string;
  lineage:QuizAttemptLineage;
  predecessors:readonly QuizAttemptLineage[];
}>;
export type QuizOwnResult = Readonly<{
  correct:number;
  questions:typeof QUIZ_QUESTION_COUNT;
  potentialXp:number;
  creditedXp:number;
  previouslyCreditedXp:number;
  xpDisposition:"AWARD"|"CAPPED"|"PREVIOUSLY_CONSUMED";
}>;
export type QuizRetryReceipt = Readonly<{key:string;keyId:string;intentDigest:string}>;
/** Minimal completed own-result facts. No snapshot fingerprint, receipt or
 * answer bank content is needed to read a canonical private aggregate. */
export type QuizCompletedAggregate = Readonly<{
  source:QuizLogicalSource; editionId:string;
  lineage:Pick<QuizAttemptLineage,"attemptId"|"generation"|"snapshotId"|"snapshotRevision"|"version"|"startedAt"|"completedVersion">;
  acceptedAt:Date; result:QuizOwnResult;
}>;
export type QuizAttempt =
  | (QuizAttemptCore & Readonly<{state:"open"|"voided"|"abandoned"}>)
  | (QuizAttemptCore & Readonly<{
    state:"completed"; result:QuizOwnResult; acceptedAt:Date;
    receipt:QuizRetryReceipt | null;
  }>);
export type QuizCompletionClaim = Readonly<{
  candidateKind:"quiz_completion"; source:QuizLogicalSource; editionId:string; editionDigest:string;
  lineage:QuizAttemptLineage; acceptedAt:Date; awardDay:string;
  correct:number; potentialXp:number; creditedXp:number; awardedBefore:number;
  entryType:"award"|"capped_award";
}>;
type Command=Readonly<{
  attemptId:string;generation:number;snapshotId:string;snapshotRevision:number;
  expectedVersion:number;key:string;answers:readonly QuizAnswer[];
}>;

export function quizEditionIdentityDigest(edition:QuizEdition):string{
  return createHash("sha256").update(JSON.stringify({tenantId:edition.tenantId,id:edition.id,day:edition.day,timezone:edition.timezone,
    opensAt:edition.opensAt.toISOString(),closesAt:edition.closesAt.toISOString()})).digest("hex");
}
function rec(value:unknown):value is Record<string,unknown>{return typeof value==="object"&&value!==null&&!Array.isArray(value);}
function sameSource(a:QuizLogicalSource,b:QuizLogicalSource):boolean{
  return a.tenantId===b.tenantId&&a.membershipId===b.membershipId&&a.quizDay===b.quizDay;
}
function sameCompletedLineage(predecessor:QuizAttemptLineage,claim:QuizAttemptLineage):boolean{
  return predecessor.attemptId===claim.attemptId&&predecessor.generation===claim.generation&&
    predecessor.snapshotId===claim.snapshotId&&predecessor.snapshotRevision===claim.snapshotRevision&&predecessor.snapshotDigest===claim.snapshotDigest&&predecessor.fingerprintKeyId===claim.fingerprintKeyId&&
    predecessor.completedVersion===claim.version&&claim.completedVersion===claim.version&&
    isQuizDate(predecessor.startedAt)&&isQuizDate(claim.startedAt)&&
    predecessor.startedAt.getTime()===claim.startedAt.getTime();
}
function ownSource(facts:QuizParticipationFacts,edition:QuizEdition):QuizLogicalSource{
  return {tenantId:facts.scope.tenantId,membershipId:facts.scope.membershipId,quizDay:edition.day};
}
function lineageValid(value:unknown,edition:QuizEdition):value is QuizAttemptLineage{
  return rec(value)&&isUuid(value.attemptId)&&isQuizVersion(value.generation)&&isUuid(value.snapshotId)&&
    isQuizVersion(value.snapshotRevision)&&isUuid(value.fingerprintKeyId)&&typeof value.snapshotDigest==="string"&&/^[a-f0-9]{64}$/.test(value.snapshotDigest)&&isQuizVersion(value.version)&&
    (value.completedVersion===undefined||(isQuizVersion(value.completedVersion)&&value.completedVersion>1&&value.completedVersion<=value.version))&&
    canStartQuiz(edition,value.startedAt);
}
function validCorrect(value:unknown):value is number{return typeof value==="number"&&Number.isInteger(value)&&value>=0&&value<=QUIZ_QUESTION_COUNT;}
function validOwnResult(value:unknown):value is QuizOwnResult{
  if(!rec(value)||!validCorrect(value.correct)||value.questions!==QUIZ_QUESTION_COUNT||
     value.potentialXp!==QUIZ_COMPLETION_XP+value.correct)return false;
  if(value.xpDisposition==="AWARD")return value.creditedXp===value.potentialXp&&value.previouslyCreditedXp===0;
  if(value.xpDisposition==="CAPPED")return value.creditedXp===0&&value.previouslyCreditedXp===0;
  return value.xpDisposition==="PREVIOUSLY_CONSUMED"&&value.creditedXp===0&&typeof value.previouslyCreditedXp==="number"&&
    Number.isInteger(value.previouslyCreditedXp)&&
    (value.previouslyCreditedXp===0||(value.previouslyCreditedXp>=QUIZ_COMPLETION_XP&&value.previouslyCreditedXp<=QUIZ_MAX_XP));
}
function validAttempt(value:unknown,edition:QuizEdition):value is QuizAttempt{
  if(!rec(value)||!rec(value.source)||value.source.tenantId!==edition.tenantId||value.source.quizDay!==edition.day||
    !isUuid(value.source.membershipId)||value.editionId!==edition.id||value.editionDigest!==quizEditionIdentityDigest(edition)||!lineageValid(value.lineage,edition)||
    !Array.isArray(value.predecessors)||value.predecessors.length!==value.lineage.generation-1)return false;
  const attempts=new Set([value.lineage.attemptId]), snapshots=new Set([value.lineage.snapshotId]);
  let previousRevision=0,previousVersion=0;
  for(let i=0;i<value.predecessors.length;i++){
    const p=value.predecessors[i];
    if(!lineageValid(p,edition)||p.generation!==i+1||attempts.has(p.attemptId)||snapshots.has(p.snapshotId)||
      p.snapshotRevision<=previousRevision||p.version<=previousVersion)return false;
    attempts.add(p.attemptId);snapshots.add(p.snapshotId);previousRevision=p.snapshotRevision;previousVersion=p.version;
  }
  if(value.lineage.snapshotRevision<=previousRevision||value.lineage.version<=previousVersion)return false;
  if(value.state==="open"||value.state==="abandoned")return value.lineage.completedVersion===undefined;
  if(value.state==="voided")return true;
  return value.state==="completed"&&value.lineage.completedVersion===value.lineage.version&&validOwnResult(value.result)&&isQuizDate(value.acceptedAt)&&
    quizSubmissionWindow(edition,value.lineage.startedAt,value.acceptedAt)==="OPEN"&&
    (value.receipt===null||(rec(value.receipt)&&isUuid(value.receipt.key)&&isUuid(value.receipt.keyId)&&value.receipt.keyId!==value.lineage.fingerprintKeyId&&typeof value.receipt.intentDigest==="string"&&/^[a-f0-9]{64}$/.test(value.receipt.intentDigest)));
}
function cloneResult(r:QuizOwnResult):QuizOwnResult{
  return {correct:r.correct,questions:r.questions,potentialXp:r.potentialXp,creditedXp:r.creditedXp,
    previouslyCreditedXp:r.previouslyCreditedXp,xpDisposition:r.xpDisposition};
}
function ownReadScope(facts:QuizParticipationFacts,edition:QuizEdition,attempt:Pick<QuizAttemptCore,"source">):boolean{
  const s=facts?.scope,m=facts?.membership;
  return !!s&&!!m&&isUuid(s.tenantId)&&isUuid(s.membershipId)&&isUuid(s.editionId)&&
    typeof s.identitySubjectId==="string"&&s.identitySubjectId.trim().length>0&&m.tenantId===s.tenantId&&
    m.id===s.membershipId&&m.identitySubjectId===s.identitySubjectId&&facts.tenant?.id===s.tenantId&&s.editionId===edition.id&&
    edition.tenantId===s.tenantId&&sameSource(attempt.source,ownSource(facts,edition));
}
function validCompletedAggregate(value:unknown,edition:QuizEdition):value is QuizCompletedAggregate{
  if(!rec(value)||!rec(value.source)||value.source.tenantId!==edition.tenantId||value.source.quizDay!==edition.day||
    !isUuid(value.source.membershipId)||value.editionId!==edition.id||!rec(value.lineage))return false;
  const l=value.lineage;
  return isUuid(l.attemptId)&&isQuizVersion(l.generation)&&isUuid(l.snapshotId)&&isQuizVersion(l.snapshotRevision)&&
    isQuizVersion(l.version)&&l.version>1&&l.completedVersion===l.version&&validOwnResult(value.result)&&
    isQuizDate(value.acceptedAt)&&quizSubmissionWindow(edition,l.startedAt,value.acceptedAt)==="OPEN";
}
/** Called only with a canonical aggregate from the independently authorized
 * own-scope reader. No receipt, snapshot digest or answer bank is needed. */
export function readOwnQuizAggregate(facts:QuizParticipationFacts,aggregate:unknown,readAllowed:unknown):QuizOwnResult|null{
  if(readAllowed!==true||!isQuizEdition(facts?.edition)||!validCompletedAggregate(aggregate,facts.edition)||
    !ownReadScope(facts,facts.edition,aggregate))return null;
  return cloneResult(aggregate.result);
}
/** Canonical private aggregate result read has a separate trusted read outcome.
 * It does not rerun arbitrary new participation/day/quiz-module policy. */
export function readOwnQuizResult(facts:QuizParticipationFacts,attempt:unknown,readAllowed:unknown):QuizOwnResult|null{
  if(!isQuizEdition(facts?.edition)||!validAttempt(attempt,facts.edition)||attempt.state!=="completed"||
    readAllowed!==true||!ownReadScope(facts,facts.edition,attempt))return null;
  return readOwnQuizAggregate(facts,attempt,readAllowed);
}
function snapshotMatches(facts:QuizParticipationFacts,edition:QuizEdition,lineage:QuizAttemptLineage,key:QuizFingerprintKey):boolean{
  return isQuizSnapshotForEdition(facts.snapshot,edition)&&facts.snapshot.id===lineage.snapshotId&&
    facts.snapshot.revision===lineage.snapshotRevision&&key.id===lineage.fingerprintKeyId&&quizSnapshotDigest(edition,facts.snapshot,key)===lineage.snapshotDigest;
}
function canParticipate(facts:QuizParticipationFacts,mode:"start"|"submit",startedAt?:Date){
  return evaluateQuizParticipation(facts,mode,startedAt);
}
/** Initial absence must be a verified server fact, not a purged/unknown generation.
 * source uniqueness/serialization remains a future DB obligation. */
export function proposeQuizStart(
  facts:QuizParticipationFacts,current:unknown,confirmedAbsent:unknown,newAttemptId:unknown,fingerprintKey:unknown,ownReadAllowed:unknown,
){
  if(!quizScopeBound(facts)||!isQuizEdition(facts.edition))return {kind:"DENIED"} as const;
  const edition=facts.edition;
  if(current!==null){
    if(ownReadAllowed!==true||!validAttempt(current,edition)||!ownReadScope(facts,edition,current))return {kind:"DENIED"} as const;
    if(current.state==="completed")return {kind:"ALREADY_COMPLETED"} as const;
    if(current.state==="voided")return {kind:"REPLACEMENT_POLICY_REQUIRED"} as const;
    if(current.state!=="open"||!isQuizFingerprintKey(fingerprintKey)||!snapshotMatches(facts,edition,current.lineage,fingerprintKey)||
      !canParticipate(facts,"submit",current.lineage.startedAt).allowed)return {kind:"DENIED"} as const;
    return {kind:"RESUME",attempt:current} as const;
  }
  if(confirmedAbsent!==true||!isQuizFingerprintKey(fingerprintKey)||!isUuid(newAttemptId)||!canParticipate(facts,"start").allowed||
    !isQuizSnapshotForEdition(facts.snapshot,edition))return {kind:"DENIED"} as const;
  const snapshotDigest=quizSnapshotDigest(edition,facts.snapshot,fingerprintKey);
  if(!snapshotDigest)return {kind:"DENIED"} as const;
  const attempt:QuizAttempt={state:"open",source:ownSource(facts,edition),editionId:edition.id,editionDigest:quizEditionIdentityDigest(edition),predecessors:[],
    lineage:{attemptId:newAttemptId,generation:1,snapshotId:facts.snapshot.id,snapshotRevision:facts.snapshot.revision,snapshotDigest,fingerprintKeyId:fingerprintKey.id,
      version:1,startedAt:new Date(facts.databaseTime)}};
  return {kind:"CREATE_ONCE",attempt} as const;
}
export function projectOwnedOpenQuizQuestions(facts:QuizParticipationFacts,attempt:unknown,fingerprintKey:unknown){
  if(!isQuizFingerprintKey(fingerprintKey)||!isQuizEdition(facts?.edition)||!validAttempt(attempt,facts.edition)||attempt.state!=="open"||
    !ownReadScope(facts,facts.edition,attempt)||!snapshotMatches(facts,facts.edition,attempt.lineage,fingerprintKey)||
    !canParticipate(facts,"submit",attempt.lineage.startedAt).allowed)return null;
  return projectQuizQuestions(facts.edition,facts.snapshot);
}
/** Pure synthetic verified-void lineage only. Ordinary retries cannot invoke
 * replacement. Late replacement and actual second-failure policy stay gated. */
export function proposeQuizReplacement(
  facts:QuizParticipationFacts,current:unknown,newAttemptId:unknown,verifiedVoid:unknown,fingerprintKey:unknown,
){
  if(!isQuizFingerprintKey(fingerprintKey)||!quizScopeBound(facts)||!isQuizEdition(facts.edition)||!validAttempt(current,facts.edition)||
    !ownReadScope(facts,facts.edition,current)||current.state!=="voided"||!isUuid(newAttemptId)||
    !rec(verifiedVoid)||verifiedVoid.fullyVerified!==true||
    (verifiedVoid.reason!=="invalid_question"&&verifiedVoid.reason!=="platform_failure")||
    verifiedVoid.attemptId!==current.lineage.attemptId||verifiedVoid.generation!==current.lineage.generation||
    verifiedVoid.version!==current.lineage.version)return {kind:"DENIED"} as const;
  if(!canStartQuiz(facts.edition,facts.databaseTime))return {kind:"REPLACEMENT_POLICY_REQUIRED"} as const;
  if(!canParticipate(facts,"start").allowed||!isQuizSnapshotForEdition(facts.snapshot,facts.edition)||
    facts.snapshot.revision<=current.lineage.snapshotRevision||
    newAttemptId===current.lineage.attemptId||facts.snapshot.id===current.lineage.snapshotId||
    current.predecessors.some(p=>p.attemptId===newAttemptId||p.snapshotId===(facts.snapshot as {id:string}).id)||
    !isQuizVersion(current.lineage.generation+1)||!isQuizVersion(current.lineage.version+1))return {kind:"DENIED"} as const;
  const snapshotDigest=quizSnapshotDigest(facts.edition,facts.snapshot,fingerprintKey);
  if(!snapshotDigest)return {kind:"DENIED"} as const;
  const attempt:QuizAttempt={state:"open",source:current.source,editionId:current.editionId,editionDigest:current.editionDigest,
    predecessors:[...current.predecessors,current.lineage],lineage:{
      attemptId:newAttemptId,generation:current.lineage.generation+1,
      snapshotId:facts.snapshot.id,snapshotRevision:facts.snapshot.revision,snapshotDigest,fingerprintKeyId:fingerprintKey.id,
      version:current.lineage.version+1,startedAt:new Date(facts.databaseTime),
    }};
  return {kind:"REPLACE_VERIFIED_VOID",attempt} as const;
}
export function parseQuizSubmitCommand(value:unknown):Command|null{
  if(!rec(value)||Object.keys(value).length!==7||
    !["attemptId","generation","snapshotId","snapshotRevision","expectedVersion","key","answers"].every(k=>Object.prototype.hasOwnProperty.call(value,k))||
    !isUuid(value.attemptId)||!isQuizVersion(value.generation)||
    !isUuid(value.snapshotId)||!isQuizVersion(value.snapshotRevision)||!isQuizVersion(value.expectedVersion)||!isUuid(value.key))return null;
  const answers=normalizeQuizAnswers(value.answers);
  return answers?{attemptId:value.attemptId,generation:value.generation,snapshotId:value.snapshotId,
    snapshotRevision:value.snapshotRevision,expectedVersion:value.expectedVersion,key:value.key,answers}:null;
}
function intentDigest(command:Command,key:QuizFingerprintKey,attempt:Pick<QuizAttemptCore,"source"|"editionId"|"editionDigest">):string{
  // Canonical private digest only, never raw answers in the proposed ledger.
  const {attemptId,generation,snapshotId,snapshotRevision,expectedVersion,answers}=command;
  return privateQuizFingerprint(key,"intent",{source:attempt.source,editionId:attempt.editionId,editionDigest:attempt.editionDigest,attemptId,generation,snapshotId,snapshotRevision,expectedVersion,answers});
}
function sameGeneration(command:Command,lineage:Pick<QuizAttemptLineage,"attemptId"|"generation"|"snapshotId"|"snapshotRevision">):boolean{
  return command.attemptId===lineage.attemptId&&command.generation===lineage.generation&&
    command.snapshotId===lineage.snapshotId&&command.snapshotRevision===lineage.snapshotRevision;
}
function capBefore(value:unknown):value is number{
  return typeof value==="number"&&Number.isSafeInteger(value)&&value>=0&&value<=XP_PILOT_DAILY_CAP;
}
function matchingPriorClaim(value:unknown,attempt:QuizAttempt,edition:QuizEdition):value is QuizCompletionClaim{
  if(!rec(value)||value.candidateKind!=="quiz_completion"||!rec(value.source)||
    !sameSource(value.source as QuizLogicalSource,attempt.source)||value.editionId!==attempt.editionId||value.editionDigest!==attempt.editionDigest||
    !lineageValid(value.lineage,edition)||!attempt.predecessors.some(p=>sameCompletedLineage(p,value.lineage as QuizAttemptLineage))||
    !isQuizDate(value.acceptedAt)||quizSubmissionWindow(edition,value.lineage.startedAt,value.acceptedAt)!=="OPEN"||
    !isQuizDay(value.awardDay)||quizLocalDay(value.acceptedAt,edition.timezone)!==value.awardDay||
    !validCorrect(value.correct)||value.potentialXp!==QUIZ_COMPLETION_XP+value.correct||!capBefore(value.awardedBefore))return false;
  const fits=value.awardedBefore+value.potentialXp<=XP_PILOT_DAILY_CAP;
  return value.entryType===(fits?"award":"capped_award")&&value.creditedXp===(fits?value.potentialXp:0);
}
/** Own-result retry uses a minimal, previously validated aggregate projection.
 * The caller establishes actual own scope and exact typed claim lineage.
 * After expiry, do not even examine a supplied private receipt or key. */
export function proposeOwnedCompletedQuizRetry(input:Readonly<{
  facts:QuizParticipationFacts;aggregate:unknown;command:unknown;ownResultReadAllowed:unknown;
  receipt:unknown;receiptKey:unknown;
}>){
  const {facts,aggregate}=input;
  if(input.ownResultReadAllowed!==true||!isQuizEdition(facts?.edition)||!validCompletedAggregate(aggregate,facts.edition)||
    !ownReadScope(facts,facts.edition,aggregate))return {kind:"DENIED"} as const;
  const result=readOwnQuizAggregate(facts,aggregate,true);
  if(!result)return {kind:"DENIED"} as const;
  const command=parseQuizSubmitCommand(input.command);
  if(!command)return {kind:"INVALID_INPUT"} as const;
  if(!sameGeneration(command,aggregate.lineage))return {kind:"VERSION_CONFLICT"} as const;
  if(!isQuizDate(facts.databaseTime)||facts.databaseTime<aggregate.acceptedAt)return {kind:"UNAVAILABLE"} as const;
  if(facts.databaseTime.getTime()-aggregate.acceptedAt.getTime()>=QUIZ_RECEIPT_WINDOW_MS)
    return {kind:"ALREADY_COMPLETED",receiptExpired:true,result} as const;
  const receipt=input.receipt;
  if(!rec(receipt)||!isUuid(receipt.key)||!isUuid(receipt.keyId)||typeof receipt.intentDigest!=="string"||
    !/^[a-f0-9]{64}$/.test(receipt.intentDigest))return {kind:"UNAVAILABLE"} as const;
  const receiptKey=input.receiptKey;
  if(!isQuizFingerprintKey(receiptKey)||receiptKey.id!==receipt.keyId)return {kind:"DENIED"} as const;
  if(command.key===receipt.key)return intentDigest(command,receiptKey,{
    source:aggregate.source,editionId:aggregate.editionId,editionDigest:quizEditionIdentityDigest(facts.edition),
  })===receipt.intentDigest?{kind:"REPLAY",result} as const:{kind:"IDEMPOTENCY_CONFLICT"} as const;
  return {kind:"ALREADY_COMPLETED",result} as const;
}
/** Pure finalize proposal only. Runtime must hold exact same common A10 cap lock,
 * derive fresh DB clock after waits, prove day and source, and commit all facts or
 * none. A late classification has no mutation or XP effect by itself. */
export function proposeQuizFinalization(input:Readonly<{
  facts:QuizParticipationFacts;attempt:unknown;command:unknown;ownResultReadAllowed:unknown;
  lockedAwardDay:unknown;awardedBefore:unknown;priorClaim:unknown;fingerprintKey:unknown;receiptKey:unknown;
}>){
  const {facts,attempt,fingerprintKey,receiptKey}=input;
  if(input.ownResultReadAllowed!==true||!isQuizEdition(facts?.edition)||!validAttempt(attempt,facts.edition)||
    !ownReadScope(facts,facts.edition,attempt))return {kind:"DENIED"} as const;
  const edition=facts.edition;
  if(attempt.state==="completed")return proposeOwnedCompletedQuizRetry({
    facts,aggregate:attempt,command:input.command,ownResultReadAllowed:input.ownResultReadAllowed,
    receipt:attempt.receipt,receiptKey,
  });
  const command=parseQuizSubmitCommand(input.command);
  if(!command)return {kind:"INVALID_INPUT"} as const;
  if(!sameGeneration(command,attempt.lineage))return {kind:"VERSION_CONFLICT"} as const;
  if(attempt.state!=="open")return {kind:"UNAVAILABLE"} as const;
  if(!isQuizFingerprintKey(fingerprintKey)||fingerprintKey.id!==attempt.lineage.fingerprintKeyId||
    !isQuizFingerprintKey(receiptKey)||receiptKey.id===fingerprintKey.id||
    timingSafeEqual(receiptKey.material,fingerprintKey.material))return {kind:"DENIED"} as const;
  const digest=intentDigest(command,receiptKey,attempt);
  if(!quizScopeBound(facts)||!snapshotMatches(facts,edition,attempt.lineage,fingerprintKey))return {kind:"VERSION_CONFLICT"} as const;
  const gate=canParticipate(facts,"submit",attempt.lineage.startedAt);
  if(!gate.allowed){
    if(gate.denial.code==="RESOURCE_NOT_ACTIVE"&&facts.resourceState==="ACTIVE"&&
      facts.tenant?.timezone===edition.timezone&&quizSubmissionWindow(edition,attempt.lineage.startedAt,facts.databaseTime)==="ABANDONED")
      return {kind:"ABANDONED_CANDIDATE"} as const;
    return {kind:"DENIED",code:gate.denial.code} as const;
  }
  if(command.expectedVersion!==attempt.lineage.version||!isQuizVersion(attempt.lineage.version+1))return {kind:"VERSION_CONFLICT"} as const;
  const score=scoreQuizSnapshot(edition,facts.snapshot,command.answers);
  if(!score)return {kind:"INVALID_ANSWERS"} as const;
  const awardDay=quizLocalDay(facts.databaseTime,edition.timezone);
  if(!awardDay||!isQuizDay(input.lockedAwardDay)||input.lockedAwardDay!==awardDay)return {kind:"RETRY_AWARD_DAY"} as const;
  let result:QuizOwnResult,claim:QuizCompletionClaim|null=null;
  if(input.priorClaim!==null){
    if(!matchingPriorClaim(input.priorClaim,attempt,edition))return {kind:"UNAVAILABLE"} as const;
    result={...score,creditedXp:0,previouslyCreditedXp:input.priorClaim.creditedXp,xpDisposition:"PREVIOUSLY_CONSUMED"};
  }else{
    if(!capBefore(input.awardedBefore))return {kind:"UNAVAILABLE"} as const;
    const fits=input.awardedBefore+score.potentialXp<=XP_PILOT_DAILY_CAP;
    const creditedXp=fits?score.potentialXp:0;
    result={...score,creditedXp,previouslyCreditedXp:0,xpDisposition:fits?"AWARD":"CAPPED"};
    claim={candidateKind:"quiz_completion",source:attempt.source,editionId:attempt.editionId,editionDigest:attempt.editionDigest,
      lineage:{...attempt.lineage,version:attempt.lineage.version+1,completedVersion:attempt.lineage.version+1},
      acceptedAt:new Date(facts.databaseTime),awardDay,correct:score.correct,potentialXp:score.potentialXp,
      creditedXp,awardedBefore:input.awardedBefore,entryType:fits?"award":"capped_award"};
  }
  const next={...attempt,state:"completed" as const,lineage:{...attempt.lineage,version:attempt.lineage.version+1,completedVersion:attempt.lineage.version+1},
    acceptedAt:new Date(facts.databaseTime),result,receipt:{key:command.key,keyId:receiptKey.id,intentDigest:digest}};
  return {kind:"FINALIZE_ATOMIC_CANDIDATE",next,claim,result:cloneResult(result)} as const;
}
