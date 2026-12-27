"use server";
import {headers} from "next/headers";
import {revalidatePath} from "next/cache";
import {applyLocalGovernance} from "./local-governance";
import type {GovernanceOutcome} from "@/domain/governance/local-governance";
export async function localGovernanceAction(_previous:"idle"|GovernanceOutcome,data:FormData):Promise<GovernanceOutcome>{
 const op=data.get("operation"),tenant=data.get("tenant");
 const keys=op==="prepare"?["operation","tenant","command","version"]:op==="apply"?["operation","tenant","intent","confirm"]:op==="cancel"?["operation","tenant","intent"]:[];
 if(!keys.length||keys.some(k=>data.getAll(k).length!==1)||[...data.keys()].some(k=>!keys.includes(k)&&!k.startsWith("$ACTION_")))return "invalid";
 const input=op==="prepare"?{operation:op,tenant,command:data.get("command"),version:/^[1-9][0-9]{0,9}$/.test(String(data.get("version")))?Number(data.get("version")):null}:op==="apply"?{operation:op,tenant,intent:data.get("intent"),confirm:data.get("confirm")==="yes"}:{operation:op,tenant,intent:data.get("intent")};
 const result=await applyLocalGovernance(await headers(),input);
 if(result==="prepared"||result==="applied"||result==="cancelled"||result==="existing")revalidatePath("/university-admin");
 return result;
}
