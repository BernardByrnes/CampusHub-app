import {isUuid} from "@/domain/identifiers/uuid";
export type PollOperation="create"|"edit"|"open"|"close"|"vote";
export type PollInput={tenant:string;operation:PollOperation;id:string|null;version:number|null;question:string|null;options:string[]|null;choice:number|null};
const clean=(s:unknown,max:number)=>typeof s==="string"&&s.trim().length>0&&s.trim().length<=max&&!/[\u0000-\u001f\u007f]/u.test(s)?s.trim():null;
export function pollDefinition(question:unknown,options:unknown){
 const q=clean(question,180);
 if(!q||!Array.isArray(options)||options.length<2||options.length>4)return null;
 const labels=options.map(x=>clean(x,100));
 if(labels.some(x=>x===null)||new Set(labels.map(x=>x!.toLowerCase())).size!==labels.length)return null;
 return {question:q,options:labels as string[]};
}
export function parsePollInput(raw:unknown):PollInput|null{
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
 const r=raw as Record<string,unknown>;
 if(typeof r.tenant!=="string"||!/^poll-(alpha|beta)-[a-f0-9]{16}$/.test(r.tenant)||r.confirmation!=="yes"||!["create","edit","open","close","vote"].includes(String(r.operation)))return null;
 const operation=r.operation as PollOperation,definition=operation==="create"||operation==="edit",versioned=operation!=="create",vote=operation==="vote";
 const keys=["tenant","operation","confirmation",...(versioned?["id","version"]:[]),...(definition?["question","options"]:[]),...(vote?["choice"]:[])];
 if(Object.keys(r).length!==keys.length||keys.some(k=>!Object.hasOwn(r,k)))return null;
 const version=versioned&&typeof r.version==="string"&&/^[1-9][0-9]{0,8}$/.test(r.version)?Number(r.version):null;
 if(versioned&&(!isUuid(r.id)||version===null))return null;
 const d=definition?pollDefinition(r.question,r.options):null;
 if(definition&&!d)return null;
 const choice=vote&&typeof r.choice==="string"&&/^[0-3]$/.test(r.choice)?Number(r.choice):null;
 if(vote&&choice===null)return null;
 return {tenant:r.tenant,operation,id:versioned?r.id as string:null,version,question:d?.question??null,options:d?.options??null,choice};
}
export function safeClosedPollResult(counts:unknown,total:unknown,floor:unknown,optionCount:number){
 if(!Number.isSafeInteger(floor)||typeof floor!=="number"||floor<2||!Array.isArray(counts)||counts.length!==optionCount||!Number.isSafeInteger(total)||typeof total!=="number"||total<0||counts.some(x=>!Number.isSafeInteger(x)||typeof x!=="number"||x<floor||total-x<floor)||counts.reduce((a,b)=>a+b,0)!==total)return null;
 return {counts:counts as number[],total};
}
