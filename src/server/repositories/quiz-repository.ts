import "server-only";

import { randomUUID } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { assuranceAtLeast, parseAssuranceLevel } from "@/domain/authorization/assurance-level";
import type { TrustedRequestContext } from "@/domain/authorization/trusted-request-context";
import { isUuid } from "@/domain/identifiers/uuid";
import {
  createQuizSnapshot, isQuizDate, isQuizDay, isQuizEdition, isQuizFingerprintKey, isQuizSnapshotForEdition, isQuizVersion,
  projectQuizQuestions, quizLocalDay, QUIZ_COMPLETION_XP, QUIZ_GRACE_MS, QUIZ_MAX_XP, QUIZ_QUESTION_COUNT,
  type QuizEdition, type QuizFingerprintKey, type QuizQuestionSnapshot, type QuizSnapshot,
} from "@/domain/quiz/daily-quiz-catalog";
import {
  parseQuizSubmitCommand, projectOwnedOpenQuizQuestions, proposeOwnedCompletedQuizRetry,
  proposeQuizFinalization, proposeQuizStart, quizEditionIdentityDigest, readOwnQuizAggregate,
  QUIZ_RECEIPT_WINDOW_MS, type QuizAttempt, type QuizAttemptLineage, type QuizCompletedAggregate,
  type QuizCompletionClaim, type QuizOwnResult, type QuizRetryReceipt,
} from "@/domain/quiz/daily-quiz-attempt";
import type { QuizParticipationFacts } from "@/domain/quiz/daily-quiz-policy";
import { XP_PILOT_DAILY_CAP } from "@/domain/xp/xp-ledger";
import type { CampusHubDatabase } from "@/server/db/client";
import {
  memberships, quizAttemptGenerations, quizAttempts, quizCompletionSources, quizEditions,
  quizRetryReceipts, quizSnapshotItems, quizSnapshots, tenantModuleStates, tenants, xpLedgerEntries, xpSourceClaims,
} from "@/server/db/schema";
import { lockTenantMembershipXpDayInTransaction } from "@/server/repositories/xp-ledger-repository";
import type {OwnPlaySessionGuard} from "@/server/play/play-session-guard";

// Local unexposed A10 transaction source. No live composition/factory, content
// approval, key provisioning or actual restricted-role/session authorization.
// The trusted request context is server-produced input, NOT a DB permit. Every
// operation rebinds current scope with the authoritative rows in its transaction.
type Database = Pick<CampusHubDatabase, "transaction">;
type Transaction = Pick<CampusHubDatabase, "select" | "insert" | "update" | "execute">;
const RULE="quiz.completion" as const;
const KIND="daily_quiz_completion" as const;
const OCCURRENCE="initial_eligible_quiz_day_completion" as const;
const RULE_VERSION=1 as const;

type CandidateQuestion = Omit<QuizQuestionSnapshot,"active"|"tenantApproved"|"eligible">;
export type QuizSnapshotCandidate = Readonly<{
  tenantId:string; editionId:string; editionDay:string; id:string; revision:number;
  questions:readonly CandidateQuestion[];
}>;
/** Deliberately unbound port. Only synthetic, explicitly authorized local test
 * evidence exists now. A future reviewed first-party authority must establish
 * the exact source provenance and policy; never put request flags here. The key
 * port has NO default, real provider, key generation or lifecycle/cleanup job. */
export type UnexposedQuizEvidencePort = Readonly<{
  confirmSnapshot(candidate:QuizSnapshotCandidate):Promise<unknown>;
  snapshotKey(id:string|null):Promise<unknown>;
  receiptKey(id:string|null):Promise<unknown>;
}>;
type Denial = "DENIED"|"UNAVAILABLE"|"VERSION_CONFLICT"|"INVALID_INPUT"|"INVALID_ANSWERS"|"ABANDONED_CANDIDATE"|"RETRY_AWARD_DAY"|"REPLACEMENT_POLICY_REQUIRED"|"IDEMPOTENCY_CONFLICT";
export type QuizRepositoryOutcome =
  | Readonly<{kind:Denial}>
  | Readonly<{kind:"STARTED"|"RESUMED";attempt:Readonly<{attemptId:string;generation:number;snapshotId:string;snapshotRevision:number;expectedVersion:number}>;
      questions:NonNullable<ReturnType<typeof projectQuizQuestions>>;submissionClosesAt:string}>
  | Readonly<{kind:"OWN_RESULT"|"COMPLETED"|"REPLAY"|"ALREADY_COMPLETED";result:QuizOwnResult;receiptExpired?:true}>;
type Failure = Readonly<{kind:Denial}>;
const fail=(kind:Denial="UNAVAILABLE"):Failure=>({kind});
function abort(kind:Denial="UNAVAILABLE"):never{
  // Private function identity distinguishes intentional aborts without
  // exposing any class, module-load effects or adapter-controlled error text.
  throw Object.assign(new Error("Quiz transaction aborted"),{quizAbort:abort,outcome:fail(kind)});
}
async function transact(database:Database,context:TrustedRequestContext,guard:OwnPlaySessionGuard|undefined,operation:(tx:Transaction)=>Promise<QuizRepositoryOutcome>):Promise<QuizRepositoryOutcome>{
  try{return await database.transaction(async tx=>{
    const result=await operation(tx);
    if(guard&&result.kind!=="DENIED"&&!await guard.recheck(tx,context))abort("DENIED");
    return result;
  });}
  catch(error){
    if(rec(error)&&error.quizAbort===abort&&rec(error.outcome))return error.outcome as Failure;
    // Bounded fixture diagnostic: never log query, arguments, content, identity or secrets.
    // Actual signed mock-city QA can retain a SQLSTATE/constraint label without exposing data.
    if(guard&&process.env.CAMPUSHUB_AUTH_TEST_INTEGRATION==="1"&&process.env.CAMPUSHUB_PLAY_QA_CONTENT&&rec(error)){
      const cause=rec(error.cause)?error.cause:error;
      const code=typeof cause.code==="string"&&/^[0-9A-Z]{5}$/.test(cause.code)?cause.code:"no-sqlstate";
      const constraint=typeof cause.constraint==="string"&&/^[a-z_0-9]{1,80}$/.test(cause.constraint)?cause.constraint:"none";
      console.warn("PLAY_QA_TRANSACTION",code,constraint);
    }
    return fail();
  }
}
function rec(value:unknown):value is Record<string,unknown>{return typeof value==="object"&&value!==null&&!Array.isArray(value);}
function sameDate(a:unknown,b:unknown):boolean{return isQuizDate(a)&&isQuizDate(b)&&a.getTime()===b.getTime();}
function safeCount(value:unknown,max:number):value is number{return typeof value==="number"&&Number.isInteger(value)&&value>=0&&value<=max;}
function onlyRow<T>(rows:readonly T[]):T{if(rows.length!==1)abort();return rows[0]!;}

