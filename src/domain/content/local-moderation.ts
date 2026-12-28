import {isUuid} from "@/domain/identifiers/uuid";
export const NOTICE_REASONS=["incorrect_information","inappropriate_content","other"] as const;
export const COMPLAINT_REASONS=["unfair_treatment","conflict_of_interest","other"] as const;
export const DECISION_REASONS=["no_action_needed","not_substantiated","content_requires_review"] as const;
type NoticeReason=typeof NOTICE_REASONS[number];type ComplaintReason=typeof COMPLAINT_REASONS[number];type DecisionReason=typeof DECISION_REASONS[number];
const exact=(x:unknown,k:string[]):x is Record<string,unknown>=>!!x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(key=>Object.hasOwn(x,key));
const tenant=(x:unknown):x is string=>typeof x==="string"&&/^moderation-(alpha|beta)-[a-f0-9]{16}$/.test(x);
function integer(x:unknown):x is number{return typeof x==="number"&&Number.isSafeInteger(x)&&x>=1&&x<=2147483647}
export type ModerationInput={kind:"notice";tenant:string;publication:string;version:number;reason:NoticeReason;note:string|null}|{kind:"complaint";tenant:string;target:"primary"|"alternate";reason:ComplaintReason}|{kind:"decision";tenant:string;caseId:string;version:number;action:"dismiss"|"hold";reason:DecisionReason};
export function parseLocalModerationInput(value:unknown):ModerationInput|null{
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const raw=value as Record<string,unknown>;
 if(raw.kind==="notice"&&exact(raw,["kind","tenant","publication","version","reason","note"])&&tenant(raw.tenant)&&isUuid(raw.publication)&&integer(raw.version)&&NOTICE_REASONS.includes(raw.reason as NoticeReason)&&(raw.note===null||typeof raw.note==="string"&&raw.note.trim().length>=1&&raw.note.trim().length<=300&&!raw.note.includes("\u0000")))return {kind:"notice",tenant:raw.tenant,publication:raw.publication,version:raw.version,reason:raw.reason as NoticeReason,note:typeof raw.note==="string"?raw.note.trim():null};
 if(raw.kind==="complaint"&&exact(raw,["kind","tenant","target","reason"])&&tenant(raw.tenant)&&(raw.target==="primary"||raw.target==="alternate")&&COMPLAINT_REASONS.includes(raw.reason as ComplaintReason))return {kind:"complaint",tenant:raw.tenant,target:raw.target,reason:raw.reason as ComplaintReason};
 if(raw.kind==="decision"&&exact(raw,["kind","tenant","caseId","version","action","reason","confirm"])&&tenant(raw.tenant)&&isUuid(raw.caseId)&&integer(raw.version)&&raw.confirm===true&&((raw.action==="dismiss"&&(raw.reason==="no_action_needed"||raw.reason==="not_substantiated"))||(raw.action==="hold"&&raw.reason==="content_requires_review")))return {kind:"decision",tenant:raw.tenant,caseId:raw.caseId,version:raw.version,action:raw.action,reason:raw.reason};
 return null;
}

/** Only expected native fields; framework action keys are transport metadata. */
export function localModerationFields(form:FormData,names:readonly string[]){
 for(const key of form.keys())if(!names.includes(key)&&!key.startsWith("$ACTION_"))return null;
 const result:Record<string,string>={};
 for(const name of names){const values=form.getAll(name);if(values.length!==1||typeof values[0]!=="string")return null;result[name]=values[0]}
 return result;
}
