"use server";
import {headers} from "next/headers";
import {revalidatePath} from "next/cache";
import {applyLocalOpportunityReview} from "./local-opportunity-review";
import type {LocalOpportunityOutcome} from "@/domain/opportunities/local-opportunity-workflow";
export type LocalOpportunityReceipt=Readonly<{status:"idle"|LocalOpportunityOutcome;generation:number}>;
export async function localOpportunityReviewAction(previous:LocalOpportunityReceipt,form:FormData):Promise<LocalOpportunityReceipt>{
 const generation=Number.isSafeInteger(previous?.generation)&&previous.generation>=0&&previous.generation<1_000_000_000?previous.generation+1:1;
 const settled=(status:LocalOpportunityOutcome):LocalOpportunityReceipt=>({status,generation});
 const operation=form.get("operation"),keys=operation==="soft_override"?["operation","tenant","id","version","confirm","reason"]:["operation","tenant","id","version","confirm"];
 if(keys.some(k=>form.getAll(k).length!==1)||[...form.keys()].some(k=>!keys.includes(k)&&!k.startsWith("$ACTION_")))return settled("invalid");
 const version=form.get("version"),input={operation,tenant:form.get("tenant"),id:form.get("id"),version:typeof version==="string"&&/^[1-9][0-9]{0,9}$/.test(version)?Number(version):null,confirm:form.get("confirm")==="yes",...(operation==="soft_override"?{reason:form.get("reason")}:{})};
 const result=await applyLocalOpportunityReview(await headers(),input);
 if(["recorded","approved","published","held","unchanged","existing"].includes(result))revalidatePath("/publisher/opportunity-review");
 return settled(result);
}
