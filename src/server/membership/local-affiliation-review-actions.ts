"use server";
import {headers} from "next/headers";
import {decideLocalCurrentnessRenewal} from "./local-affiliation-currentness";
type Outcome=Awaited<ReturnType<typeof decideLocalCurrentnessRenewal>>;
export type LocalRenewalReviewReceipt={status:"idle"|Outcome;generation:number};
export async function decideLocalRenewalAction(previous:LocalRenewalReviewReceipt,data:FormData):Promise<LocalRenewalReviewReceipt>{
 const generation=Number.isSafeInteger(previous?.generation)&&previous.generation>=0&&previous.generation<Number.MAX_SAFE_INTEGER?previous.generation+1:1;
 const keys=["tenant","membershipId","version","decision","confirmation"];
 if(keys.some(k=>data.getAll(k).length!==1)||[...data.keys()].some(k=>!keys.includes(k)&&!k.startsWith("$ACTION_")))return {status:"invalid",generation};
 return {status:await decideLocalCurrentnessRenewal(await headers(),Object.fromEntries(keys.map(k=>[k,data.get(k)]))),generation};
}
