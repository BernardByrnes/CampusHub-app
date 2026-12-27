"use server";
import {headers} from "next/headers";
import {revalidatePath} from "next/cache";
import {requestLocalDerivedReview,decideLocalDerivedReview} from "./local-derived-review";
export type LocalReviewState="idle"|"submitted"|"existing"|"accepted"|"declined"|"invalid"|"unavailable"|"stale"|"evidence_required"|"failed";
export type LocalReviewReceipt=Readonly<{status:LocalReviewState;generation:number}>;
const generation=(previous:LocalReviewReceipt)=>Number.isSafeInteger(previous?.generation)&&previous.generation>=0&&previous.generation<1_000_000_000?previous.generation+1:1;
const requestKeys=["tenant","version","kind","year"],decisionKeys=["tenant","requestId","version","decision","confirm"];
function values(form:FormData,keys:string[]){
 for(const key of form.keys())if(!keys.includes(key)&&!key.startsWith("$ACTION_"))return null;
 if(keys.some(k=>form.getAll(k).length!==1))return null;
 return Object.fromEntries(keys.map(k=>[k,form.get(k)]));
}
export async function submitLocalReviewRequest(previous:LocalReviewReceipt,form:FormData):Promise<LocalReviewReceipt>{
 const settled=(status:LocalReviewState)=>({status,generation:generation(previous)});
 const raw=values(form,requestKeys);if(!raw)return settled("invalid");
 const result=await requestLocalDerivedReview(await headers(),raw);
 if(result==="submitted"||result==="existing")revalidatePath("/profile-review");
 return settled(result);
}
export async function submitLocalReviewDecision(previous:LocalReviewReceipt,form:FormData):Promise<LocalReviewReceipt>{
 const settled=(status:LocalReviewState)=>({status,generation:generation(previous)});
 const raw=values(form,decisionKeys);if(!raw)return settled("invalid");
 const result=await decideLocalDerivedReview(await headers(),raw);
 if(result==="accepted"||result==="declined"||result==="existing"){for(const p of ["/profile-review","/profile","/","/select-university"])revalidatePath(p)}
 return settled(result);
}
