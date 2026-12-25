import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import {
  canStartQuiz, createQuizSnapshot, isQuizDay, isQuizEdition, projectQuizQuestions, quizLocalDay,
  quizSubmissionWindow, scoreQuizSnapshot, quizSnapshotDigest, type QuizEdition, type QuizQuestionSnapshot,
} from "./daily-quiz-catalog";
import { evaluateQuizParticipation, type QuizParticipationFacts } from "./daily-quiz-policy";
import {
  projectOwnedOpenQuizQuestions, proposeQuizFinalization, proposeQuizReplacement, proposeQuizStart,
  readOwnQuizResult, readOwnQuizAggregate, proposeOwnedCompletedQuizRetry, type QuizAttempt,
} from "./daily-quiz-attempt";

const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const fingerprintKey={id:id(90),material:randomBytes(32)};
const otherKey={id:id(91),material:randomBytes(32)};
const wrongSameId={id:fingerprintKey.id,material:randomBytes(32)};
const receiptKey={id:id(93),material:randomBytes(32)};
const otherReceiptKey={id:id(94),material:randomBytes(32)};
const wrongReceiptSameId={id:receiptKey.id,material:randomBytes(32)};
const tenantId=id(1),membershipId=id(2),editionId=id(3),subject="signed-synthetic-account";
const edition:QuizEdition={tenantId,id:editionId,day:"2026-12-25",timezone:"Africa/Kampala",
  opensAt:new Date("2026-12-24T21:00:00Z"),closesAt:new Date("2026-12-25T21:00:00Z")};
const startTime=new Date(edition.closesAt.getTime()-60_000);
const afterMidnight=new Date(edition.closesAt.getTime()+60_000);
function question(i:number,overrides:Partial<QuizQuestionSnapshot>={}):QuizQuestionSnapshot{
  return {tenantId,sourceQuestionId:id(100+i),sourceVersion:1,id:id(200+i),text:"Synthetic question "+i,
    options:[{id:id(1000+i*10),text:"One"},{id:id(1001+i*10),text:"Two"},{id:id(1002+i*10),text:"Three"}],
    correctOptionId:id(1001+i*10),active:true,tenantApproved:true,eligible:true,...overrides};
}
const candidates=Array.from({length:7},(_,i)=>question(i));
const snapshot=createQuizSnapshot(edition,id(4),1,candidates,new Set<string>())!;
const replacement=createQuizSnapshot(edition,id(5),2,Array.from({length:7},(_,i)=>question(i+10)),new Set<string>())!;
function facts(overrides:Partial<QuizParticipationFacts>={}):QuizParticipationFacts{
  return {scope:{tenantId,membershipId,identitySubjectId:subject,editionId},tenant:{id:tenantId,status:"active",timezone:edition.timezone},
    module:{tenantId,module:"quiz",enabled:true,version:1},
    membership:{tenantId,id:membershipId,identitySubjectId:subject,lifecycle:"verified",assuranceLevel:"L1"},
    edition,snapshot,resourceState:"ACTIVE",databaseTime:startTime,audience:"TENANT_WIDE_ELIGIBLE",
    verifiedAttributesReady:true,prerequisitesReady:true,...overrides};
}
function start():QuizAttempt{
  const result=proposeQuizStart(facts(),null,true,id(6),fingerprintKey,true);
  if(result.kind!=="CREATE_ONCE")throw Error("start rejected");
  return result.attempt;
}
function answers(n:number,source=snapshot){
  return source.questions.map((q,i)=>({questionId:q.id,optionId:i<n?q.correctOptionId:q.options[0].id}));
}
function command(attempt:QuizAttempt,n=4,key=id(7),source=snapshot){
  return {attemptId:attempt.lineage.attemptId,generation:attempt.lineage.generation,
    snapshotId:attempt.lineage.snapshotId,snapshotRevision:attempt.lineage.snapshotRevision,
    expectedVersion:attempt.lineage.version,key,answers:answers(n,source)};
}
function finish(attempt=start(), overrides:Partial<Parameters<typeof proposeQuizFinalization>[0]>={}){
  return proposeQuizFinalization({facts:facts({databaseTime:afterMidnight}),attempt,command:command(attempt),
    ownResultReadAllowed:true,fingerprintKey,receiptKey,lockedAwardDay:"2026-12-26",awardedBefore:0,priorClaim:null,...overrides});
}
function finalized(result:ReturnType<typeof proposeQuizFinalization>){
  if(result.kind!=="FINALIZE_ATOMIC_CANDIDATE")throw Error("unexpected "+result.kind);
  return result;
}

