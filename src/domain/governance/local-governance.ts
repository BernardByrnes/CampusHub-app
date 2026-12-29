import {isUuid} from "@/domain/identifiers/uuid";
export const governanceCommands=["grant_publish","revoke_publish","grant_invite","revoke_invite","grant_event_publish","revoke_event_publish","close_term","create_term","activate_term"] as const;
export type GovernanceCommand=typeof governanceCommands[number];
export type GovernanceOutcome="prepared"|"applied"|"cancelled"|"existing"|"reauth_required"|"invalid"|"unavailable"|"stale"|"failed";
const rec=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v);
const exact=(v:Record<string,unknown>,keys:readonly string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
export function parseGovernanceCommand(v:unknown):GovernanceCommand|null{return typeof v==="string"&&governanceCommands.includes(v as GovernanceCommand)?v as GovernanceCommand:null}
export function parseGovernanceInput(v:unknown){
 if(!rec(v)||typeof v.tenant!=="string"||!/^governance-(alpha|beta)-[a-f0-9]{16}$/.test(v.tenant))return null;
 if(v.operation==="prepare"&&exact(v,["operation","tenant","command","version"])){
  const command=parseGovernanceCommand(v.command);if(!command||typeof v.version!=="number"||!Number.isSafeInteger(v.version)||v.version<1||v.version>2147483646)return null;
  return {operation:v.operation,tenant:v.tenant,command,version:v.version} as const;
 }
 if(v.operation==="apply"&&exact(v,["operation","tenant","intent","confirm"])&&isUuid(v.intent)&&v.confirm===true)return {operation:v.operation,tenant:v.tenant,intent:v.intent,confirm:true} as const;
 if(v.operation==="cancel"&&exact(v,["operation","tenant","intent"])&&isUuid(v.intent))return {operation:v.operation,tenant:v.tenant,intent:v.intent} as const;
 return null;
}
export const commandLabels:Record<GovernanceCommand,string>={
 grant_publish:"Grant ordinary publishing permission",revoke_publish:"Revoke publishing permission",
 grant_invite:"Grant membership-request approval permission",revoke_invite:"Revoke membership-request approval permission",
 grant_event_publish:"Grant event publisher permission",revoke_event_publish:"Revoke event publisher permission",
 close_term:"Close current term",create_term:"Create next 30-day term",activate_term:"Activate next term"
};
export type GovernanceView=Readonly<{
 tenant:string;label:string;administrator:"primary"|"alternate";version:number;
 term:{id:string;label:string;ends:string;status:"active"|"closed"|"expired"}|null;
 next:{id:string;label:string;status:"upcoming"}|null;
 publishing:"current"|"not_granted";invites:"current"|"not_granted";eventPublishing?:"current"|"not_granted";
 pending:{id:string;command:GovernanceCommand;fresh:boolean;stale:boolean}|null;commands:readonly GovernanceCommand[];
 lastChange?:Readonly<{command:GovernanceCommand;operator:"primary"|"alternate";recordedAt:string;version:number}>|null;
}>;
/** Only exact closed and minimal scope projection; never expose session or account IDs. */
export function parseGovernanceView(v:unknown,tenant:string):GovernanceView|null{
 if(!rec(v)||!exact(v,["tenant","label","administrator","version","term","next","publishing","invites","pending","commands",...(Object.hasOwn(v,"eventPublishing")?["eventPublishing"]:[]),...(Object.hasOwn(v,"lastChange")?["lastChange"]:[])])||v.tenant!==tenant||
  typeof v.label!=="string"||!v.label.trim()||v.label.length>120||!(v.administrator==="primary"||v.administrator==="alternate")||typeof v.version!=="number"||!Number.isSafeInteger(v.version)||v.version<1||
  !(v.publishing==="current"||v.publishing==="not_granted")||!(v.invites==="current"||v.invites==="not_granted")||(Object.hasOwn(v,"eventPublishing")&&!(v.eventPublishing==="current"||v.eventPublishing==="not_granted"))||!Array.isArray(v.commands)||v.commands.length>governanceCommands.length||!v.commands.every(x=>parseGovernanceCommand(x))||new Set(v.commands).size!==v.commands.length)return null;
 if(v.term!==null&&(!rec(v.term)||!exact(v.term,["id","label","ends","status"])||!isUuid(v.term.id)||typeof v.term.label!=="string"||typeof v.term.ends!=="string"||!Number.isFinite(Date.parse(v.term.ends))||!["active","closed","expired"].includes(String(v.term.status))))return null;
 if(v.next!==null&&(!rec(v.next)||!exact(v.next,["id","label","status"])||!isUuid(v.next.id)||typeof v.next.label!=="string"||v.next.status!=="upcoming"))return null;
 if(v.pending!==null&&(!rec(v.pending)||!exact(v.pending,["id","command","fresh","stale"])||!isUuid(v.pending.id)||!parseGovernanceCommand(v.pending.command)||typeof v.pending.fresh!=="boolean"||typeof v.pending.stale!=="boolean"))return null;
 if(Object.hasOwn(v,"lastChange")&&v.lastChange!==null&&(!rec(v.lastChange)||!exact(v.lastChange,["command","operator","recordedAt","version"])||!parseGovernanceCommand(v.lastChange.command)||!(v.lastChange.operator==="primary"||v.lastChange.operator==="alternate")||typeof v.lastChange.recordedAt!=="string"||!Number.isFinite(Date.parse(v.lastChange.recordedAt))||v.lastChange.version!==v.version||Number(v.lastChange.version)<2))return null;
 return v as GovernanceView;
}