type LockedScope = Readonly<{
 tenant:{id:string;status:"active";timezone:string};
 module:{tenantId:string;module:"quiz";enabled:true;version:number};
 membership:{tenantId:string;id:string;identitySubjectId:string;lifecycle:"verified";assuranceLevel:"L1"|"L2"|"L3"};
}>;

async function lockScope(tx:Transaction,context:TrustedRequestContext,guard?:OwnPlaySessionGuard):Promise<LockedScope|null>{
  if(!context||!isUuid(context.tenantId)||!isUuid(context.membershipId)||
    typeof context.identitySubjectId!=="string"||context.identitySubjectId.trim().length===0)return null;
  const [t]=await tx.select({id:tenants.id,status:tenants.status,timezone:tenants.timezone})
    .from(tenants).where(eq(tenants.id,context.tenantId)).limit(1).for("share");
  if(!t||t.id!==context.tenantId||t.status!=="active")return null;
  const [m]=await tx.select({tenantId:tenantModuleStates.tenantId,module:tenantModuleStates.module,enabled:tenantModuleStates.enabled,version:tenantModuleStates.version})
    .from(tenantModuleStates).where(and(eq(tenantModuleStates.tenantId,t.id),eq(tenantModuleStates.module,"quiz"))).limit(1).for("share");
  if(!m||m.tenantId!==t.id||m.module!=="quiz"||m.enabled!==true||!isQuizVersion(m.version))return null;
  const [member]=await tx.select({tenantId:memberships.tenantId,id:memberships.id,identitySubjectId:memberships.identitySubjectId,
      lifecycle:memberships.lifecycle,assuranceLevel:memberships.assuranceLevel})
    .from(memberships).where(and(eq(memberships.tenantId,t.id),eq(memberships.id,context.membershipId),
      eq(memberships.identitySubjectId,context.identitySubjectId))).limit(1).for("share");
  const assurance=parseAssuranceLevel(member?.assuranceLevel);
  // Preserve current verified-only engineering boundary; do not widen on_leave.
  if(!member||member.tenantId!==t.id||member.id!==context.membershipId||member.identitySubjectId!==context.identitySubjectId||
    member.lifecycle!=="verified"||!assurance||!assuranceAtLeast(assurance,"L1")||assurance==="L0")return null;
  if(guard&&!await guard.lock(tx,context))return null;
  return {tenant:{...t,status:"active"},module:{...m,module:"quiz",enabled:true},
    membership:{...member,lifecycle:"verified",assuranceLevel:assurance}};
}
type LockedEdition = QuizEdition&Readonly<{currentSnapshotId:string;currentSnapshotRevision:number}>;
async function lockEdition(tx:Transaction,s:LockedScope,id:string):Promise<LockedEdition|null>{
  if(!isUuid(id))return null;
  const [r]=await tx.select().from(quizEditions).where(and(eq(quizEditions.tenantId,s.tenant.id),eq(quizEditions.id,id))).limit(1).for("share");
  if(!r)return null;
  const e={tenantId:r.tenantId,id:r.id,day:r.localDay,timezone:r.timezone,opensAt:r.opensAt,closesAt:r.closesAt,
    currentSnapshotId:r.currentSnapshotId,currentSnapshotRevision:r.currentSnapshotRevision};
  return isQuizEdition(e)&&isUuid(e.currentSnapshotId)&&isQuizVersion(e.currentSnapshotRevision)?e:null;
}
async function dbClock(tx:Transaction,timezone:string):Promise<{at:Date;day:string}>{
  // Use the actual DB clock after physical lock waits, not transaction now().
  const rows=await tx.execute(sql`select at,(at at time zone ${timezone})::date::text as day from (select clock_timestamp() at) q`);
  const row=rows.rows[0] as {at?:unknown;day?:unknown}|undefined;
  const at=row?.at instanceof Date?row.at:typeof row?.at==="string"?new Date(row.at):null,day=row?.day;
  if(!isQuizDate(at)||!isQuizDay(day)||quizLocalDay(at,timezone)!==day)abort();
  return {at,day};
}
type Confirmed = Readonly<{snapshot:QuizSnapshot; audience:"TENANT_WIDE_ELIGIBLE";verifiedAttributesReady:true;prerequisitesReady:true}>;
function facts(s:LockedScope,e:LockedEdition,at:Date,content:Confirmed|null):QuizParticipationFacts{
  return {scope:{tenantId:s.tenant.id,membershipId:s.membership.id,identitySubjectId:s.membership.identitySubjectId,editionId:e.id},
    tenant:s.tenant,module:s.module,membership:s.membership,edition:e,snapshot:content?.snapshot??null,
    resourceState:content?"ACTIVE":null,databaseTime:at,audience:content?.audience??null,
    verifiedAttributesReady:content?.verifiedAttributesReady??false,prerequisitesReady:content?.prerequisitesReady??false};
}

