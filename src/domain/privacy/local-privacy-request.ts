import {isUuid} from "@/domain/identifiers/uuid";
export const privacyRequestKinds=["access","correction","deletion","restriction"] as const;
export type PrivacyRequestKind=typeof privacyRequestKinds[number];
export const privacyRequestLabels:Record<PrivacyRequestKind,string>={access:"Access my data",correction:"Correct my data",deletion:"Request deletion",restriction:"Request restriction of processing"};
export type PrivacyReceipt={reference:string;kind:PrivacyRequestKind;receivedAt:string;status:"received"};
export type PrivacyRequestOutcome="received"|"existing"|"invalid"|"unavailable";
export function parsePrivacyRequest(raw:unknown){
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
 const x=raw as Record<string,unknown>,keys=["tenant","kind","confirm"];
 if(Object.keys(x).length!==keys.length||!keys.every(k=>Object.hasOwn(x,k))||typeof x.tenant!=="string"||!/^moderation-(alpha|beta)-[a-f0-9]{16}$/.test(x.tenant)||!privacyRequestKinds.includes(x.kind as PrivacyRequestKind)||x.confirm!==true)return null;
 return {tenant:x.tenant,kind:x.kind as PrivacyRequestKind,confirm:true as const};
}
export function parsePrivacyReceipts(raw:unknown):PrivacyReceipt[]|null{
 if(!Array.isArray(raw)||raw.length>privacyRequestKinds.length)return null;
 if(raw.some(x=>!x||typeof x!=="object"||Array.isArray(x)||Object.keys(x).length!==4||!["reference","kind","receivedAt","status"].every(k=>Object.hasOwn(x,k))||!isUuid(x.reference)||!privacyRequestKinds.includes(x.kind)||typeof x.receivedAt!=="string"||!Number.isFinite(Date.parse(x.receivedAt))||x.status!=="received")||new Set(raw.map(x=>x.reference)).size!==raw.length||new Set(raw.map(x=>x.kind)).size!==raw.length)return null;
 return raw as PrivacyReceipt[];
}
