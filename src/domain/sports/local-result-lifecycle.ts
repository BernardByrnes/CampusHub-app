import { isUuid } from "@/domain/identifiers/uuid";
import { parseResultExpectedVersion, parseResultScore, parseResultReason, RESULT_REVISION_NUMBER_MAX } from "./results";

export type LocalResultLifecycleCommand=Readonly<{kind:"publish";resultId:string;expectedVersion:number}>|
  Readonly<{kind:"correct";resultId:string;expectedVersion:number;homeScore:number;awayScore:number;reason:string}>;
export function parseLocalResultLifecycleCommand(value:unknown):LocalResultLifecycleCommand|null {
  if(!value||typeof value!=="object"||Array.isArray(value))return null;
  const row=value as Record<string,unknown>,kind=row.kind;
  const fields=kind==="publish"?["kind","resultId","expectedVersion"]:
    kind==="correct"?["kind","resultId","expectedVersion","homeScore","awayScore","reason"]:null;
  if(!fields||Object.keys(row).length!==fields.length||!fields.every(key=>Object.hasOwn(row,key))||!isUuid(row.resultId))return null;
  const version=parseResultExpectedVersion(row.expectedVersion);
  if(version===null||version>=RESULT_REVISION_NUMBER_MAX)return null;
  if(kind==="publish")return {kind,resultId:row.resultId,expectedVersion:version};
  if(kind!=="correct")return null;
  const home=parseResultScore(row.homeScore),away=parseResultScore(row.awayScore),reason=parseResultReason(row.reason);
  return home===null||away===null||!reason?null:{kind,resultId:row.resultId,expectedVersion:version,homeScore:home,awayScore:away,reason};
}
export function parseLocalResultLifecycleForm(kind:"publish"|"correct",id:string,version:number,form:FormData):LocalResultLifecycleCommand|null {
  const names=kind==="publish"?["confirm"]:["confirm","homeScore","awayScore","reason"];
  for(const key of form.keys())if(!names.includes(key)&&!key.startsWith("$ACTION_"))return null;
  const single=(key:string)=>{const all=form.getAll(key);return all.length===1&&typeof all[0]==="string"?all[0]:null};
  if(single("confirm")!=="yes")return null;
  const target={kind,resultId:id,expectedVersion:version};
  if(kind==="publish")return parseLocalResultLifecycleCommand(target);
  const home=single("homeScore"),away=single("awayScore"),reason=single("reason");
  if(home===null||away===null||!(/^(?:0|[1-9][0-9]{0,9})$/).test(home)||!(/^(?:0|[1-9][0-9]{0,9})$/).test(away))return null;
  return parseLocalResultLifecycleCommand({...target,homeScore:Number(home),awayScore:Number(away),reason});
}
