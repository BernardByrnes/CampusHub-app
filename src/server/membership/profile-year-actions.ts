"use server";
import {headers} from "next/headers";
import {revalidatePath} from "next/cache";
import {correctLocalOwnProfileYear} from "./local-profile-year-correction";
export type ProfileYearState="idle"|"invalid"|"unavailable"|"stale"|"unchanged"|"failed"|{status:"saved";version:string;value:number|null};
export async function correctProfileYearAction(_previous:ProfileYearState,form:FormData):Promise<ProfileYearState>{
 for(const key of form.keys())if(key!=="tenant"&&key!=="version"&&key!=="year"&&!key.startsWith("$ACTION_"))return "invalid";
 if(["tenant","version","year"].some(key=>form.getAll(key).length!==1))return "invalid";
 const result=await correctLocalOwnProfileYear(await headers(),{tenant:form.get("tenant"),version:form.get("version"),year:form.get("year")});
 if(typeof result==="object"&&result.status==="saved")revalidatePath("/profile");
 return result;
}