type Source=Pick<typeof quizAttempts.$inferSelect,"id"|"tenantId"|"membershipId"|"editionId"|"editionDay"|"currentGeneration">;
type Current=Pick<typeof quizAttemptGenerations.$inferSelect,"generation"|"attemptId"|"snapshotId"|"snapshotRevision"|"version"|"startedAt"|"state"|"completedVersion"|"acceptedAt"|"awardDay"|"correct"|"potentialXp"|"creditedXp">;
function currentSelection(){return {generation:quizAttemptGenerations.generation,attemptId:quizAttemptGenerations.attemptId,
  snapshotId:quizAttemptGenerations.snapshotId,snapshotRevision:quizAttemptGenerations.snapshotRevision,version:quizAttemptGenerations.version,
  startedAt:quizAttemptGenerations.startedAt,state:quizAttemptGenerations.state,completedVersion:quizAttemptGenerations.completedVersion,
  acceptedAt:quizAttemptGenerations.acceptedAt,awardDay:quizAttemptGenerations.awardDay,correct:quizAttemptGenerations.correct,
  potentialXp:quizAttemptGenerations.potentialXp,creditedXp:quizAttemptGenerations.creditedXp};}
function sourceWhere(s:LockedScope,e:LockedEdition){return and(eq(quizAttempts.tenantId,s.tenant.id),eq(quizAttempts.membershipId,s.membership.id),eq(quizAttempts.editionId,e.id));}
function generationWhere(source:Source,generation:number){return and(eq(quizAttemptGenerations.tenantId,source.tenantId),
  eq(quizAttemptGenerations.membershipId,source.membershipId),eq(quizAttemptGenerations.sourceId,source.id),eq(quizAttemptGenerations.editionId,source.editionId),
  eq(quizAttemptGenerations.generation,generation));}
