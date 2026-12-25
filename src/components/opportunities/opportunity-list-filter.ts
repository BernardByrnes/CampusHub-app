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
export function deadlineLabel(deadline:Date,timeZone:string){
  return new Intl.DateTimeFormat("en-GB",{
    timeZone,day:"numeric",month:"short",year:"numeric",
    hour:"2-digit",minute:"2-digit",timeZoneName:"short",
  }).format(deadline);
}
