import {parseLocalRosterDecision} from "./local-roster-review";

export type BulkRosterItem={membershipId:string;version:string};
export type BulkQueueStatus="eligible"|"evidence_required"|"held"|"frozen"|"accepted"|"declined";
export type BulkQueueRow=BulkRosterItem&{caseNumber:number;campus:string;division:string|null;programme:string|null;admissionYear:number|null;schedule:"day"|"evening"|null;notListed:boolean;status:BulkQueueStatus};
export type BulkRowOutcome="accepted"|"claim_held"|"existing"|"stale"|"evidence_required";
export type BulkRosterResult={status:"completed";outcomes:{caseNumber:number;status:BulkRowOutcome}[]}|{status:"invalid"|"unavailable"|"failed"};
export const BULK_MAX=5;
/** Only exact bounded affirmative selection. Every row is re-authorized from the server-owned fixture at commit. */
export function parseBulkRosterApproval(raw:unknown):{tenant:string;items:BulkRosterItem[]}|null {
 if(!raw||typeof raw!=="object"||Array.isArray(raw))return null;
 const x=raw as Record<string,unknown>;
 if(Object.keys(x).length!==3||!["tenant","selection","confirmation"].every(k=>Object.hasOwn(x,k))||typeof x.tenant!=="string"||x.confirmation!=="yes"||typeof x.selection!=="string"||x.selection.length>1000)return null;
 try{
  const v:unknown=JSON.parse(x.selection);
  if(!Array.isArray(v)||!v.length||v.length>BULK_MAX)return null;
  const items:BulkRosterItem[]=[];
  for(const item of v){
   if(!item||typeof item!=="object"||Array.isArray(item)||Object.keys(item).length!==2||!Object.hasOwn(item,"membershipId")||!Object.hasOwn(item,"version"))return null;
   const p=parseLocalRosterDecision({tenant:x.tenant,membershipId:item.membershipId,version:item.version,decision:"accept",confirmation:"yes"});
   if(!p)return null;
   items.push({membershipId:p.membershipId,version:p.version});
  }
  if(new Set(items.map(i=>i.membershipId.toLowerCase())).size!==items.length)return null;
  return {tenant:x.tenant,items};
 }catch{return null}
}
export function filterBulkRows(rows:readonly BulkQueueRow[],division:string,programme:string,year:string,eligibleOnly:boolean){
 return rows.filter(r=>(!division||(r.division??"Not given")===division)&&(!programme||(r.notListed?"Not listed":r.programme??"Not given")===programme)&&(!year||String(r.admissionYear??"Not given")===year)&&(!eligibleOnly||r.status==="eligible"));
}
