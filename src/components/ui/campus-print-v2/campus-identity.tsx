/** Original decorative crests for the two named demo institutions, not authority or real logos. */
export type DemoCrest = "kivara" | "maruvo";
export function demoCrestForLabel(label: string): DemoCrest | undefined {
  return label === "Kivara University" ? "kivara" : label === "Maruvo University" ? "maruvo" : undefined;
}
function Crest({kind}: {kind: DemoCrest}) {
  return <svg aria-hidden="true" className="cp-university-crest" data-crest={kind} viewBox="0 0 64 68" fill="none">
    <path d="M32 3 59 12v22c0 14-11 24-27 31C16 58 5 48 5 34V12Z" fill={kind==="kivara"?"#263d9c":"#36445d"} stroke="#e9c65a" strokeWidth="3"/>
    {kind==="kivara" ? <>
      <path d="M32 19c-7-8-20 0-16 7-9 2-6 12 4 12h24c10 0 13-10 4-12 4-7-9-15-16-7Z" fill="#f6dd87"/>
      <path d="M32 28v17m-15-2q7-3 15 3 8-6 15-3v10q-8-3-15 3-7-6-15-3Z" fill="#fff" stroke="#263d9c" strokeWidth="2.5" strokeLinejoin="round"/>
    </> : <>
      <path d="m32 12 3.5 10L46 25l-10.5 3.5L32 39l-3.5-10.5L18 25l10.5-3Z" fill="#f6dd87"/>
      <path d="M15 42q8-8 17 0t17 0M15 50q8-8 17 0t17 0" stroke="#fff" strokeWidth="3.5" strokeLinecap="round"/>
    </>}
  </svg>;
}
export function CampusIdentity({label,className=""}:{label:string;className?:string}){
  const crest=demoCrestForLabel(label);
  if(!crest) return <>{label}</>;
  return <span className={"cp-university-identity "+className}>
    <Crest kind={crest}/><span className="cp-university-name">{label}</span>
  </span>;
}
