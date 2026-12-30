import { isUuid } from "@/domain/identifiers/uuid";
import { OPPORTUNITY_TYPES, type OpportunityType } from "@/domain/opportunities/opportunity-vocabulary";

export const opportunityLabels: Record<OpportunityType,string> = {
  internship:"Internship", scholarship:"Scholarship", fellowship:"Fellowship",
  graduate_role:"Graduate role", competition:"Competition", hackathon:"Hackathon",
  volunteering:"Volunteering", campus_role:"Campus role",
};

/** Filters only the already authorized, bounded loaded list; no new query or scope. */
export function opportunitiesOfType<T extends Readonly<{type:OpportunityType}>>(items:readonly T[],type:string):readonly T[]{
  if(type==="all"||!OPPORTUNITY_TYPES.some(value=>value===type))return items;
  return items.filter(item=>item.type===type);
}
export const OPPORTUNITY_KEYWORD_LIMIT = 80;

export function normalizeOpportunityKeyword(value: string): string {
  return value.slice(0, OPPORTUNITY_KEYWORD_LIMIT).trim().normalize("NFC");
}

/** Search title and provider only, without reranking or requesting additional records. */
export function opportunitiesMatchingKeyword<T extends Readonly<{title: string; providerName: string}>>(
  items: readonly T[], keyword: string,
): readonly T[] {
  const normalized = normalizeOpportunityKeyword(keyword).toLowerCase();
  if (!normalized) return items;
  const terms = normalized.split(/\s+/u);
  return items.filter(item => {
    const title = item.title.normalize("NFC").toLowerCase();
    const provider = item.providerName.normalize("NFC").toLowerCase();
    return terms.every(term => title.includes(term) || provider.includes(term));
  });
}

export function deadlineLabel(deadline:Date,timeZone:string){
  return new Intl.DateTimeFormat("en-GB",{
    timeZone,day:"numeric",month:"short",year:"numeric",
    hour:"2-digit",minute:"2-digit",timeZoneName:"short",
  }).format(deadline);
}

export function opportunityListHref(tenantSlug:string,type?:unknown,after?:unknown,before?:unknown):string{
  const params=new URLSearchParams({tenant:tenantSlug});
  if(typeof type==="string"&&OPPORTUNITY_TYPES.some(value=>value===type))params.set("type",type);
  if(isUuid(after)&&!isUuid(before))params.set("after",after.toLowerCase());
  if(isUuid(before)&&!isUuid(after))params.set("before",before.toLowerCase());
  return "/opportunities?"+params.toString();
}
