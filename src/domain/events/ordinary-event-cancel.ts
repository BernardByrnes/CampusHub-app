import {isUuid} from "@/domain/identifiers/uuid";
import {parseEventExpectedVersion,parseEventReason} from "./events";
export type OrdinaryEventCancelCommand=Readonly<{eventId:string;expectedVersion:number;reason:string}>;
export function parseOrdinaryEventCancelCommand(value:unknown):OrdinaryEventCancelCommand|null{
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const input=value as Record<string,unknown>;
 if(Object.keys(input).length!==3||!Object.hasOwn(input,"eventId")||!Object.hasOwn(input,"expectedVersion")||!Object.hasOwn(input,"reason")||!isUuid(input.eventId))return null;
 const expectedVersion=parseEventExpectedVersion(input.expectedVersion),reason=parseEventReason(input.reason);
 return expectedVersion!==null&&expectedVersion<2147483647&&reason!==null?{eventId:input.eventId,expectedVersion,reason}:null;
}
export function parseOrdinaryEventCancelForm(id:string,version:number,form:FormData):OrdinaryEventCancelCommand|null{
 for(const name of form.keys())if(name!=="confirm"&&name!=="reason"&&!name.startsWith("$ACTION_"))return null;
 const confirm=form.getAll("confirm"),reason=form.getAll("reason");
 return confirm.length===1&&confirm[0]==="yes"&&reason.length===1?parseOrdinaryEventCancelCommand({eventId:id,expectedVersion:version,reason:reason[0]}):null;
}