describe("approved Quiz catalogue and immutable day/snapshot",()=>{
  it("checks tenant local day, exactly 23/25h DST day, midnight and grace ±1ms",()=>{
    expect(isQuizEdition(edition)).toBe(true);
    expect(isQuizDay("2026-02-31")).toBe(false);
    expect(isQuizEdition({...edition,day:"2026-12-24"})).toBe(false);
    expect(isQuizEdition({...edition,timezone:"UTC"})).toBe(false);
    expect(canStartQuiz(edition,edition.opensAt)).toBe(true);
    expect(canStartQuiz(edition,edition.closesAt)).toBe(false);
    expect(quizSubmissionWindow(edition,startTime,new Date(edition.closesAt.getTime()+900_000))).toBe("OPEN");
    expect(quizSubmissionWindow(edition,startTime,new Date(edition.closesAt.getTime()+900_001))).toBe("ABANDONED");
    expect(quizSubmissionWindow(edition,edition.closesAt,afterMidnight)).toBe("INVALID");
    for(const [day,opens,closes] of [["2026-03-08","2026-03-08T05:00Z","2026-03-09T04:00Z"],["2026-11-01","2026-11-01T04:00Z","2026-11-02T05:00Z"]]){
      const dst={...edition,day,timezone:"America/New_York",opensAt:new Date(opens),closesAt:new Date(closes)};
      expect(isQuizEdition(dst)).toBe(true);
      expect(quizLocalDay(dst.closesAt,dst.timezone)).not.toBe(day);
      expect(quizSubmissionWindow(dst,new Date(dst.closesAt.getTime()-1),new Date(dst.closesAt.getTime()+900_000))).toBe("OPEN");
    }
  });
  it("uses only five distinct approved active eligible own sources, no forced repeat or partial game",()=>{
    const foreign=question(20,{tenantId:id(99)});
    const bad={...question(21),tenantApproved:false};
    const off={...question(22),active:false};
    const selected=createQuizSnapshot(edition,id(9),1,[foreign,bad,off,...candidates,candidates[0]],new Set([candidates[0].sourceQuestionId]));
    expect(selected?.questions.map(q=>q.sourceQuestionId)).toEqual(candidates.slice(1,6).map(q=>q.sourceQuestionId));
    expect(createQuizSnapshot(edition,id(9),1,candidates.slice(0,4),new Set())).toBeNull();
    expect(createQuizSnapshot(edition,id(9),1,[...candidates.slice(0,4),candidates[0]],new Set())).toBeNull();
    expect(createQuizSnapshot(edition,id(9),1,candidates,new Set(candidates.slice(0,3).map(q=>q.sourceQuestionId)))).toBeNull();
    expect(createQuizSnapshot(edition,id(9),1,candidates,new Set(["bad"]))).toBeNull();
    expect(Object.isFrozen(snapshot.questions[0]?.options)).toBe(true);
  });
  it("question DTO has only opaque question IDs/text/options, no keys/source IDs or approval metadata",()=>{
    const dto=projectQuizQuestions(edition,snapshot)!;
    expect(dto).toHaveLength(5);
    expect(Object.keys(dto[0]!).sort()).toEqual(["id","options","text"]);
    expect(Object.keys(dto[0]!.options[0]!).sort()).toEqual(["id","text"]);
    expect(JSON.stringify(dto)).not.toMatch(/correctOptionId|sourceQuestionId|tenantApproved|sourceVersion/);
    expect(projectQuizQuestions({...edition,id:id(88)},snapshot)).toBeNull();
  });
  it("scores fixed five choices only; validates malformed snapshot/options/answer shapes",()=>{
    for(let n=0;n<=5;n++)expect(scoreQuizSnapshot(edition,snapshot,answers(n))).toEqual({correct:n,questions:5,potentialXp:5+n});
    expect(scoreQuizSnapshot(edition,snapshot,answers(3).slice(0,4))).toBeNull();
    expect(scoreQuizSnapshot(edition,snapshot,[...answers(3).slice(0,4),answers(3)[0]])).toBeNull();
    expect(scoreQuizSnapshot(edition,snapshot,[...answers(3).slice(0,4),{questionId:id(99),optionId:id(98)}])).toBeNull();
    expect(scoreQuizSnapshot(edition,snapshot,[...answers(3).slice(0,4),{...answers(3)[4],optionId:id(98)}])).toBeNull();
    expect(scoreQuizSnapshot(edition,snapshot,[...answers(3).slice(0,4),{...answers(3)[4],score:5}])).toBeNull();
    const invalid={...snapshot,questions:[...snapshot.questions.slice(0,4),{...snapshot.questions[4],correctOptionId:id(99)}]};
    expect(scoreQuizSnapshot(edition,invalid,answers(3))).toBeNull();
  });
});

