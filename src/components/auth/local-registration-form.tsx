"use client";
import {useEffect,useId,useRef,useState,type FormEvent} from "react";
export function LocalRegistrationForm({mode,choices}:{mode:"signup"|"verify_request"|"reset_request"|"verify"|"reset";choices:readonly {slug:string;label:string}[]}){
 const [pending,setPending]=useState(false),[status,setStatus]=useState("");
 const id=useId(),resultRef=useRef<HTMLParagraphElement>(null);
 useEffect(()=>{if(!pending&&status)resultRef.current?.focus()},[pending,status]);
 const credential=mode==="signup"||mode==="reset",recipient=mode==="signup"||mode==="verify_request"||mode==="reset_request",confirm=mode==="verify"||mode==="reset";
 async function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault();if(pending)return;const form=e.currentTarget,values=new FormData(form);
  setPending(true);setStatus("");const payload:Record<string,unknown>={operation:mode};
  for(const key of ["tenant","email","password","token"])if(values.has(key))payload[key]=values.get(key);
  try{
   const r=await fetch("/api/local/registration",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),credentials:"same-origin",cache:"no-store"});
   const body:unknown=await r.json(),s=body&&typeof body==="object"&&"status" in body?body.status:null;
   if(s==="requested"&&r.ok){setStatus("If this fictional address is eligible, check the owned test mailbox for the next step.");form.reset()}
   else if(s==="verified"&&r.ok){setStatus("Email verified. You can sign in now. University membership is still unverified.");form.reset()}
   else if(s==="reset"&&r.ok){setStatus("Password reset. Sign in again. Existing sessions have been invalidated.");form.reset()}
   else setStatus(s==="invalid"?"The details or code could not be accepted.":"This local registration request is unavailable.");
  }catch{setStatus("This local registration request is unavailable.")}finally{setPending(false)}
 }
 const label={signup:"Create account",verify_request:"Request verification code",reset_request:"Request reset code",verify:"Verify email",reset:"Set new password"}[mode];
 const field="min-h-12 w-full min-w-0 rounded-lg border border-slate-500 bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2";
 return <form method="post" onSubmit={submit} className="mt-6 grid gap-4">
 {recipient&&<div className="grid gap-2"><label htmlFor={id+"-email"} className="font-medium">Fictional email</label><input id={id+"-email"} type="email" name="email" autoComplete="username" maxLength={128} required className={field} aria-describedby={mode==="signup"?id+"-email-help":undefined}/>{mode==="signup"&&<p id={id+"-email-help"} className="text-sm text-slate-700">We use this to confirm your account and help you recover it. Confirming email is not proof of student membership.</p>}</div>}
 {mode==="signup"&&<div className="grid gap-2"><label htmlFor={id+"-university"} className="font-medium">University</label><select id={id+"-university"} name="tenant" defaultValue="" required className={field} aria-describedby={id+"-university-help"}><option value="" disabled>Choose your university</option>{choices.map(c=><option key={c.slug} value={c.slug}>{c.label}</option>)}</select><p id={id+"-university-help"} className="text-sm text-slate-700">Choose the university where you want to join campus life. This takes you to its public information; private student access requires a separate membership review.</p></div>}
 {credential&&<div className="grid gap-2"><label htmlFor={id+"-password"} className="font-medium">New password</label><input id={id+"-password"} type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} required className={field} aria-describedby={id+"-password-help"}/><p id={id+"-password-help"} className="text-sm text-slate-700">Use at least 12 characters.</p></div>}
 {confirm&&<label className="grid gap-2 font-medium">Private mailbox code<input name="token" type="password" autoComplete="off" maxLength={64} minLength={64} pattern="[a-f0-9]{64}" required className={field}/></label>}
 <button type="submit" disabled={pending} className="min-h-12 rounded-lg bg-slate-950 px-4 py-3 font-semibold text-white disabled:opacity-60">{pending?"Working…":label}</button>
 <p ref={resultRef} tabIndex={-1} role="status" className="text-sm font-medium leading-6 wrap-anywhere focus:outline-2 focus:outline-offset-2">{status}</p>
 </form>
}