async function peekOwnState(tx:Transaction,s:LockedScope,e:LockedEdition):Promise<string|null>{
  const [row]=await tx.select({state:quizAttemptGenerations.state}).from(quizAttempts).innerJoin(quizAttemptGenerations,and(
    eq(quizAttemptGenerations.tenantId,quizAttempts.tenantId),eq(quizAttemptGenerations.membershipId,quizAttempts.membershipId),
    eq(quizAttemptGenerations.sourceId,quizAttempts.id),eq(quizAttemptGenerations.editionId,quizAttempts.editionId),
    eq(quizAttemptGenerations.generation,quizAttempts.currentGeneration))).where(sourceWhere(s,e)).limit(1);
  return row?.state??null;
}
async function lockSource(tx:Transaction,s:LockedScope,e:LockedEdition,mode:"share"|"update"):Promise<Source|null>{
  const [source]=await tx.select().from(quizAttempts).where(sourceWhere(s,e)).limit(1).for(mode);
  if(!source)return null;
  if(source.tenantId!==s.tenant.id||source.membershipId!==s.membership.id||source.editionId!==e.id||source.editionDay!==e.day||
    !isUuid(source.id)||!isQuizVersion(source.currentGeneration))abort();
  return source;
}
async function lockGeneration(tx:Transaction,source:Source,generation:number,mode:"share"|"update"):Promise<Current>{
  const row=onlyRow(await tx.select(currentSelection()).from(quizAttemptGenerations).where(generationWhere(source,generation)).limit(1).for(mode));
  if(row.generation!==generation||!isUuid(row.attemptId)||!isUuid(row.snapshotId)||!isQuizVersion(row.snapshotRevision)||!isQuizVersion(row.version))abort();
  return row;
}
async function lockCurrentSnapshot(tx:Transaction,e:LockedEdition):Promise<boolean>{
  const [row]=await tx.select({id:quizSnapshots.id,revision:quizSnapshots.revision}).from(quizSnapshots)
    .where(and(eq(quizSnapshots.tenantId,e.tenantId),eq(quizSnapshots.editionId,e.id),eq(quizSnapshots.id,e.currentSnapshotId),
      eq(quizSnapshots.revision,e.currentSnapshotRevision))).limit(1).for("share");
  return !!row&&row.id===e.currentSnapshotId&&row.revision===e.currentSnapshotRevision;
}
function candidateOf(snapshot:QuizSnapshot):QuizSnapshotCandidate{
  return {tenantId:snapshot.tenantId,editionId:snapshot.editionId,editionDay:snapshot.editionDay,id:snapshot.id,revision:snapshot.revision,
    questions:snapshot.questions.map(q=>({tenantId:q.tenantId,sourceQuestionId:q.sourceQuestionId,sourceVersion:q.sourceVersion,id:q.id,
      text:q.text,options:q.options.map(o=>({id:o.id,text:o.text})),correctOptionId:q.correctOptionId}))};
}
async function confirmedSnapshot(tx:Transaction,e:LockedEdition,port:UnexposedQuizEvidencePort|null):Promise<Confirmed|null>{
  if(!port)return null;
  const rows=await tx.select().from(quizSnapshotItems).where(and(eq(quizSnapshotItems.tenantId,e.tenantId),
    eq(quizSnapshotItems.editionId,e.id),eq(quizSnapshotItems.snapshotId,e.currentSnapshotId))).orderBy(asc(quizSnapshotItems.slot)).limit(6);
  if(rows.length!==5||rows.some((row,index)=>row.slot!==index+1||row.tenantId!==e.tenantId||row.editionId!==e.id||row.snapshotId!==e.currentSnapshotId))return null;
  const candidate:QuizSnapshotCandidate={tenantId:e.tenantId,editionId:e.id,editionDay:e.day,id:e.currentSnapshotId,revision:e.currentSnapshotRevision,
    questions:rows.map(q=>({tenantId:q.tenantId,sourceQuestionId:q.sourceQuestionId,sourceVersion:q.sourceVersion,id:q.questionId,text:q.questionText,
      options:[{id:q.optionA,text:q.optionAText},{id:q.optionB,text:q.optionBText},{id:q.optionC,text:q.optionCText},
        ...(q.optionD&&q.optionDText?[{id:q.optionD,text:q.optionDText}]:[])],correctOptionId:q.correctOption}))};
  const exactCandidate=JSON.stringify(candidate);
  const proof=await port.confirmSnapshot(candidate);
  // Do not synthesize approved flags from raw snapshot rows. Require the
  // explicitly trusted adapter's exact server-private content AND policy proof.
  if(!rec(proof)||!isQuizSnapshotForEdition(proof.snapshot,e)||proof.audience!=="TENANT_WIDE_ELIGIBLE"||
    proof.verifiedAttributesReady!==true||proof.prerequisitesReady!==true)return null;
  // Rebuild a frozen exact copy, then bind it to the pre-call DB representation;
  // even accidental mutation of the candidate/evidence object cannot change it.
  const immutable=createQuizSnapshot(e,proof.snapshot.id,proof.snapshot.revision,proof.snapshot.questions,new Set<string>());
  if(!immutable||JSON.stringify(candidateOf(immutable))!==exactCandidate)return null;
  return {snapshot:immutable,audience:"TENANT_WIDE_ELIGIBLE",verifiedAttributesReady:true,prerequisitesReady:true};
}
function logicalSource(s:Source){return {tenantId:s.tenantId,membershipId:s.membershipId,quizDay:s.editionDay};}
type ClaimEvidence=Readonly<{generation:number;completedVersion:number;entryType:"award"|"capped_award";awardedBefore:number;amount:number;day:string;acceptedAt:Date}>;
async function readClaim(tx:Transaction,source:Source):Promise<ClaimEvidence|null>{
  const [typed]=await tx.select().from(quizCompletionSources).where(and(eq(quizCompletionSources.tenantId,source.tenantId),
    eq(quizCompletionSources.membershipId,source.membershipId),eq(quizCompletionSources.sourceId,source.id))).limit(1);
  if(!typed)return null;
  const claim=onlyRow(await tx.select().from(xpSourceClaims).where(and(eq(xpSourceClaims.tenantId,source.tenantId),
    eq(xpSourceClaims.membershipId,source.membershipId),eq(xpSourceClaims.id,typed.claimId))).limit(1));
  const ledger=onlyRow(await tx.select({id:xpLedgerEntries.id,tenantId:xpLedgerEntries.tenantId,membershipId:xpLedgerEntries.membershipId,
    entryType:xpLedgerEntries.entryType,amount:xpLedgerEntries.amount,ruleId:xpLedgerEntries.ruleId,ruleVersion:xpLedgerEntries.ruleVersion,
    sourceKind:xpLedgerEntries.sourceKind,sourceReferenceId:xpLedgerEntries.sourceReferenceId,sourceOccurrence:xpLedgerEntries.sourceOccurrence,
    sourceClaimId:xpLedgerEntries.sourceClaimId,tenantDay:xpLedgerEntries.tenantDay,occurredAt:xpLedgerEntries.occurredAt,
    digestAbsent:sql<boolean>`${xpLedgerEntries.requestIdempotencyKeyDigest} IS NULL`})
    .from(xpLedgerEntries).where(and(eq(xpLedgerEntries.tenantId,source.tenantId),eq(xpLedgerEntries.membershipId,source.membershipId),
      eq(xpLedgerEntries.id,typed.ledgerId))).limit(1));
  if(typed.tenantId!==source.tenantId||typed.membershipId!==source.membershipId||typed.sourceId!==source.id||
    typed.ruleId!==RULE||typed.ruleVersion!==RULE_VERSION||typed.sourceKind!==KIND||typed.sourceOccurrence!==OCCURRENCE||
    !isQuizVersion(typed.generation)||!isQuizVersion(typed.completedVersion)||!safeCount(typed.awardedBefore,XP_PILOT_DAILY_CAP)||
    (typed.entryType!=="award"&&typed.entryType!=="capped_award")||
    claim.tenantId!==source.tenantId||claim.membershipId!==source.membershipId||claim.id!==typed.claimId||
    claim.canonicalLedgerEntryId!==typed.ledgerId||claim.expectedEntryType!==typed.entryType||claim.ruleId!==RULE||
    claim.ruleVersion!==RULE_VERSION||claim.sourceKind!==KIND||claim.sourceOccurrence!==OCCURRENCE||claim.sourceReferenceId!==source.id||
    ledger.tenantId!==source.tenantId||ledger.membershipId!==source.membershipId||ledger.id!==typed.ledgerId||
    ledger.sourceClaimId!==typed.claimId||ledger.ruleId!==RULE||ledger.ruleVersion!==RULE_VERSION||ledger.sourceKind!==KIND||
    ledger.sourceOccurrence!==OCCURRENCE||ledger.sourceReferenceId!==source.id||ledger.entryType!==typed.entryType||
    ledger.digestAbsent!==true||!isQuizDay(ledger.tenantDay)||!isQuizDate(ledger.occurredAt)||!safeCount(ledger.amount,QUIZ_MAX_XP))abort();
  return {generation:typed.generation,completedVersion:typed.completedVersion,entryType:typed.entryType,
    awardedBefore:typed.awardedBefore,amount:ledger.amount,day:ledger.tenantDay,acceptedAt:ledger.occurredAt};
}
function assertClaimGeneration(claim:ClaimEvidence,g:Current){
  if(g.generation!==claim.generation||g.completedVersion!==claim.completedVersion||
    !safeCount(g.correct,QUIZ_QUESTION_COUNT)||!safeCount(g.potentialXp,QUIZ_MAX_XP)||g.potentialXp!==QUIZ_COMPLETION_XP+g.correct||
    !safeCount(g.creditedXp,QUIZ_MAX_XP)||claim.day!==g.awardDay||!sameDate(claim.acceptedAt,g.acceptedAt)||claim.amount!==g.creditedXp)abort();
  const fits=claim.awardedBefore+g.potentialXp<=XP_PILOT_DAILY_CAP;
  if(claim.entryType!==(fits?"award":"capped_award")||claim.amount!==(fits?g.potentialXp:0))abort();
}
async function completedAggregate(tx:Transaction,s:LockedScope,e:LockedEdition,source:Source,g:Current):Promise<QuizCompletedAggregate>{
  const completedVersion=g.completedVersion;
  if(g.state!=="completed"||g.generation!==source.currentGeneration||!isQuizVersion(completedVersion)||completedVersion!==g.version||!isQuizDate(g.acceptedAt)||
    !safeCount(g.correct,QUIZ_QUESTION_COUNT)||!safeCount(g.potentialXp,QUIZ_MAX_XP)||g.potentialXp!==QUIZ_COMPLETION_XP+g.correct||!safeCount(g.creditedXp,QUIZ_MAX_XP))abort();
  const claim=await readClaim(tx,source);if(!claim||claim.generation>g.generation)abort();
  const original=claim.generation===g.generation?g:await lockGeneration(tx,source,claim.generation,"share");
  assertClaimGeneration(claim,original);
  const prior=claim.generation!==g.generation;
  if(prior&&(original.state!=="voided"||g.creditedXp!==0))abort();
  const result:QuizOwnResult={correct:g.correct,questions:QUIZ_QUESTION_COUNT,potentialXp:g.potentialXp,
    creditedXp:g.creditedXp,previouslyCreditedXp:prior?claim.amount:0,xpDisposition:prior?"PREVIOUSLY_CONSUMED":claim.entryType==="award"?"AWARD":"CAPPED"};
  const aggregate={source:logicalSource(source),editionId:e.id,lineage:{attemptId:g.attemptId,generation:g.generation,
    snapshotId:g.snapshotId,snapshotRevision:g.snapshotRevision,version:g.version,completedVersion,startedAt:g.startedAt},
    acceptedAt:g.acceptedAt,result};
  // Validate the canonical aggregate before disclosure; no receipt, private
  // snapshot fingerprint, correct options or key port read is needed.
  if(!readOwnQuizAggregate(facts(s,e,g.acceptedAt,null),aggregate,true))abort();
  return aggregate;
}
type FullGeneration=typeof quizAttemptGenerations.$inferSelect;
function lineage(g:FullGeneration):QuizAttemptLineage{return {attemptId:g.attemptId,generation:g.generation,snapshotId:g.snapshotId,
  snapshotRevision:g.snapshotRevision,snapshotDigest:g.snapshotMac,fingerprintKeyId:g.snapshotKeyId,version:g.version,startedAt:g.startedAt,
  ...(g.completedVersion===null?{}:{completedVersion:g.completedVersion})};}
