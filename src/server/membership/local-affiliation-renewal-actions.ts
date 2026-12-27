"use server";
import {headers} from "next/headers";
import {revalidatePath} from "next/cache";
import {submitLocalAffiliationRenewal} from "./local-affiliation-currentness";
export type AffiliationRenewalReceipt=Readonly<{status:"idle"|"submitted"|"existing"|"invalid"|"stale"|"unavailable"|"failed";generation:number}>;
export async function submitAffiliationRenewalAction(previous:AffiliationRenewalReceipt,form:FormData):Promise<AffiliationRenewalReceipt>{
 const generation=Number.isSafeInteger(previous?.generation)&&previous.generation>=0&&previous.generation<1_000_000_000?previous.generation+1:1;
 const keys=["tenant","membershipId","version","confirmation"];
 if([...form.keys()].some(k=>!keys.includes(k)&&!k.startsWith("$ACTION_"))||keys.some(k=>form.getAll(k).length!==1))return {status:"invalid",generation};
 const status=await submitLocalAffiliationRenewal(await headers(),Object.fromEntries(keys.map(k=>[k,form.get(k)])));
 if(status==="submitted"||status==="existing")for(const p of ["/membership-renewal","/select-university","/"])revalidatePath(p);
 return {status,generation};
}
