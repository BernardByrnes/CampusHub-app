"use client";
import {useSyncExternalStore} from "react";
import {SignInForm} from "./sign-in-form";
const subscribe=()=>()=>{};
const clientSnapshot=()=>true,serverSnapshot=()=>false;
/** In the exact fictional registration exercise, no credential form is
 * rendered in the server snapshot. React may mount it only on the client.
 */
export function LocalRegistrationSignIn(){
 const ready=useSyncExternalStore(subscribe,clientSnapshot,serverSnapshot);
 if(ready)return <SignInForm/>;
 return <div aria-busy="true"><p role="status" className="text-sm text-slate-700">Preparing sign-in…</p><noscript><p className="text-sm">Enable JavaScript to sign in. The sign-in form will not accept credentials until it is ready.</p></noscript></div>;
}
