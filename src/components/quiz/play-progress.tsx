import type {OwnXpSummary} from "@/domain/xp/own-xp-summary";
import {provisionalPlayLevel} from "@/domain/xp/play-level";
const labels={EVENT_RSVP:"Event RSVP",DAILY_QUIZ:"Daily Quiz",CORRECTION:"XP adjustment",REVERSAL:"XP correction"} as const;
export function PlayProgress({summary,readOnlyPreview=false}:{summary:OwnXpSummary;readOnlyPreview?:boolean}){
 const level=provisionalPlayLevel(summary.totalXp);
 const next=level&&level.nextThreshold!==null&&level.remaining!==null?{
  number:level.level+1,
  span:level.nextThreshold-level.currentThreshold,
  earned:level.nextThreshold-level.currentThreshold-level.remaining,
  remaining:level.remaining,
 }:null;
 return <section aria-labelledby="own-xp-heading" className="cp-progress mx-auto w-full min-w-0 max-w-2xl rounded-2xl border border-slate-200 bg-white p-4 text-slate-950 wrap-anywhere sm:p-6">
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div><p className="text-xs font-semibold uppercase tracking-widest text-emerald-800">Only you can see this</p><h2 id="own-xp-heading" className="cp-h2 mt-1 text-2xl font-bold">Your XP &amp; level</h2></div>
   {level&&<p className="rounded-full bg-emerald-100 px-4 py-2 font-bold text-emerald-950">Level {level.level}</p>}
  </div>
  {readOnlyPreview&&<p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">Fictional recorded XP from this isolated test ledger. This preview cannot earn or redeem XP.</p>}
  <dl className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
   <div className="rounded-xl bg-emerald-50 p-4"><dt className="text-sm font-semibold text-emerald-950">Lifetime XP balance</dt><dd className="cp-numbers mt-1 text-3xl font-bold">{summary.totalXp.toLocaleString("en-GB")} XP</dd></div>
   <div className="rounded-xl bg-slate-50 p-4"><dt className="text-sm font-semibold">Today’s XP</dt><dd className="cp-numbers mt-1 text-2xl font-bold">{summary.awardedToday} / {summary.dailyCap}</dd>
    <dd><progress aria-label="XP earned today" value={summary.awardedToday} max={summary.dailyCap} className="mt-3 h-2.5 w-full accent-emerald-700"/>
    <p className="mt-1 text-sm text-slate-700">{summary.remainingToday} XP left today.</p></dd></div>
  </dl>
   {next&&<section aria-labelledby="own-next-level-heading" className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
    <div className="flex min-w-0 flex-wrap items-start justify-between gap-x-4 gap-y-1">
     <h3 id="own-next-level-heading" className="font-semibold">Next preview level</h3>
     <p className="text-sm font-semibold text-emerald-950">{next.remaining} XP to preview Level {next.number}.</p>
    </div>
    <progress aria-label={`XP progress toward preview Level ${next.number}`} aria-describedby="own-next-level-detail" value={next.earned} max={next.span} className="mt-2 h-2.5 w-full accent-emerald-700"/>
    <p id="own-next-level-detail" className="mt-2 text-sm text-slate-700">{next.earned} of {next.span} XP within your current level.</p>
   </section>}
   {level&&<p className="mt-3 text-sm leading-6 text-slate-700">{!next&&"You’ve reached the highest preview level. "}Level thresholds are provisional in this local workspace; no reward or access depends on them.</p>}
  {summary.cappedAwardToday&&<p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-950">An activity exceeded your remaining daily XP. The activity still counts, but no XP was added for that award.</p>}
  <section aria-labelledby="own-achievement-heading" className="mt-6 rounded-xl border border-slate-200 bg-white p-4">
   <h3 id="own-achievement-heading" className="text-lg font-semibold">Your achievements</h3>
   <p className="mt-1 text-sm leading-6 text-slate-700">Private milestones from your current recorded XP at this university. Corrections can change their status.</p>
   <ul className="mt-3 grid gap-3 sm:grid-cols-2">
    {([{name:"Event Explorer",detail:"Earn XP from an eligible Event RSVP.",earned:summary.achievements.eventXp},{name:"Quiz Learner",detail:"Earn XP from the Daily Quiz.",earned:summary.achievements.quizXp}]).map(item=><li key={item.name} className="min-w-0 rounded-xl border border-slate-200 bg-slate-50 p-3">
     <div className="flex min-w-0 flex-wrap items-start gap-2"><span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-100 font-bold text-emerald-950">{item.earned?"✓":"○"}</span><div className="min-w-0"><p className="font-semibold">{item.name}</p><p className={item.earned?"text-sm font-semibold text-emerald-800":"text-sm font-semibold text-slate-700"}>{item.earned?"Earned":"Not yet earned"}</p></div></div>
     <p className="mt-2 text-sm leading-5 text-slate-700">{item.detail}</p>
    </li>)}
   </ul><p className="mt-3 text-xs leading-5 text-slate-600">These do not add XP, unlock access or award a reward.</p>
  </section>
  <h3 className="mt-6 text-lg font-semibold">Recent XP</h3>
  {summary.recent.length===0?<p className="mt-2 text-sm text-slate-700">{readOnlyPreview?"No XP recorded in this fictional preview.":"No XP activity yet. Join in to earn XP."}</p>:<ul className="mt-2 divide-y divide-slate-200">
    {summary.recent.map((item,i)=><li key={i} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
     <div className="min-w-0"><p className="font-medium">{labels[item.action]}</p><p className="mt-1 text-slate-600"><time dateTime={item.tenantDay}>{item.tenantDay}</time>{item.outcome==="CAPPED"?" · Daily cap":""}</p></div>
     <p className="shrink-0 font-semibold">{item.amount>0?"+":""}{item.amount} XP</p>
    </li>)}
   </ul>}
  {summary.hasMore&&<p className="mt-3 text-sm text-slate-600">Showing your 10 most recent XP activities.</p>}
 </section>
}
