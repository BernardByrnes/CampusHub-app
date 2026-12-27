"use server";
import {headers} from "next/headers";
import {revalidatePath} from "next/cache";
import {changeLocalCatalogue} from "./local-catalogue-settings";
export type CatalogueReceipt=Readonly<{status:"idle"|"saved"|"no_change"|"duplicate"|"blocked"|"stale"|"invalid"|"unavailable"|"failed";generation:number}>;
export async function submitLocalCatalogueChange(previous:CatalogueReceipt,form:FormData):Promise<CatalogueReceipt>{
 const generation=Number.isSafeInteger(previous?.generation)&&previous.generation>=0&&previous.generation<1_000_000_000?previous.generation+1:1;
 const keys=["tenant","operation","resourceId","facultyId","version","label","schedule","confirm"];
 if([...form.keys()].some(k=>!keys.includes(k)&&!k.startsWith("$ACTION_"))||keys.some(k=>form.getAll(k).length!==1))return {status:"invalid",generation};
 const status=await changeLocalCatalogue(await headers(),Object.fromEntries(keys.map(k=>[k,form.get(k)])));
 if(status==="saved")for(const p of ["/academic-catalogue","/membership-request","/select-university"])revalidatePath(p);
 return {status,generation};
}
