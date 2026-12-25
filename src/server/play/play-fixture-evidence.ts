import "server-only";
import {timingSafeEqual} from "node:crypto";
import {isUuid} from "@/domain/identifiers/uuid";
import {isQuizFingerprintKey,type QuizFingerprintKey,type QuizSnapshot} from "@/domain/quiz/daily-quiz-catalog";
import type {QuizSnapshotCandidate,UnexposedQuizEvidencePort} from "@/server/repositories/quiz-repository";
import {isIsolatedPlayEngineeringWorkspace} from "./play-engineering-workspace";

function key(id:string|undefined,material:string|undefined):QuizFingerprintKey|null{
 if(!id||!isUuid(id)||!material||!/^[A-Za-z0-9+/]{43}=$/.test(material))return null;
 const value={id,material:Buffer.from(material,"base64")};
 return isQuizFingerprintKey(value)?value:null;
}
function candidate(s:QuizSnapshot):QuizSnapshotCandidate{
 return {tenantId:s.tenantId,editionId:s.editionId,editionDay:s.editionDay,id:s.id,revision:s.revision,
  questions:s.questions.map(q=>({tenantId:q.tenantId,sourceQuestionId:q.sourceQuestionId,sourceVersion:q.sourceVersion,id:q.id,
   text:q.text,options:q.options.map(o=>({id:o.id,text:o.text})),correctOptionId:q.correctOptionId}))};
}
/** Task-owned, fictional fixture manifest supplied by the isolated harness; not a
 * content approval provider. No input can nominate a key or content source. */
export function readPlayFixtureEvidence():UnexposedQuizEvidencePort|null{
 if(!isIsolatedPlayEngineeringWorkspace())return null;
 try{
  const raw=process.env.CAMPUSHUB_PLAY_QA_CONTENT;
  if(!raw||raw.length>64_000)return null;
  const parsed=JSON.parse(raw) as unknown;
  if(!Array.isArray(parsed)||parsed.length<1||parsed.length>6)return null;
  const snapshots:QuizSnapshot[]=parsed;
  if(snapshots.some(s=>!s||!isUuid(s.id)||!isUuid(s.editionId)||!isUuid(s.tenantId)||!Array.isArray(s.questions)||s.questions.length!==5||
    s.questions.some(q=>!q||q.tenantId!==s.tenantId||typeof q.text!=="string"||!q.text.startsWith("Synthetic ")||
      q.active!==true||q.tenantApproved!==true||q.eligible!==true)))return null;
  if(new Set(snapshots.map(s=>s.id)).size!==snapshots.length)return null;
  const snapshotKey=key(process.env.CAMPUSHUB_PLAY_QA_SNAPSHOT_KEY_ID,process.env.CAMPUSHUB_PLAY_QA_SNAPSHOT_KEY);
  const receiptKey=key(process.env.CAMPUSHUB_PLAY_QA_RECEIPT_KEY_ID,process.env.CAMPUSHUB_PLAY_QA_RECEIPT_KEY);
  if(!snapshotKey||!receiptKey||snapshotKey.id===receiptKey.id||timingSafeEqual(snapshotKey.material,receiptKey.material))return null;
  return {
   async confirmSnapshot(input){
    const s=snapshots.find(s=>s.id===input.id&&s.tenantId===input.tenantId&&s.editionId===input.editionId&&s.revision===input.revision);
    if(!s||JSON.stringify(candidate(s))!==JSON.stringify(input))return null;
    return {snapshot:s,audience:"TENANT_WIDE_ELIGIBLE",verifiedAttributesReady:true,prerequisitesReady:true};
   },
   async snapshotKey(id){return id===null||id===snapshotKey.id?snapshotKey:null},
   async receiptKey(id){return id===null||id===receiptKey.id?receiptKey:null}
  };
 }catch{return null}
}