async function openAttempt(tx:Transaction,s:LockedScope,e:LockedEdition,source:Source,g:Current):Promise<{attempt:QuizAttempt;prior:QuizCompletionClaim|null}>{
  if(g.state!=="open"||g.generation!==source.currentGeneration)abort();
  // Source is already locked; immutable predecessor generations are server
  // lineage, not answer material. No actual replacement writer here.
  const rows=await tx.select().from(quizAttemptGenerations).where(and(eq(quizAttemptGenerations.tenantId,source.tenantId),
    eq(quizAttemptGenerations.membershipId,source.membershipId),eq(quizAttemptGenerations.sourceId,source.id),
    eq(quizAttemptGenerations.editionId,source.editionId))).orderBy(asc(quizAttemptGenerations.generation)).for("update");
  const current=rows.at(-1);
  if(!current||current.state!=="open"||current.generation!==g.generation||current.attemptId!==g.attemptId||current.version!==g.version||
    rows.length!==g.generation||rows.slice(0,-1).some((p,i)=>p.generation!==i+1||p.state!=="voided"))abort();
  const attempt:QuizAttempt={source:logicalSource(source),editionId:e.id,editionDigest:quizEditionIdentityDigest(e),
    lineage:lineage(current),predecessors:rows.slice(0,-1).map(lineage),state:"open"};
  const claim=await readClaim(tx,source);
  let prior:QuizCompletionClaim|null=null;
  if(claim){
    const previous=rows.find(r=>r.generation===claim.generation);
    if(!previous||previous.state!=="voided"||previous.generation>=g.generation)abort();
    assertClaimGeneration(claim,previous);
    if(!safeCount(previous.correct,QUIZ_QUESTION_COUNT)||!safeCount(previous.potentialXp,QUIZ_MAX_XP)||previous.potentialXp!==QUIZ_COMPLETION_XP+previous.correct||
      !safeCount(previous.creditedXp,QUIZ_MAX_XP)||previous.completedVersion===null)abort();
    prior={candidateKind:"quiz_completion",source:attempt.source,editionId:e.id,editionDigest:attempt.editionDigest,
      lineage:{...lineage(previous),version:previous.completedVersion,completedVersion:previous.completedVersion},
      acceptedAt:claim.acceptedAt,awardDay:claim.day,correct:previous.correct,potentialXp:previous.potentialXp,creditedXp:previous.creditedXp,
      awardedBefore:claim.awardedBefore,entryType:claim.entryType};
  }else if(rows.slice(0,-1).some(p=>p.completedVersion!==null))abort(); // never infer a new claim after unavailable/purged history
  if(source.tenantId!==s.tenant.id||source.membershipId!==s.membership.id)abort();
  return {attempt,prior};
}
function openDto(kind:"STARTED"|"RESUMED",f:QuizParticipationFacts,attempt:QuizAttempt,key:QuizFingerprintKey,e:LockedEdition):QuizRepositoryOutcome|null{
  const questions=projectOwnedOpenQuizQuestions(f,attempt,key);
  if(!questions)return null;
  const l=attempt.lineage;
  // Never return source identity, private fingerprint, receipt or correct key.
  return {kind,attempt:{attemptId:l.attemptId,generation:l.generation,snapshotId:l.snapshotId,snapshotRevision:l.snapshotRevision,expectedVersion:l.version},
    questions,submissionClosesAt:new Date(e.closesAt.getTime()+QUIZ_GRACE_MS).toISOString()};
}
async function resumeLocked(tx:Transaction,s:LockedScope,e:LockedEdition,source:Source,port:UnexposedQuizEvidencePort|null,snapshotLocked:boolean):Promise<QuizRepositoryOutcome>{
  const g=await lockGeneration(tx,source,source.currentGeneration,"update");
  if(g.state==="completed")return {kind:"ALREADY_COMPLETED",result:(await completedAggregate(tx,s,e,source,g)).result};
  if(g.state==="voided")return fail("REPLACEMENT_POLICY_REQUIRED");
  if(g.state!=="open"||!snapshotLocked||g.snapshotId!==e.currentSnapshotId||g.snapshotRevision!==e.currentSnapshotRevision)return fail("VERSION_CONFLICT");
  if(e.timezone!==s.tenant.timezone)return fail("DENIED");
  const old=await openAttempt(tx,s,e,source,g),content=await confirmedSnapshot(tx,e,port);
  if(!content||!port)return fail();
  const key=await port.snapshotKey(old.attempt.lineage.fingerprintKeyId);
  if(!isQuizFingerprintKey(key)||key.id!==old.attempt.lineage.fingerprintKeyId)return fail();
  const now=await dbClock(tx,e.timezone),f=facts(s,e,now.at,content);
  const plan=proposeQuizStart(f,old.attempt,false,randomUUID(),key,true);
  if(plan.kind!=="RESUME")return fail(plan.kind==="DENIED"?"DENIED":"UNAVAILABLE");
  return openDto("RESUMED",f,plan.attempt,key,e)??fail();
}

