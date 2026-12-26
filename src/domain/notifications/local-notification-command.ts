import { isUuid } from "@/domain/identifiers/uuid";

export type LocalNotificationCommand =
  | Readonly<{kind:"open";id:string}>
  | Readonly<{kind:"read_all"}>
  | Readonly<{kind:"change_preference";enabled:boolean}>;

export function parseLocalNotificationCommand(form:FormData):LocalNotificationCommand|null {
  const one=(key:string)=>{const values=form.getAll(key);return values.length===1&&typeof values[0]==="string"?values[0]:null;};
  const kind=one("kind");
  const keys=[...form.keys()].filter(key=>!key.startsWith("$ACTION_"));
  if(kind==="open"&&keys.length===2){
    const id=one("id");
    return id&&isUuid(id)?{kind,id}:null;
  }
  if(kind==="read_all"&&keys.length===1)return {kind};
  if(kind==="change_preference"&&keys.length===2){
    const enabled=one("enabled");
    if(enabled==="true"||enabled==="false")return {kind,enabled:enabled==="true"};
  }
  return null;
}
