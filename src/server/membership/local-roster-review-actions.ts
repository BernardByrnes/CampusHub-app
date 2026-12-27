"use server";
import {headers} from "next/headers";
import {revalidatePath} from "next/cache";
import {decideLocalRosterReview,requestLocalRosterDispute} from "./local-roster-review";
export type LocalRosterReceipt=Readonly<{status:"idle"|"accepted"|"declined"|"claim_held"|"existing"|"invalid"|"unavailable"|"stale"|"evidence_required"|"failed";generation:number}>;
export async function submitLocalRosterDecision(previous:LocalRosterReceipt,form:FormData):Promise<LocalRosterReceipt>{
 const nextGeneration=Number.isSafeInteger(previous?.generation)&&previous.generation>=0&&previous.generation<1_000_000_000?previous.generation+1:1;
 const keys=["tenant","membershipId","version","decision","confirmation"];
 if([...form.keys()].some(k=>!keys.includes(k)&&!k.startsWith("$ACTION_"))||keys.some(k=>form.getAll(k).length!==1))return {status:"invalid",generation:nextGeneration};
 const result=await decideLocalRosterReview(await headers(),Object.fromEntries(keys.map(k=>[k,form.get(k)])));
 if(result==="accepted"||result==="declined"||result==="claim_held"||result==="existing")for(const p of ["/membership-roster-review","/membership-request","/select-university","/"])revalidatePath(p);
 return {status:result,generation:nextGeneration};
}
export type LocalDisputeReceipt=Readonly<{status:"idle"|"submitted"|"existing"|"invalid"|"unavailable"|"stale"|"failed";generation:number}>;
export async function submitLocalRosterDispute(previous:LocalDisputeReceipt,form:FormData):Promise<LocalDisputeReceipt>{
 const generation=Number.isSafeInteger(previous?.generation)&&previous.generation>=0&&previous.generation<1_000_000_000?previous.generation+1:1;
 const keys=["tenant","membershipId","version","confirmation"];
 if([...form.keys()].some(k=>!keys.includes(k)&&!k.startsWith("$ACTION_"))||keys.some(k=>form.getAll(k).length!==1))return {status:"invalid",generation};
 const status=await requestLocalRosterDispute(await headers(),Object.fromEntries(keys.map(k=>[k,form.get(k)])));
 if(status==="submitted"||status==="existing")for(const p of ["/membership-roster-review","/select-university","/"])revalidatePath(p);
 return {status,generation};
}