/** Actual unexposed start/resume source, one logical attempt per Membership/day. */
export async function startOrResumeOwnQuiz(database:Database,context:TrustedRequestContext,editionId:string,port:UnexposedQuizEvidencePort|null,guard?:OwnPlaySessionGuard):Promise<QuizRepositoryOutcome>{
  return transact(database,context,guard,async tx=>{
    const s=await lockScope(tx,context,guard);if(!s)return fail("DENIED");
    const e=await lockEdition(tx,s,editionId);if(!e)return fail("DENIED");
    // Read only current state first. Completed owner result never needs
    // snapshot content or keys; acquire snapshot metadata before source locks
    // for the open/new branch, and re-read exact source after waits.
    const state=await peekOwnState(tx,s,e);
    const snapshotLocked=state==="completed"?false:await lockCurrentSnapshot(tx,e);
    const existing=await lockSource(tx,s,e,"update");
    if(existing)return resumeLocked(tx,s,e,existing,port,snapshotLocked);
    if(!snapshotLocked||!port)return fail();
    if(e.timezone!==s.tenant.timezone)return fail("DENIED");
    const content=await confirmedSnapshot(tx,e,port);if(!content)return fail();
    const key=await port.snapshotKey(null);if(!isQuizFingerprintKey(key))return fail();
    const first=await dbClock(tx,e.timezone),attemptId=randomUUID();
    const plan=proposeQuizStart(facts(s,e,first.at,content),null,true,attemptId,key,true);
    if(plan.kind!=="CREATE_ONCE")return fail("DENIED");
    if(guard&&!await guard.recheck(tx,context))abort("DENIED");
    const sourceId=randomUUID();
    const inserted=await tx.insert(quizAttempts).values({tenantId:s.tenant.id,membershipId:s.membership.id,id:sourceId,editionId:e.id,
      editionDay:e.day,currentGeneration:1}).onConflictDoNothing({target:[quizAttempts.tenantId,quizAttempts.membershipId,quizAttempts.editionDay]}).returning();
    if(inserted.length===0){const winner=await lockSource(tx,s,e,"update");if(!winner)abort();return resumeLocked(tx,s,e,winner,port,true);}
    const row=onlyRow(inserted);
    if(row.id!==sourceId||row.tenantId!==s.tenant.id||row.membershipId!==s.membership.id||row.editionId!==e.id||row.editionDay!==e.day||row.currentGeneration!==1)abort();
    const fresh=await dbClock(tx,e.timezone),f=facts(s,e,fresh.at,content);
    const freshPlan=proposeQuizStart(f,null,true,attemptId,key,true);
    if(freshPlan.kind!=="CREATE_ONCE")abort("DENIED"); // source insert must roll back
    if(guard&&!await guard.recheck(tx,context))abort("DENIED");
    const l=freshPlan.attempt.lineage;
    const gen=onlyRow(await tx.insert(quizAttemptGenerations).values({tenantId:row.tenantId,membershipId:row.membershipId,sourceId:row.id,
      editionId:e.id,generation:l.generation,attemptId:l.attemptId,snapshotId:l.snapshotId,snapshotRevision:l.snapshotRevision,
      version:l.version,startedAt:l.startedAt,state:"open",snapshotKeyId:l.fingerprintKeyId,snapshotMac:l.snapshotDigest}).returning());
    if(gen.tenantId!==row.tenantId||gen.membershipId!==row.membershipId||gen.sourceId!==row.id||gen.editionId!==e.id||
      gen.generation!==1||gen.attemptId!==attemptId||gen.snapshotId!==l.snapshotId||gen.snapshotRevision!==l.snapshotRevision||
      gen.version!==1||gen.state!=="open"||gen.snapshotKeyId!==l.fingerprintKeyId||gen.snapshotMac!==l.snapshotDigest||!sameDate(gen.startedAt,l.startedAt))abort();
    return openDto("STARTED",f,freshPlan.attempt,key,e)??abort();
  });
}
/** Current own aggregate projection: no receipt/snapshot-answer or key provider query. */
export async function readOwnQuizResultProjection(database:Database,context:TrustedRequestContext,editionId:string,guard?:OwnPlaySessionGuard):Promise<QuizRepositoryOutcome>{
  return transact(database,context,guard,async tx=>{
    const s=await lockScope(tx,context,guard);if(!s)return fail("DENIED");
    const e=await lockEdition(tx,s,editionId);if(!e)return fail("DENIED");
    const source=await lockSource(tx,s,e,"share");if(!source)return fail("DENIED");
    const g=await lockGeneration(tx,source,source.currentGeneration,"share");if(g.state!=="completed")return fail("DENIED");
    return {kind:"OWN_RESULT",result:(await completedAggregate(tx,s,e,source,g)).result};
  });
}
async function retryCompleted(tx:Transaction,s:LockedScope,e:LockedEdition,source:Source,g:Current,command:unknown,port:UnexposedQuizEvidencePort|null):Promise<QuizRepositoryOutcome>{
  const aggregate=await completedAggregate(tx,s,e,source,g);
  const now=await dbClock(tx,e.timezone),f=facts(s,e,now.at,null);
  const parsed=parseQuizSubmitCommand(command);
  if(!parsed)return fail("INVALID_INPUT");
  if(parsed.attemptId!==g.attemptId||parsed.generation!==g.generation||parsed.snapshotId!==g.snapshotId||parsed.snapshotRevision!==g.snapshotRevision)return fail("VERSION_CONFLICT");
  let receipt:QuizRetryReceipt|null=null,key:unknown;
  // The approved window is UTC elapsed 48h. At/after expiry there is no
  // receipt query, key-provider resolution, snapshot content read or write.
  if(now.at>=aggregate.acceptedAt&&now.at.getTime()-aggregate.acceptedAt.getTime()<QUIZ_RECEIPT_WINDOW_MS){
    const [r]=await tx.select({key:quizRetryReceipts.receiptKey,keyId:quizRetryReceipts.receiptKeyId,intentDigest:quizRetryReceipts.intentMac})
      .from(quizRetryReceipts).where(and(eq(quizRetryReceipts.tenantId,source.tenantId),eq(quizRetryReceipts.membershipId,source.membershipId),
        eq(quizRetryReceipts.sourceId,source.id),eq(quizRetryReceipts.generation,g.generation),eq(quizRetryReceipts.completedVersion,g.version),
        eq(quizRetryReceipts.acceptedAt,aggregate.acceptedAt),sql`${quizRetryReceipts.expiresAt} > ${now.at}`)).limit(1);
    if(r){receipt=r;if(port)key=await port.receiptKey(r.keyId);}
  }
  return proposeOwnedCompletedQuizRetry({facts:f,aggregate,command:parsed,ownResultReadAllowed:true,receipt,receiptKey:key});
}
async function appendClaim(tx:Transaction,source:Source,claim:QuizCompletionClaim){
  if(claim.source.tenantId!==source.tenantId||claim.source.membershipId!==source.membershipId||
    claim.source.quizDay!==source.editionDay||claim.editionId!==source.editionId)abort();
  const claimId=randomUUID(),ledgerId=randomUUID();
  const c=onlyRow(await tx.insert(xpSourceClaims).values({id:claimId,tenantId:source.tenantId,membershipId:source.membershipId,
    ruleId:RULE,ruleVersion:RULE_VERSION,sourceKind:KIND,sourceReferenceId:source.id,sourceOccurrence:OCCURRENCE,
    expectedEntryType:claim.entryType,canonicalLedgerEntryId:ledgerId,createdAt:claim.acceptedAt}).returning());
  if(c.id!==claimId||c.tenantId!==source.tenantId||c.membershipId!==source.membershipId||c.ruleId!==RULE||c.ruleVersion!==RULE_VERSION||
    c.sourceKind!==KIND||c.sourceReferenceId!==source.id||c.sourceOccurrence!==OCCURRENCE||c.expectedEntryType!==claim.entryType||c.canonicalLedgerEntryId!==ledgerId)abort();
  const l=claim.lineage;if(l.completedVersion===undefined)abort();
  const typed=onlyRow(await tx.insert(quizCompletionSources).values({tenantId:source.tenantId,membershipId:source.membershipId,sourceId:source.id,
    generation:l.generation,completedVersion:l.completedVersion,claimId,ledgerId,entryType:claim.entryType,awardedBefore:claim.awardedBefore,
    ruleId:RULE,ruleVersion:RULE_VERSION,sourceKind:KIND,sourceOccurrence:OCCURRENCE}).returning());
  if(typed.tenantId!==source.tenantId||typed.membershipId!==source.membershipId||typed.sourceId!==source.id||typed.generation!==l.generation||
    typed.completedVersion!==l.completedVersion||typed.claimId!==claimId||typed.ledgerId!==ledgerId||typed.entryType!==claim.entryType||
    typed.awardedBefore!==claim.awardedBefore||typed.ruleId!==RULE||typed.ruleVersion!==RULE_VERSION||typed.sourceKind!==KIND||typed.sourceOccurrence!==OCCURRENCE)abort();
  const ledger=onlyRow(await tx.insert(xpLedgerEntries).values({id:ledgerId,tenantId:source.tenantId,membershipId:source.membershipId,entryType:claim.entryType,
    amount:claim.creditedXp,ruleId:RULE,ruleVersion:RULE_VERSION,sourceKind:KIND,sourceReferenceId:source.id,sourceOccurrence:OCCURRENCE,
    sourceClaimId:claimId,requestIdempotencyKeyDigest:null,tenantDay:claim.awardDay,occurredAt:claim.acceptedAt,createdAt:claim.acceptedAt}).returning());
  if(ledger.id!==ledgerId||ledger.tenantId!==source.tenantId||ledger.membershipId!==source.membershipId||ledger.entryType!==claim.entryType||
    ledger.amount!==claim.creditedXp||ledger.ruleId!==RULE||ledger.ruleVersion!==RULE_VERSION||ledger.sourceKind!==KIND||ledger.sourceReferenceId!==source.id||
    ledger.sourceOccurrence!==OCCURRENCE||ledger.sourceClaimId!==claimId||ledger.requestIdempotencyKeyDigest!==null||
    ledger.tenantDay!==claim.awardDay||!sameDate(ledger.occurredAt,claim.acceptedAt))abort();
}
/** Actual unexposed once-only finalize/retry source. The caller supplies
 * already server-owned selected context; no request-supplied authority/time,
 * score, cap total, prior claim, raw answer persistence or real key service. */
