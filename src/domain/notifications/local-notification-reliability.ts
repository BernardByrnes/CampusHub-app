export type LocalReliabilityState="pending"|"attempting"|"known_refused"|"delivered"|"withheld"|"held"|"unknown";
export type LocalReliabilityOperation="initial"|"recover";
export function nextReliabilityAttempt(state:LocalReliabilityState,attempts:number,operation:LocalReliabilityOperation,ready:boolean,priorDefinitiveRefusal:boolean):1|2|null{
 if(operation==="initial")return state==="pending"&&attempts===0?1:null;
 return state==="known_refused"&&attempts===1&&ready&&priorDefinitiveRefusal?2:null;
}
