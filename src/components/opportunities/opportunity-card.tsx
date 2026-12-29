import Link from "next/link";
import { Icon } from "../ui/icon";
import { CampusCard } from "../ui/campus-controls";
import type { OpportunityCollectionItem } from "@/application/opportunities/read-opportunity";
import { opportunityLabels, deadlineLabel } from "./opportunity-list-filter";

/** Keep the full destination and cursor with the caller. The tile never infers eligibility. */
export function OpportunityCard({item,tenantTimezone,href,hosted}:Readonly<{
  item:OpportunityCollectionItem; tenantTimezone:string; href:string; hosted:boolean;
}>) {
  return <CampusCard as="li" variant="list" data-offer={item.type} className="learner-opportunity-card">
        <p className="learner-opportunity-type cp-caption"><span>{opportunityLabels[item.type]}</span></p>
        <h2 className="cp-h3 mt-2 font-semibold wrap-anywhere"><Link className="learner-opportunity-card-link" prefetch={hosted ? false : undefined}
          href={href}><span>{item.title}</span><Icon name="arrow"/></Link></h2>
        <p className="learner-opportunity-provider cp-body text-slate-700 wrap-anywhere">{item.providerName}</p>
        <p className="learner-opportunity-deadline cp-caption"><Icon name="events"/><span>Deadline: <time dateTime={item.deadline.toISOString()}>{deadlineLabel(item.deadline, tenantTimezone)}</time></span></p>
      </CampusCard>;
}
