"use server";
import {headers} from "next/headers";
import {revalidatePath} from "next/cache";
import {submitLocalPendingMembership} from "./local-pending-membership";
export type PendingMembershipState="idle"|"submitted"|"existing"|"invalid"|"unavailable"|"stale"|"failed";
export type PendingMembershipReceipt=Readonly<{status:PendingMembershipState;generation:number}>;
export async function submitPendingMembershipAction(previous:PendingMembershipReceipt,form:FormData):Promise<PendingMembershipReceipt>{
 const generation=Number.isSafeInteger(previous?.generation)&&previous.generation>=0&&previous.generation<1_000_000_000?previous.generation+1:1;
 const settled=(status:PendingMembershipState):PendingMembershipReceipt=>({status,generation});
 const keys=["tenant","campus","division","programme","admissionYear","schedule"];
 for(const key of form.keys())if(!keys.includes(key)&&!key.startsWith("$ACTION_"))return settled("invalid");
 if(keys.some(k=>form.getAll(k).length!==1))return settled("invalid");
 const result=await submitLocalPendingMembership(await headers(),Object.fromEntries(keys.map(k=>[k,form.get(k)])));
 if(result==="submitted"||result==="existing")revalidatePath("/membership-request");
 return settled(result);
}
