import {isUuid} from "@/domain/identifiers/uuid";
export const seriousReasons=["payment_requested","suspected_scam"] as const;
export const appealReasons=["new_information","decision_disputed"] as const;
export type SeriousOperation="report"|"review"|"appeal"|"appeal_review";
export type SeriousOutcome="received"|"resolved"|"existing"|"invalid"|"stale"|"unavailable";
export type SeriousState="pending"|"closed"|"held"|"appeal_pending"|"appeal_closed"|"appeal_held"|"appeal_referred";
export type SeriousInput={operation:SeriousOperation;tenant:string;id:string;version:number;reason:string;note:string|null;confirm:true};
export function parseSeriousInput(v:unknown):SeriousInput|null{
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 const x=v as Record<string,unknown>,keys=["operation","tenant","id","version","reason","note","confirm"];
 if(Object.keys(x).length!==keys.length||!keys.every(k=>Object.hasOwn(x,k))||typeof x.tenant!=="string"||!/^moderation-(alpha|beta)-[a-f0-9]{16}$/.test(x.tenant)||!isUuid(x.id)||typeof x.version!=="number"||!Number.isSafeInteger(x.version)||x.version<1||x.version>=2147483647||x.confirm!==true)return null;
 if(x.operation==="report"){if(!seriousReasons.includes(x.reason as typeof seriousReasons[number])||(x.note!==null&&(typeof x.note!=="string"||x.note.trim().length<1||x.note.trim().length>300||x.note.includes("\u0000"))))return null;}
 else if(x.operation==="appeal"){if(!appealReasons.includes(x.reason as typeof appealReasons[number])||x.note!==null)return null;}
 else if(x.operation==="review"||x.operation==="appeal_review"){if(x.reason!=="check_fictional_evidence"||x.note!==null)return null;}
 else return null;
 return {operation:x.operation,tenant:x.tenant,id:x.id,version:x.version,reason:x.reason as string,note:typeof x.note==="string"?x.note.trim():null,confirm:true};
}
export function seriousStatusLabel(x:SeriousState){return {pending:"Awaiting review",closed:"Reviewed — closed",held:"Reviewed — temporarily unavailable",appeal_pending:"Appeal awaiting independent review",appeal_closed:"Appeal reviewed — closed",appeal_held:"Appeal reviewed — remains unavailable",appeal_referred:"Appeal reviewed — referred for authorized follow-up"}[x]}
