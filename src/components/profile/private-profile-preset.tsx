"use client";

import {useCallback,useState,useSyncExternalStore} from "react";
import {DEFAULT_PROFILE_PRESET,PROFILE_ACCENTS,PROFILE_AVATARS,parseProfilePreset,type ProfilePreset} from "@/domain/membership/profile-preset";

const avatars={
  book:{label:"Book",path:"M3 5h8v15H5a2 2 0 0 1-2-2V5Zm10 0h8v13a2 2 0 0 1-2 2h-6m-2-15h2"},
  spark:{label:"Spark",path:"M12 2 14.5 9.5 22 12 14.5 14.5 12 22 9.5 14.5 2 12 9.5 9.5 12 2Z"},
  leaf:{label:"Leaf",path:"M20 4c-11 0-15 4-15 10a6 6 0 0 0 6 6c6 0 9-6 9-16ZM3 21 16 8"},
  compass:{label:"Compass",path:"M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM15 8l-2 5-5 3 2-5 5-3Z"},
} as const;
const accents={
  campus:{label:"Campus blue",className:"bg-indigo-100 text-indigo-950 border-indigo-400"},
  forest:{label:"Forest green",className:"bg-emerald-100 text-emerald-950 border-emerald-400"},
  plum:{label:"Plum",className:"bg-violet-100 text-violet-950 border-violet-400"},
  amber:{label:"Warm amber",className:"bg-amber-100 text-amber-950 border-amber-400"},
} as const;
const changeEvent="campushub:private-profile-preset";
const serverSnapshot=()=>"";
function subscribe(notify:()=>void){window.addEventListener(changeEvent,notify);return()=>window.removeEventListener(changeEvent,notify);}
function Avatar({name}:{name:ProfilePreset["avatar"]}){return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-7 shrink-0" aria-hidden="true"><path d={avatars[name].path}/></svg>}

export function PrivateProfilePreset({scope}:{scope:string}){
  // The opaque server-generated presentation namespace is not an authority
  // token. No raw membership, account or session ID or credential is stored.
  const key="campushub:profile-preset:v1:"+scope;
  const read=useCallback(()=>{try{return window.sessionStorage.getItem(key)??""}catch{return ""}},[key]);
  const snapshot=useSyncExternalStore(subscribe,read,serverSnapshot);
  const [previewOnly,setPreviewOnly]=useState<ProfilePreset|null>(null),[notice,setNotice]=useState("");
  const preset=previewOnly??parseProfilePreset(snapshot);
  function choose(next:ProfilePreset,reset=false){
    try{
      if(reset)window.sessionStorage.removeItem(key);else window.sessionStorage.setItem(key,JSON.stringify(next));
      setPreviewOnly(null);window.dispatchEvent(new Event(changeEvent));
      setNotice(reset?"Appearance reset for this signed-in tab.":"Appearance saved for this signed-in tab.");
    }catch{
      setPreviewOnly(next);
      setNotice("Preview changed, but browser storage is unavailable. Your choice will not be remembered.");
    }
  }
  return <section aria-labelledby="profile-preset-heading" className="mt-6 min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
    <h2 id="profile-preset-heading" className="text-xl font-semibold">Make it yours</h2>
    <p className="mt-2 text-sm leading-6 text-slate-700">Choose a built-in avatar and a personal accent. They are private to this signed-in browser tab at your university, not an account or university theme change. They reset on a new sign-in and never affect your access or XP.</p>
    <div aria-label="Your personal appearance" data-profile-preset-preview className={"mt-4 flex min-w-0 flex-wrap items-center gap-3 rounded-xl border p-4 "+accents[preset.accent].className}>
      <span className="grid size-12 shrink-0 place-items-center rounded-full border border-current"><Avatar name={preset.avatar}/></span>
      <div className="min-w-0"><p className="font-semibold">Your profile avatar</p><p className="mt-1 text-sm wrap-anywhere">{avatars[preset.avatar].label} avatar · {accents[preset.accent].label}</p></div>
    </div>
    <fieldset className="mt-5 min-w-0">
      <legend className="font-semibold">Avatar</legend>
      <div className="mt-2 grid min-w-0 gap-2 sm:grid-cols-2">
        {PROFILE_AVATARS.map(avatar=><label key={avatar} className="flex min-h-11 min-w-0 cursor-pointer flex-wrap items-center gap-3 rounded-lg border border-slate-300 p-3 text-sm font-medium wrap-anywhere">
          <input type="radio" name="private-avatar" value={avatar} checked={preset.avatar===avatar} onChange={()=>choose({...preset,avatar})} className="size-5 shrink-0 accent-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2"/><Avatar name={avatar}/><span className="min-w-0 flex-1 basis-20 wrap-anywhere">{avatars[avatar].label}</span>
        </label>)}
      </div>
    </fieldset>
    <fieldset className="mt-5 min-w-0">
      <legend className="font-semibold">Personal accent</legend>
      <div className="mt-2 grid min-w-0 gap-2 sm:grid-cols-2">
        {PROFILE_ACCENTS.map(accent=><label key={accent} className="flex min-h-11 min-w-0 cursor-pointer flex-wrap items-center gap-3 rounded-lg border border-slate-300 p-3 text-sm font-medium wrap-anywhere">
          <input type="radio" name="private-accent" value={accent} checked={preset.accent===accent} onChange={()=>choose({...preset,accent})} className="size-5 shrink-0 accent-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2"/><span aria-hidden="true" className={"size-6 shrink-0 rounded-full border-2 "+accents[accent].className}/><span className="min-w-0 flex-1 basis-20 wrap-anywhere">{accents[accent].label}</span>
        </label>)}
      </div>
    </fieldset>
    <button type="button" onClick={()=>choose(DEFAULT_PROFILE_PRESET,true)} className="mt-4 inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4">Reset appearance</button>
    <p role="status" className="mt-2 text-sm text-slate-700">{notice}</p>
  </section>;
}
