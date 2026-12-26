import {isUuid} from "@/domain/identifiers/uuid";
import {parseEventExpectedVersion} from "./events";

export type OrdinaryEventPublishCommand=Readonly<{eventId:string;expectedVersion:number}>;
export function parseOrdinaryEventPublishCommand(value:unknown):OrdinaryEventPublishCommand|null {
  if(!value||typeof value!=="object"||Array.isArray(value))return null;
  const input=value as Record<string,unknown>;
  if(Object.keys(input).length!==2||!Object.hasOwn(input,"eventId")||!Object.hasOwn(input,"expectedVersion")||!isUuid(input.eventId))return null;
  const expectedVersion=parseEventExpectedVersion(input.expectedVersion);
  if(expectedVersion===null||expectedVersion>=2147483647)return null;
  return {eventId:input.eventId,expectedVersion};
}
export function parseOrdinaryEventPublishForm(id:string,version:number,form:FormData):OrdinaryEventPublishCommand|null {
  for(const name of form.keys())if(name!=="confirm"&&!name.startsWith("$ACTION_"))return null;
  const confirm=form.getAll("confirm");
  return confirm.length===1&&confirm[0]==="yes"?parseOrdinaryEventPublishCommand({eventId:id,expectedVersion:version}):null;
}
