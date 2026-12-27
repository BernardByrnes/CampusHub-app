/** Presentational planning over the already authorized saved rows only. */
type SavedItem=Readonly<{deadline:Date;state:"active"|"expired"}>;
export type SavedOpportunityView="all"|"open"|"expired";
export function savedOpportunityPlan<T extends SavedItem>(items:readonly T[]){
 const open=items.filter(x=>x.state==="active").sort((a,b)=>a.deadline.getTime()-b.deadline.getTime());
 const expired=items.filter(x=>x.state==="expired").sort((a,b)=>b.deadline.getTime()-a.deadline.getTime());
 return {open,expired,next:open[0]??null};
}
export function savedOpportunityItems<T extends SavedItem>(plan:ReturnType<typeof savedOpportunityPlan<T>>,view:SavedOpportunityView):readonly T[]{
 return view==="open"?plan.open:view==="expired"?plan.expired:[...plan.open,...plan.expired];
}
