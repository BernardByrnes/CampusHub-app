import type { ReactNode } from "react";

type MastKind = "opportunities" | "inbox" | "profile" | "polls" | "sports";

/** A single short screen title. Reading pages instead use a sentence-case cp-h1. */
export function PageMast({kind,children,id}:Readonly<{id?:string; kind:MastKind; children:ReactNode}>) {
  return <div data-mast={kind} className={"cp-mast"+(kind==="opportunities"?" learner-opportunity-hero":"")}>
    <h1 id={id} className="cp-display">{children}</h1>
    <span className="cp-sticker" aria-hidden="true"/>
  </div>;
}

export function SectionTitle({id,children,action}:Readonly<{id:string; children:ReactNode; action?:ReactNode}>) {
  return <div className="cp-section-title"><h2 className="cp-h2" id={id}>{children}</h2>{action}</div>;
}

export function StudentShell({children,className="",width="wide"}:Readonly<{children:ReactNode; className?:string; width?:"wide"|"reader"}>) {
  return <main className={className+" cp-student-shell min-h-screen bg-slate-50 px-4 py-6 text-slate-950 sm:px-6 sm:py-10"}>
    <div className="learner-surface-inner" data-measure={width}>{children}</div>
  </main>;
}
