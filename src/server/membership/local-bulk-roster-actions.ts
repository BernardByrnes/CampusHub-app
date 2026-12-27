"use server";
import {headers} from "next/headers";
import {revalidatePath} from "next/cache";
import type {BulkRosterResult} from "@/domain/membership/local-bulk-roster";
import {approveLocalBulkRoster} from "./local-roster-review";
export type BulkRosterReceipt=Readonly<{status:"idle";generation:number}|(BulkRosterResult&{generation:number})>;
export async function submitLocalBulkRosterApproval(previous:BulkRosterReceipt,form:FormData):Promise<BulkRosterReceipt>{
 const generation=Number.isSafeInteger(previous?.generation)&&previous.generation>=0&&previous.generation<1_000_000_000?previous.generation+1:1;
 const keys=["tenant","selection","confirmation"];
 if([...form.keys()].some(k=>!keys.includes(k)&&!k.startsWith("$ACTION_"))||keys.some(k=>form.getAll(k).length!==1))return {status:"invalid",generation};
 const result=await approveLocalBulkRoster(await headers(),Object.fromEntries(keys.map(k=>[k,form.get(k)])));
 if(result.status==="completed")for(const p of ["/membership-review-queue","/membership-roster-review","/membership-request","/select-university","/"])revalidatePath(p);
 return {...result,generation};
}
