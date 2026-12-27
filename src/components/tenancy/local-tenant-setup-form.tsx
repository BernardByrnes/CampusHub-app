"use client";
import {useActionState,useId} from "react";
import {applyLocalTenantSetupAction,type TenantSetupReceipt} from "@/server/tenancy/local-tenant-setup-actions";
const initial:TenantSetupReceipt={status:"idle",generation:0};
const messages:Record<TenantSetupReceipt["status"],string>={idle:"",created:"Fictional university created, still suspended.",saved:"Fictional settings saved.",unchanged:"No changes were required.",stale:"Settings changed. Refresh before trying again.",invalid:"Check the fields and confirmation.",unavailable:"This action is unavailable.",failed:"The action did not complete."};
const input="min-h-11 w-full min-w-0 rounded border border-slate-400 px-2";
export function LocalTenantSetupForm({tenant,version,operation,fields}:{tenant:string;version:number;operation:"create"|"settings"|"catalogue";fields:{name:string|null;timezone:string|null;campus:string|null;faculty:string|null;programme:string|null;minimumYear:number|null;maximumYear:number|null}}){
 const [receipt,action,pending]=useActionState(applyLocalTenantSetupAction,initial),id=useId(),catalogue=operation==="catalogue";
 return <form action={action} className="grid min-w-0 gap-3">
 <input type="hidden" name="tenant" value={tenant}/><input type="hidden" name="operation" value={operation}/><input type="hidden" name="version" value={version}/>
 {catalogue?<><label htmlFor={id+"f"} className="font-medium">Faculty name</label><input id={id+"f"} name="faculty" required maxLength={100} defaultValue={fields.faculty??""} className={input}/>
 <label htmlFor={id+"p"} className="font-medium">Programme name</label><input id={id+"p"} name="programme" required maxLength={100} defaultValue={fields.programme??""} className={input}/>
 <div className="grid gap-3 sm:grid-cols-2"><div><label htmlFor={id+"min"} className="block font-medium">Minimum academic year</label><select id={id+"min"} name="minimumYear" defaultValue={fields.minimumYear??1} className={input}>{[1,2,3,4,5,6,7,8].map(n=><option key={n}>{n}</option>)}</select></div><div><label htmlFor={id+"max"} className="block font-medium">Maximum academic year</label><select id={id+"max"} name="maximumYear" defaultValue={fields.maximumYear??6} className={input}>{[1,2,3,4,5,6,7,8].map(n=><option key={n}>{n}</option>)}</select></div></div></>:<>
 <label htmlFor={id+"n"} className="font-medium">Fictional university name</label><input id={id+"n"} name="name" required maxLength={120} defaultValue={fields.name??"Fictional "} className={input}/>
 <label htmlFor={id+"t"} className="font-medium">University timezone</label><select id={id+"t"} name="timezone" defaultValue={fields.timezone??"Africa/Kampala"} className={input}><option value="Africa/Kampala">Africa/Kampala</option><option value="Africa/Kigali">Africa/Kigali</option></select>
 <label htmlFor={id+"c"} className="font-medium">First campus name</label><input id={id+"c"} name="campus" required maxLength={100} defaultValue={fields.campus??""} className={input}/></>}
 <label className="flex min-h-11 items-start gap-2 text-sm"><input type="checkbox" name="confirmation" value="yes" required className="mt-1"/><span>I confirm this fictional setup. This does not activate the university.</span></label>
 <button type="submit" disabled={pending} className="min-h-11 rounded bg-slate-950 px-3 py-2 font-semibold text-white disabled:opacity-60">{pending?"Working…":operation==="create"?"Create suspended university":catalogue?"Save first academic catalogue":"Save campus settings"}</button>
 <p role="status" className="text-sm font-medium">{messages[receipt.status]}</p>
 </form>
}
