"use server";
import {headers} from "next/headers";
import {revalidatePath} from "next/cache";
import {applyLocalTenantSetup} from "./local-tenant-setup";
type Outcome=Awaited<ReturnType<typeof applyLocalTenantSetup>>;
export type TenantSetupReceipt={status:"idle"|Outcome;generation:number};
export async function applyLocalTenantSetupAction(previous:TenantSetupReceipt,data:FormData):Promise<TenantSetupReceipt>{
 const generation=Number.isSafeInteger(previous?.generation)&&previous.generation>=0&&previous.generation<Number.MAX_SAFE_INTEGER?previous.generation+1:1;
 const operation=data.get("operation"),keys=["tenant","operation","version","confirmation",...(operation==="catalogue"?["faculty","programme","minimumYear","maximumYear"]:["name","timezone","campus"])];
 if(keys.some(k=>data.getAll(k).length!==1)||[...data.keys()].some(k=>!keys.includes(k)&&!k.startsWith("$ACTION_")))return {status:"invalid",generation};
 const status=await applyLocalTenantSetup(await headers(),Object.fromEntries(keys.map(k=>[k,data.get(k)])));
 if(status==="created"||status==="saved")revalidatePath("/tenant-setup");
 return {status,generation};
}
