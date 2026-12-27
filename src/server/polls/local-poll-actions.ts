"use server";
import {headers} from "next/headers";
import {revalidatePath} from "next/cache";
import {applyLocalPoll} from "./local-poll";
type Outcome=Awaited<ReturnType<typeof applyLocalPoll>>;
export type LocalPollReceipt={status:"idle"|Outcome;generation:number};
export async function applyLocalPollAction(previous:LocalPollReceipt,data:FormData):Promise<LocalPollReceipt>{
 const generation=Number.isSafeInteger(previous?.generation)&&previous.generation>=0&&previous.generation<Number.MAX_SAFE_INTEGER?previous.generation+1:1;
 const operation=data.get("operation"),keys=["tenant","operation","confirmation",...(operation==="create"?[]:["id","version"]),...(operation==="vote"?["choice"]:[]),...(operation==="create"||operation==="edit"?["question","option0","option1","option2","option3"]:[])];
 if(keys.some(k=>data.getAll(k).length!==1)||[...data.keys()].some(k=>!keys.includes(k)&&!k.startsWith("$ACTION_")))return {status:"invalid",generation};
 const raw=Object.fromEntries(keys.filter(k=>!k.startsWith("option")).map(k=>[k,data.get(k)]));
 if(operation==="create"||operation==="edit"){
  const options=[0,1,2,3].map(i=>data.get("option"+i));if(options.some(x=>typeof x!=="string")||!options[0]||!options[1]||(!options[2]&&options[3]))return {status:"invalid",generation};
  Object.assign(raw,{options:options.filter(x=>x!=="")});
 }
 const status=await applyLocalPoll(await headers(),raw);
 if(["created","edited","opened","closed","voted","existing"].includes(status))revalidatePath("/polls");
 return {status,generation};
}
