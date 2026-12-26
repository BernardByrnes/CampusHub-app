import {isUuid} from "@/domain/identifiers/uuid";
import {parseEventExpectedVersion,parseEventReason,parseEventTimestamp,type PostponeEventInput} from "./events";
export type OrdinaryEventPostponeCommand=Readonly<PostponeEventInput&{eventId:string}>;
export function parseOrdinaryEventPostponeCommand(value:unknown):OrdinaryEventPostponeCommand|null{
 if(!value||typeof value!=="object"||Array.isArray(value))return null;
 const input=value as Record<string,unknown>;
 if(Object.keys(input).length!==5||!["eventId","expectedVersion","startsAt","endsAt","reason"].every(k=>Object.hasOwn(input,k))||!isUuid(input.eventId))return null;
 const expectedVersion=parseEventExpectedVersion(input.expectedVersion),reason=parseEventReason(input.reason);
 const startsAt=parseEventTimestamp(input.startsAt),endsAt=input.endsAt===null?null:parseEventTimestamp(input.endsAt);
 return expectedVersion!==null&&expectedVersion<2147483647&&reason!==null&&startsAt&&
   (input.endsAt===null||(endsAt&&endsAt.getTime()>startsAt.getTime()))?{eventId:input.eventId,expectedVersion,reason,startsAt,endsAt}:null;
}
function utc(value:FormDataEntryValue):Date|null{
 if(typeof value!=="string")return null;
 const match=/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(value);
 if(!match)return null;
 const iso=match[1]+":"+(match[2]??"00")+"."+(match[3]??"").padEnd(3,"0")+"Z",date=new Date(iso);
 return Number.isFinite(date.getTime())&&date.toISOString()===iso?date:null;
}
export function parseOrdinaryEventPostponeForm(id:string,version:number,form:FormData):OrdinaryEventPostponeCommand|null{
 const fields=["startsAt","endsAt","reason","confirm"] as const;
 for(const name of form.keys())if(!fields.some(key=>key===name)&&!name.startsWith("$ACTION_"))return null;
 const entries=fields.map(key=>form.getAll(key));if(entries.some(values=>values.length!==1))return null;
 const start=entries[0]![0]!,end=entries[1]![0]!,reason=entries[2]![0]!,confirm=entries[3]![0]!;
 const startsAt=utc(start),endsAt=end===""?null:utc(end);
 if(confirm!=="yes"||!startsAt||(end!==""&&!endsAt))return null;
 return parseOrdinaryEventPostponeCommand({eventId:id,expectedVersion:version,startsAt,endsAt,reason});
}
