import { isUuid } from "@/domain/identifiers/uuid";
import { parseEventTitle,parseEventDescription,parseEventVenue,parseEventExpectedVersion,type CreateEventInput,type UpdateEventInput } from "./events";

/** The engineering draft editor is deliberately ordinary Members/whole
 * university only. Identity, visibility, role and audience are server-defined. */
const names=["title","description","venue","startsAt","endsAt","campusId","organiserId","visibility","audienceMode","rsvpEnabled","audience"];
const exact=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>
  v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k));
const finite=(v:unknown):v is Date=>v instanceof Date&&Number.isFinite(v.getTime());

export function parseOrdinaryEventDraft(value:unknown,editing:false):CreateEventInput|null;
export function parseOrdinaryEventDraft(value:unknown,editing:true):UpdateEventInput|null;
export function parseOrdinaryEventDraft(value:unknown,editing:boolean):CreateEventInput|UpdateEventInput|null {
  if(!exact(value,[...names,...(editing?["expectedVersion"]:[])])||value.visibility!=="MEMBERS"||
    value.audienceMode!=="entire_tenant"||value.organiserId!==null||!isUuid(value.campusId)||
    typeof value.rsvpEnabled!=="boolean"||!finite(value.startsAt)||
    !(value.endsAt===null||(finite(value.endsAt)&&value.endsAt.getTime()>value.startsAt.getTime()))||
    !exact(value.audience,["mode","groups"])||value.audience.mode!=="entire_tenant"||
    !Array.isArray(value.audience.groups)||value.audience.groups.length!==0)return null;
  const title=parseEventTitle(value.title),description=parseEventDescription(value.description),venue=parseEventVenue(value.venue);
  if(!title||!description||!venue)return null;
  const draft:CreateEventInput={title,description,venue,campusId:value.campusId,organiserId:null,visibility:"MEMBERS",
    audienceMode:"entire_tenant",audience:{mode:"entire_tenant",groups:[]},rsvpEnabled:value.rsvpEnabled,
    startsAt:new Date(value.startsAt),endsAt:value.endsAt===null?null:new Date(value.endsAt)};
  if(!editing)return draft;
  const expectedVersion=parseEventExpectedVersion(value.expectedVersion);
  return expectedVersion===null||expectedVersion>2147483647?null:{...draft,expectedVersion};
}
