import "server-only";
import { parseOrdinaryEventDraft } from "@/domain/events/ordinary-event-draft";
const names=["title","description","venue","campusId","startsAt","endsAt","rsvpEnabled"] as const;
function parseUtc(value:string):Date|null{
  const match=/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(value);
  if(!match)return null;
  const iso=match[1]+":"+(match[2]??"00")+"."+(match[3]??"").padEnd(3,"0")+"Z",d=new Date(iso);
  return Number.isFinite(d.getTime())&&d.toISOString()===iso?d:null;
}
export function parsePublisherEventDraftForm(form:FormData,editing:boolean){
  const allowed=new Set<string>([...names,...(editing?["expectedVersion"]:[])]);
  for(const name of form.keys())if(!allowed.has(name)&&!name.startsWith("$ACTION_"))return null;
  const values:Record<string,string>={};
  for(const name of allowed){
    const entries=form.getAll(name);
    if(name==="rsvpEnabled"&&entries.length===0){values[name]="";continue}
    if(entries.length!==1||typeof entries[0]!=="string")return null;
    values[name]=entries[0];
  }
  const startsAt=parseUtc(values.startsAt??""),endsAt=values.endsAt===""?null:parseUtc(values.endsAt??"");
  if(!startsAt||(values.endsAt!==""&&!endsAt)||!["","yes"].includes(values.rsvpEnabled??"invalid"))return null;
  const fields={title:values.title,description:values.description,venue:values.venue,campusId:values.campusId,startsAt,endsAt,
    rsvpEnabled:values.rsvpEnabled==="yes",organiserId:null,visibility:"MEMBERS",audienceMode:"entire_tenant",audience:{mode:"entire_tenant",groups:[]}};
  if(editing){
    if(!/^[1-9]\d*$/.test(values.expectedVersion??""))return null;
    const expectedVersion=Number(values.expectedVersion),input=parseOrdinaryEventDraft({...fields,expectedVersion},true);
    return input?{expectedVersion,input}:null;
  }
  const input=parseOrdinaryEventDraft(fields,false);
  return input?{expectedVersion:undefined,input}:null;
}