export async function finalizeOwnQuiz(database:Database,context:TrustedRequestContext,editionId:string,command:unknown,port:UnexposedQuizEvidencePort|null,guard?:OwnPlaySessionGuard):Promise<QuizRepositoryOutcome>{
  return transact(database,context,guard,async tx=>{
    const s=await lockScope(tx,context,guard);if(!s)return fail("DENIED");
    const e=await lockEdition(tx,s,editionId);if(!e)return fail("DENIED");
    const seen=await peekOwnState(tx,s,e);if(seen===null)return fail("DENIED");
    const snapshotLocked=seen==="completed"?false:await lockCurrentSnapshot(tx,e);
    const source=await lockSource(tx,s,e,"update");if(!source)return fail("DENIED");
    const g=await lockGeneration(tx,source,source.currentGeneration,"update");
    if(g.state==="completed")return retryCompleted(tx,s,e,source,g,command,port);
    if(g.state!=="open"||!snapshotLocked||g.snapshotId!==e.currentSnapshotId||g.snapshotRevision!==e.currentSnapshotRevision)return fail("VERSION_CONFLICT");
    if(e.timezone!==s.tenant.timezone)return fail("DENIED");
    const parsed=parseQuizSubmitCommand(command);if(!parsed)return fail("INVALID_INPUT");
    if(parsed.attemptId!==g.attemptId||parsed.generation!==g.generation||parsed.snapshotId!==g.snapshotId||parsed.snapshotRevision!==g.snapshotRevision||
      parsed.expectedVersion!==g.version)return fail("VERSION_CONFLICT");
    const old=await openAttempt(tx,s,e,source,g),content=await confirmedSnapshot(tx,e,port);
    if(!content||!port)return fail();
    const snapshotKey=await port.snapshotKey(old.attempt.lineage.fingerprintKeyId);
    const receiptKey=await port.receiptKey(null);
    if(!isQuizFingerprintKey(snapshotKey)||snapshotKey.id!==old.attempt.lineage.fingerprintKeyId||!isQuizFingerprintKey(receiptKey))return fail();
    const pre=await dbClock(tx,e.timezone);
    // Existing Event lock key, LAST after tenant/module/member/edition/snapshot/
    // logical source/generation. No cap action for a completed replay.
    await lockTenantMembershipXpDayInTransaction(tx,s.tenant.id,s.membership.id,pre.day);
    if(guard&&!await guard.recheck(tx,context))abort("DENIED");
    const fresh=await dbClock(tx,e.timezone);
    if(fresh.day!==pre.day)abort("RETRY_AWARD_DAY");
    const [total]=await tx.select({amount:sql<number>`coalesce(sum(${xpLedgerEntries.amount}),0)::integer`}).from(xpLedgerEntries)
      .where(and(eq(xpLedgerEntries.tenantId,s.tenant.id),eq(xpLedgerEntries.membershipId,s.membership.id),
        eq(xpLedgerEntries.tenantDay,fresh.day),eq(xpLedgerEntries.entryType,"award")));
    const plan=proposeQuizFinalization({facts:facts(s,e,fresh.at,content),attempt:old.attempt,command:parsed,ownResultReadAllowed:true,
      fingerprintKey:snapshotKey,receiptKey,lockedAwardDay:fresh.day,awardedBefore:total?.amount,priorClaim:old.prior});
    if(plan.kind!=="FINALIZE_ATOMIC_CANDIDATE"){
      if(plan.kind==="REPLAY"||plan.kind==="ALREADY_COMPLETED")return fail(); // open source cannot return completed replay
      if(plan.kind==="RETRY_AWARD_DAY")abort("RETRY_AWARD_DAY");
      return fail(plan.kind);
    }
    const next=plan.next,l=next.lineage,result=next.result,receipt=next.receipt,completedVersion=l.completedVersion;
    if(!isQuizVersion(completedVersion)||completedVersion!==l.version||l.generation!==g.generation||l.attemptId!==g.attemptId||!receipt||!sameDate(next.acceptedAt,fresh.at)||
      next.source.tenantId!==source.tenantId||next.source.membershipId!==source.membershipId||next.source.quizDay!==source.editionDay||next.editionId!==e.id)abort();
    const changed=onlyRow(await tx.update(quizAttemptGenerations).set({state:"completed",version:l.version,completedVersion,
      acceptedAt:next.acceptedAt,awardDay:fresh.day,correct:result.correct,potentialXp:result.potentialXp,creditedXp:result.creditedXp})
      .where(and(generationWhere(source,g.generation),eq(quizAttemptGenerations.attemptId,g.attemptId),eq(quizAttemptGenerations.snapshotId,g.snapshotId),
        eq(quizAttemptGenerations.snapshotRevision,g.snapshotRevision),eq(quizAttemptGenerations.state,"open"),eq(quizAttemptGenerations.version,g.version))).returning());
    if(changed.tenantId!==source.tenantId||changed.membershipId!==source.membershipId||changed.sourceId!==source.id||changed.editionId!==e.id||
      changed.generation!==g.generation||changed.attemptId!==g.attemptId||changed.snapshotId!==g.snapshotId||changed.snapshotRevision!==g.snapshotRevision||
      changed.state!=="completed"||changed.version!==l.version||changed.completedVersion!==l.completedVersion||!sameDate(changed.acceptedAt,next.acceptedAt)||
      changed.awardDay!==fresh.day||changed.correct!==result.correct||changed.potentialXp!==result.potentialXp||changed.creditedXp!==result.creditedXp)abort();
    const expiresAt=new Date(next.acceptedAt.getTime()+QUIZ_RECEIPT_WINDOW_MS);
    const saved=onlyRow(await tx.insert(quizRetryReceipts).values({tenantId:source.tenantId,membershipId:source.membershipId,sourceId:source.id,
      generation:l.generation,completedVersion,acceptedAt:next.acceptedAt,expiresAt,receiptKey:receipt.key,
      receiptKeyId:receipt.keyId,intentMac:receipt.intentDigest}).returning());
    if(saved.tenantId!==source.tenantId||saved.membershipId!==source.membershipId||saved.sourceId!==source.id||saved.generation!==l.generation||
      saved.completedVersion!==l.completedVersion||!sameDate(saved.acceptedAt,next.acceptedAt)||!sameDate(saved.expiresAt,expiresAt)||
      saved.receiptKey!==receipt.key||saved.receiptKeyId!==receipt.keyId||saved.intentMac!==receipt.intentDigest)abort();
    if(plan.claim){
      if(plan.claim.lineage.generation!==l.generation||plan.claim.lineage.completedVersion!==completedVersion||
        !sameDate(plan.claim.acceptedAt,next.acceptedAt)||plan.claim.awardDay!==fresh.day||plan.claim.correct!==result.correct||
        plan.claim.potentialXp!==result.potentialXp||plan.claim.creditedXp!==result.creditedXp)abort();
      await appendClaim(tx,source,plan.claim);
    }
    else if(!old.prior||result.creditedXp!==0)abort();
    return {kind:"COMPLETED",result:plan.result}; // transaction wrapper returns only after actual commit
  });
}