describe("synthetic exact GSC-14 and once-only attempt lineage",()=>{
  it("uses the shared ordered gate, binds subject/Tenant/resource before foreign details",()=>{
    expect(evaluateQuizParticipation(facts(),"start")).toEqual({allowed:true});
    const stale={...facts().membership!,lifecycle:"stale",assuranceLevel:"L0"};
    expect(evaluateQuizParticipation(facts({membership:stale}),"start")).toMatchObject({allowed:false,denial:{code:"MEMBERSHIP_STATE_INELIGIBLE"}});
    expect(evaluateQuizParticipation(facts({membership:stale,module:{...facts().module!,enabled:false}}),"start")).toMatchObject({denial:{code:"MODULE_DISABLED"}});
    expect(evaluateQuizParticipation(facts({membership:{...facts().membership!,identitySubjectId:"foreign"}}),"start")).toMatchObject({denial:{code:"TENANT_SCOPE_NOT_FOUND"}});
    expect(evaluateQuizParticipation(facts({membership:{...facts().membership!,assuranceLevel:"L0"}}),"start")).toMatchObject({denial:{code:"ASSURANCE_REQUIRED"}});
    expect(evaluateQuizParticipation(facts({audience:"MISMATCH",verifiedAttributesReady:false}),"start")).toMatchObject({denial:{code:"AUDIENCE_INELIGIBLE"}});
    expect(evaluateQuizParticipation(facts({audience:"UNKNOWN"}),"start")).toMatchObject({denial:{code:"PREREQUISITE_MISSING"}});
    expect(evaluateQuizParticipation(facts({verifiedAttributesReady:null}),"start")).toMatchObject({denial:{code:"PREREQUISITE_MISSING"}});
    expect(evaluateQuizParticipation(facts({tenant:{...facts().tenant!,timezone:"UTC"}}),"start")).toMatchObject({denial:{code:"RESOURCE_NOT_ACTIVE"}});
  });
  it("verified initial absence only; duplicate start resumes same generation, never new ordinary start after midnight",()=>{
    const open=start();
    expect(proposeQuizStart(facts(),null,false,id(8),fingerprintKey,true).kind).toBe("DENIED");
    expect(proposeQuizStart(facts(),open,true,id(8),fingerprintKey,true)).toEqual({kind:"RESUME",attempt:open});
    expect(proposeQuizStart(facts({databaseTime:afterMidnight}),null,true,id(8),fingerprintKey,true).kind).toBe("DENIED");
    expect(proposeQuizStart(facts({databaseTime:afterMidnight}),open,true,id(8),fingerprintKey,true).kind).toBe("RESUME");
    expect(projectOwnedOpenQuizQuestions(facts(),open,fingerprintKey)).toHaveLength(5);
    expect(projectOwnedOpenQuizQuestions(facts({snapshot:replacement}),open,fingerprintKey)).toBeNull();
    expect(projectOwnedOpenQuizQuestions(facts({membership:{...facts().membership!,id:id(99)}}),open,fingerprintKey)).toBeNull();
  });
  it("accepts only bound immutable edition/snapshot/version and verified award day; late after grace proposes abandonment, not award",()=>{
    const open=start();
    expect(finish(open,{facts:facts({databaseTime:new Date(edition.closesAt.getTime()+900_000)})}).kind).toBe("FINALIZE_ATOMIC_CANDIDATE");
    expect(finish(open,{facts:facts({databaseTime:new Date(edition.closesAt.getTime()+900_001)})}).kind).toBe("ABANDONED_CANDIDATE");
    expect(finish(open,{lockedAwardDay:"2026-12-25"}).kind).toBe("RETRY_AWARD_DAY");
    expect(finish(open,{lockedAwardDay:"2026-02-31"}).kind).toBe("RETRY_AWARD_DAY");
    expect(finish(open,{command:{...command(open),expectedVersion:2}}).kind).toBe("VERSION_CONFLICT");
    expect(finish(open,{command:{...command(open),generation:2}}).kind).toBe("VERSION_CONFLICT");
    expect(finish(open,{facts:facts({databaseTime:afterMidnight,snapshot:replacement})}).kind).toBe("VERSION_CONFLICT");
    const altered={...snapshot,questions:[{...snapshot.questions[0]!,correctOptionId:snapshot.questions[0]!.options[0]!.id},...snapshot.questions.slice(1)]};
    expect(finish(open,{facts:facts({databaseTime:afterMidnight,snapshot:altered})}).kind).toBe("VERSION_CONFLICT");
    const timeChanged={...edition,timezone:"UTC",opensAt:new Date("2026-12-25T00:00Z"),closesAt:new Date("2026-12-26T00:00Z")};
    expect(isQuizEdition(timeChanged)).toBe(true);
    expect(finish(open,{facts:facts({edition:timeChanged,tenant:{...facts().tenant!,timezone:"UTC"},databaseTime:afterMidnight}),lockedAwardDay:"2026-12-25"}).kind).toBe("DENIED");
  });
  it("separates score and actual credited/capped XP, actual accepted day with original edition source",()=>{
    const open=start(),ok=finalized(finish(open,{awardedBefore:41}));
    expect(ok.result).toEqual({correct:4,questions:5,potentialXp:9,creditedXp:9,previouslyCreditedXp:0,xpDisposition:"AWARD"});
    expect(ok.claim).toMatchObject({candidateKind:"quiz_completion",source:{tenantId,membershipId,quizDay:edition.day},awardDay:"2026-12-26",creditedXp:9});
    expect(ok.claim?.lineage.completedVersion).toBe(ok.next.lineage.version);
    const capped=finalized(finish(open,{awardedBefore:42}));
    expect(capped.result).toMatchObject({correct:4,potentialXp:9,creditedXp:0,xpDisposition:"CAPPED"});
    expect(capped.claim).toMatchObject({entryType:"capped_award",creditedXp:0});
    const quick=finalized(finish(open,{facts:facts({databaseTime:new Date(startTime.getTime()+100)}),lockedAwardDay:"2026-12-25",command:command(open,5)}));
    expect(quick.result.creditedXp).toBe(10); // no speed bonus or automatic punishment
  });
  it("private result replay independent of new participation eligibility; exact key/material vs duplicate/conflict",()=>{
    const open=start(),completed=finalized(finish(open));
    const laterFacts=facts({databaseTime:new Date("2026-12-27T00:00Z"),module:{...facts().module!,enabled:false},resourceState:"VOIDED"});
    const replayCommand={...command(open),answers:[...command(open).answers].reverse()};
    expect(finish(completed.next,{facts:laterFacts,command:replayCommand})).toEqual({kind:"REPLAY",result:completed.result});
    expect(finish(completed.next,{facts:laterFacts,command:command(open,3)}).kind).toBe("IDEMPOTENCY_CONFLICT");
    expect(finish(completed.next,{facts:laterFacts,command:command(open,3,id(8))})).toEqual({kind:"ALREADY_COMPLETED",result:completed.result});
    expect(finish(completed.next,{facts:laterFacts,command:command(open),ownResultReadAllowed:false}).kind).toBe("DENIED");
    expect(readOwnQuizResult(laterFacts,completed.next,true)).toEqual(completed.result);
    expect(readOwnQuizResult(facts({membership:{...facts().membership!,identitySubjectId:"foreign"}}),completed.next,true)).toBeNull();
    expect(readOwnQuizResult(facts({tenant:{...facts().tenant!,id:id(99)}}),completed.next,true)).toBeNull();
    expect(JSON.stringify(readOwnQuizResult(laterFacts,completed.next,true))).not.toMatch(/answer|receipt|sourceQuestionId|digest/);
  });
  it("owner-approved 48h receipt: exact replay/conflict until boundary, then only own canonical already-completed without key or new award",()=>{
    const open=start(),done=finalized(finish(open)),original=command(open);
    const expiry=new Date(done.next.acceptedAt.getTime()+48*60*60_000);
    const justBefore=facts({databaseTime:new Date(expiry.getTime()-1)});
    const atExpiry=facts({databaseTime:expiry});
    const later=facts({databaseTime:new Date(expiry.getTime()+1)});
    expect(finish(done.next,{facts:justBefore,command:original})).toEqual({kind:"REPLAY",result:done.result});
    expect(finish(done.next,{facts:justBefore,command:command(open,3)}).kind).toBe("IDEMPOTENCY_CONFLICT");
    expect(finish(done.next,{facts:atExpiry,command:original,fingerprintKey:undefined,receiptKey:undefined})).toEqual({kind:"ALREADY_COMPLETED",receiptExpired:true,result:done.result});
    expect(finish(done.next,{facts:later,command:command(open,3),fingerprintKey:otherKey})).toEqual({kind:"ALREADY_COMPLETED",receiptExpired:true,result:done.result});
    expect(finish(done.next,{facts:later,command:command(open,3,id(89))})).toEqual({kind:"ALREADY_COMPLETED",receiptExpired:true,result:done.result});
    const purged:QuizAttempt={...done.next,receipt:null};
    expect(readOwnQuizResult(atExpiry,purged,true)).toEqual(done.result);
    expect(finish(purged,{facts:justBefore,command:original}).kind).toBe("UNAVAILABLE");
    expect(finish(purged,{facts:atExpiry,command:original,fingerprintKey:undefined,receiptKey:undefined})).toEqual({kind:"ALREADY_COMPLETED",receiptExpired:true,result:done.result});
    expect(proposeQuizStart(atExpiry,purged,true,id(8),undefined,true).kind).toBe("ALREADY_COMPLETED");
    expect(finish(done.next,{facts:later,command:original,ownResultReadAllowed:false}).kind).toBe("DENIED");
    expect(finish(done.next,{facts:facts({databaseTime:expiry,membership:{...facts().membership!,identitySubjectId:"foreign"}}),command:original}).kind).toBe("DENIED");
    expect(finish(done.next,{facts:later,command:{...original,generation:2}}).kind).toBe("VERSION_CONFLICT");
    expect(finish(done.next,{facts:facts({databaseTime:new Date(done.next.acceptedAt.getTime()-1)}),command:original}).kind).toBe("UNAVAILABLE");
  });
  it("projects and retries an authorized completed aggregate with no snapshot MAC/key or receipt lookup after expiry",()=>{
    const open=start(),done=finalized(finish(open));
    const {attemptId,generation,snapshotId,snapshotRevision,version,completedVersion,startedAt}=done.next.lineage;
    const aggregate={source:done.next.source,editionId:done.next.editionId,
      lineage:{attemptId,generation,snapshotId,snapshotRevision,version,completedVersion,startedAt},
      acceptedAt:done.next.acceptedAt,result:done.result};
    expect(readOwnQuizAggregate(facts(),aggregate,true)).toEqual(done.result);
    const prior=facts({databaseTime:new Date(done.next.acceptedAt.getTime()+48*60*60_000-1)});
    expect(proposeOwnedCompletedQuizRetry({facts:prior,aggregate,command:command(open),ownResultReadAllowed:true,receipt:done.next.receipt,receiptKey})).toEqual({kind:"REPLAY",result:done.result});
    const expired=facts({databaseTime:new Date(done.next.acceptedAt.getTime()+48*60*60_000)});
    const mustNotReadReceipt={get key(){throw Error("expired receipt was examined")}};
    const expiredInput={facts:expired,aggregate,command:command(open),ownResultReadAllowed:true,
      get receipt(){throw Error("expired receipt reference was accessed")},
      get receiptKey(){throw Error("expired receipt key reference was accessed")}};
    expect(proposeOwnedCompletedQuizRetry(expiredInput)).toEqual({kind:"ALREADY_COMPLETED",receiptExpired:true,result:done.result});
    expect(proposeOwnedCompletedQuizRetry({facts:prior,aggregate,command:command(open),ownResultReadAllowed:true,receipt:null,receiptKey:undefined}).kind).toBe("UNAVAILABLE");
    const foreign=facts({membership:{...facts().membership!,identitySubjectId:"foreign"}});
    expect(readOwnQuizAggregate(foreign,aggregate,true)).toBeNull();
    expect(proposeOwnedCompletedQuizRetry({facts:foreign,aggregate,command:command(open),ownResultReadAllowed:true,receipt:mustNotReadReceipt,receiptKey:undefined}).kind).toBe("DENIED");
    expect(readOwnQuizAggregate(facts(),{...aggregate,lineage:{...aggregate.lineage,completedVersion:99}},true)).toBeNull();
    expect(JSON.stringify(readOwnQuizAggregate(facts(),aggregate,true))).not.toMatch(/receipt|fingerprint|digest|answer|source/);
  });
  it("verified void replacement keeps source and exact predecessor; prior consumed award must match completed lineage/type/day/amount",()=>{
    const open=start(),complete=finalized(finish(open,{facts:facts({databaseTime:new Date(startTime.getTime()+1000)}),lockedAwardDay:"2026-12-25"}));
    const previous:QuizAttempt={source:complete.next.source,editionId:complete.next.editionId,editionDigest:complete.next.editionDigest,state:"voided",predecessors:complete.next.predecessors,
      lineage:{...complete.next.lineage,version:complete.next.lineage.version+1}};
    const auth={fullyVerified:true,reason:"invalid_question",attemptId:previous.lineage.attemptId,generation:previous.lineage.generation,version:previous.lineage.version};
    const replacementFacts=facts({snapshot:replacement,databaseTime:new Date(startTime.getTime()+2000)});
    expect(proposeQuizStart(replacementFacts,previous,true,id(8),fingerprintKey,true).kind).toBe("REPLACEMENT_POLICY_REQUIRED");
    expect(proposeQuizReplacement(replacementFacts,previous,id(8),{...auth,fullyVerified:false},fingerprintKey).kind).toBe("DENIED");
    expect(proposeQuizReplacement(facts({snapshot:replacement,databaseTime:afterMidnight}),previous,id(8),auth,fingerprintKey).kind).toBe("REPLACEMENT_POLICY_REQUIRED");
    const next=proposeQuizReplacement(replacementFacts,previous,id(8),auth,otherKey);
    if(next.kind!=="REPLACE_VERIFIED_VOID")throw Error("replacement denied");
    expect(next.attempt.source).toEqual(open.source);
    expect(next.attempt.lineage).toMatchObject({generation:2,attemptId:id(8),snapshotId:replacement.id,snapshotRevision:2});
    const nextCommand=command(next.attempt,5,id(9),replacement);
    const nextFacts=facts({snapshot:replacement,databaseTime:afterMidnight});
    const replay=finalized(finish(next.attempt,{facts:nextFacts,command:nextCommand,priorClaim:complete.claim,fingerprintKey:otherKey}));
    expect(replay.claim).toBeNull();
    expect(replay.result).toMatchObject({correct:5,potentialXp:10,creditedXp:0,previouslyCreditedXp:9,xpDisposition:"PREVIOUSLY_CONSUMED"});
    for(const claim of [
      {...complete.claim!,awardDay:"2026-12-24"},
      {...complete.claim!,editionDigest:"f".repeat(64)},
      {...complete.claim!,creditedXp:1},
      {...complete.claim!,source:{...complete.claim!.source,membershipId:id(99)}},
      {...complete.claim!,lineage:{...complete.claim!.lineage,snapshotDigest:"f".repeat(64)}},
      {...complete.claim!,lineage:{...complete.claim!.lineage,version:99,completedVersion:99}},
    ])expect(finish(next.attempt,{facts:nextFacts,command:nextCommand,priorClaim:claim,fingerprintKey:otherKey}).kind).toBe("UNAVAILABLE");
    expect(finish(next.attempt,{facts:nextFacts,command:command(open),priorClaim:complete.claim,fingerprintKey:otherKey}).kind).toBe("VERSION_CONFLICT");
  });
  it("fingerprints answer material with an explicit private key and separate purpose, never a public low-entropy hash",()=>{
    const open=start(),done=finalized(finish(open));
    expect(quizSnapshotDigest(edition,snapshot,fingerprintKey)).not.toEqual(quizSnapshotDigest(edition,snapshot,otherKey));
    expect(quizSnapshotDigest(edition,snapshot,undefined)).toBeNull();
    expect(quizSnapshotDigest(edition,snapshot,{id:id(92),material:new Uint8Array(32)})).toBeNull();
    expect(quizSnapshotDigest(edition,snapshot,{id:id(92),material:randomBytes(16)})).toBeNull();
    expect(open.lineage.fingerprintKeyId).toBe(fingerprintKey.id);
    const other=proposeQuizStart(facts(),null,true,id(6),otherKey,true);
    if(other.kind!=="CREATE_ONCE")throw Error("second synthetic start rejected");
    expect(finalized(finish(other.attempt,{fingerprintKey:otherKey,receiptKey:otherReceiptKey})).next.receipt.intentDigest).not.toEqual(done.next.receipt.intentDigest);
    expect(done.next.receipt.intentDigest).not.toBe(open.lineage.snapshotDigest);
    expect(JSON.stringify(done.next)).not.toContain(JSON.stringify(command(open).answers));
    expect(JSON.stringify(readOwnQuizResult(facts(),done.next,true))).not.toMatch(/fingerprint|digest|receipt|answer/);
    expect(proposeQuizStart(facts(),null,true,id(6),undefined,true).kind).toBe("DENIED");
    expect(projectOwnedOpenQuizQuestions(facts(),open,wrongSameId)).toBeNull();
    expect(finish(open,{fingerprintKey:otherKey}).kind).toBe("DENIED");
    expect(finish(open,{fingerprintKey:wrongSameId}).kind).toBe("VERSION_CONFLICT");
    expect(finish(done.next,{command:command(open),fingerprintKey:undefined}).kind).toBe("REPLAY");
    expect(finish(done.next,{command:command(open),receiptKey:otherReceiptKey}).kind).toBe("DENIED");
    expect(finish(done.next,{command:command(open),receiptKey:wrongReceiptSameId}).kind).toBe("IDEMPOTENCY_CONFLICT");
    expect(done.next.receipt.keyId).toBe(receiptKey.id);
    expect(finish(open,{receiptKey:fingerprintKey}).kind).toBe("DENIED");
    expect(finish(open,{receiptKey:{id:receiptKey.id,material:fingerprintKey.material}}).kind).toBe("DENIED");
    expect(finish(open,{receiptKey:undefined}).kind).toBe("DENIED");
    // Receipt key retirement doesn't invalidate the live question snapshot.
    expect(projectOwnedOpenQuizQuestions(facts(),open,fingerprintKey)).toHaveLength(5);
  });
  it("requires the trusted own-read outcome before even current-state or version conflicts",()=>{
    const open=start(),done=finalized(finish(open));
    expect(proposeQuizStart(facts(),open,true,id(8),fingerprintKey,false).kind).toBe("DENIED");
    expect(proposeQuizStart(facts(),done.next,true,id(8),fingerprintKey,false).kind).toBe("DENIED");
    expect(finish(open,{ownResultReadAllowed:false,command:{...command(open),generation:2}}).kind).toBe("DENIED");
    expect(finish(open,{ownResultReadAllowed:false}).kind).toBe("DENIED");
  });
  it("prior source consumed cannot be claimed on initial open attempt; capped predecessors stay consumed",()=>{
    const old=start(),capped=finalized(finish(old,{facts:facts({databaseTime:startTime}),lockedAwardDay:"2026-12-25",awardedBefore:49}));
    expect(finish(old,{priorClaim:capped.claim}).kind).toBe("UNAVAILABLE");
    const voided:QuizAttempt={source:capped.next.source,editionId:capped.next.editionId,editionDigest:capped.next.editionDigest,predecessors:[],
      lineage:{...capped.next.lineage,version:capped.next.lineage.version+1},state:"voided"};
    const repl=proposeQuizReplacement(facts({snapshot:replacement,databaseTime:new Date(startTime.getTime()+1)}),voided,id(8),{
      fullyVerified:true,reason:"platform_failure",attemptId:voided.lineage.attemptId,generation:voided.lineage.generation,version:voided.lineage.version,
    },fingerprintKey);
    if(repl.kind!=="REPLACE_VERIFIED_VOID")throw Error("replacement denied");
    const ret=finalized(finish(repl.attempt,{facts:facts({snapshot:replacement,databaseTime:afterMidnight}),
      command:command(repl.attempt,5,id(9),replacement),priorClaim:capped.claim}));
    expect(ret.claim).toBeNull();
    expect(ret.result).toMatchObject({creditedXp:0,previouslyCreditedXp:0,xpDisposition:"PREVIOUSLY_CONSUMED"});
  });
});
