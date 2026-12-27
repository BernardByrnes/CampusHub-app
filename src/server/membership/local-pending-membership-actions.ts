"use server";
import {headers} from "next/headers";
import {revalidatePath} from "next/cache";
import {submitLocalPendingMembership} from "./local-pending-membership";
export type PendingMembershipState="idle"|"submitted"|"existing"|"invalid"|"unavailable"|"stale"|"failed";
export async function submitPendingMembershipAction(_previous:PendingMembershipState,form:FormData):Promise<PendingMembershipState>{
 const keys=["tenant","campus","division","programme","admissionYear","schedule"];
 for(const key of form.keys())if(!keys.includes(key)&&!key.startsWith("$ACTION_"))return "invalid";
 if(keys.some(k=>form.getAll(k).length!==1))return "invalid";
 const result=await submitLocalPendingMembership(await headers(),Object.fromEntries(keys.map(k=>[k,form.get(k)])));
 if(result==="submitted"||result==="existing")revalidatePath("/membership-request");
 return result;
}
