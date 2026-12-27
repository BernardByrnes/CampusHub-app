import "server-only";
/** Deny malformed/disabled config too when an exact disposable claim or bulk-claim database remains selected. */
export function localRosterClaimConfigured(env:Readonly<Record<string,string|undefined>>=process.env){
 try{return /^\/campushub_local_roster_(?:claim|bulk)_[a-f0-9]{16}_auth_test$/.test(new URL(env.DATABASE_URL??"").pathname)}catch{return false}
}
