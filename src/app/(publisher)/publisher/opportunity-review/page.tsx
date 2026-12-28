import { Brand } from "@/components/ui/brand";
import type {Metadata} from "next";
import Link from "next/link";
import {headers} from "next/headers";
import {connection} from "next/server";
import {notFound} from "next/navigation";
import {StudentSessionActions} from "@/components/auth/student-session-actions";
import {LocalOpportunityActionForm} from "@/components/opportunities/local-opportunity-action-form";
import {OpportunityQueue} from "@/components/publisher/opportunity-queue";
import {opportunityReviewStateLabel} from "@/components/publisher/opportunity-queue-filter";
import {readLocalOpportunityReview} from "@/server/opportunities/local-opportunity-review";
export const metadata:Metadata={title:"Opportunity review | CampusHub",robots:{index:false,follow:false}};
const labels:Record<string,string>={NOT_RECORDED:"No current assessment recorded",CHECKS_PASSED:"Recorded checks passed — fresh publish check still required",BLOCKED:"Hard safety block",INCOMPLETE:"Evidence incomplete",REVIEW_REQUIRED:"Independent soft review required"};
const reasonLabels:Record<string,string>={DEADLINE_NOT_OPEN:"Deadline is not open",INVALID_APPLICATION_URL:"Destination invalid",PAYMENT_REQUIRED:"Required fee or payment",PROHIBITED_DOMAIN:"Prohibited domain",PROHIBITED_CATEGORY:"Prohibited category",PROHIBITED_BEHAVIOUR:"Prohibited behaviour",CURRENT_VETTING_REQUIRED:"Current assessment missing",PAYMENT_UNCONFIRMED:"Payment requirement unknown",PLATFORM_POLICY_UNCONFIRMED:"Policy evidence unknown",PROVIDER_UNCHECKED:"Provider not checked",CONTACT_UNCHECKED:"Contact not checked",DESTINATION_UNCHECKED:"Destination not checked",AWARDING_BODY_UNCONFIRMED:"Awarding body not confirmed",WEAK_PROVIDER_EVIDENCE:"Weak provider evidence",UNVERIFIABLE_CONTACT:"Contact unverifiable",DOMAIN_MISMATCH:"Destination domain mismatch",REDIRECT:"Redirect"};
export default async function LocalOpportunityReviewPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}){
 await connection();const q=await searchParams;if(q&&Object.keys(q).some(k=>k!=="tenant"))notFound();
 const slug=q?.tenant;if(slug!==undefined&&typeof slug!=="string")notFound();const v=await readLocalOpportunityReview(await headers(),slug);if(!v)notFound();
 return <main className="min-h-screen bg-slate-50 p-3 text-slate-950 sm:p-6"><div className="mx-auto max-w-3xl">
 <header className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4"><div><p className="brand-line"><Brand /></p><p className="text-sm">{v.kind==="publisher"?"Scoped fictional publisher":"Independent fictional administrator"}</p></div><StudentSessionActions/></header>
 <h1 className="text-3xl font-semibold wrap-anywhere">Opportunity review</h1><p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm leading-6">Local invented opportunities and preloaded fictional checks only. Nothing here verifies a real organisation or makes an opportunity risk-free. No external URL checking, contact, payment or real release.</p>
 <OpportunityQueue key={v.tenant+":"+v.kind} mode="review" emptyMessage="No opportunities are available in this fictional review queue." entries={v.items.map(item=>({id:item.id,title:item.title,category:item.state,content:<article className="rounded-xl border border-slate-200 bg-white p-4 min-w-0"><h2 className="text-lg font-semibold wrap-anywhere">{item.title}</h2><p className="mt-2 text-sm font-semibold">Version {item.version} · {opportunityReviewStateLabel(item.state)}</p>
 {item.state==="draft"?<><p className="mt-2 font-semibold">{labels[item.assessment]??"Assessment unavailable"}</p>{item.reasons.length>0&&<ul className="mt-2 list-disc pl-5 text-sm">{item.reasons.map(r=><li key={r}>{reasonLabels[r]??"Current assessment issue"}</li>)}</ul>}{item.override&&<p className="mt-2 text-sm">An independent soft approval was recorded. This does not replace a fresh publish check.</p>}</>:<p className="mt-2 text-sm">{item.state==="published"?"Current publication. Reassessment can withhold visibility if the fictional evidence becomes unsafe or incomplete.":"Not visible to students. Further reviewed action is required; there is no automatic restoration."}</p>}
 {item.operations.length>0&&<div className="mt-3 border-t border-slate-200 pt-3 space-y-3">{item.operations.map(op=><LocalOpportunityActionForm key={item.id+":"+item.version+":"+op} tenant={v.tenant} id={item.id} version={item.version} operation={op}/>)}</div>}</article>}))}/>
 <Link className="mt-4 inline-flex min-h-11 items-center font-semibold underline" href="/select-university">Choose university</Link>
 </div></main>
}
