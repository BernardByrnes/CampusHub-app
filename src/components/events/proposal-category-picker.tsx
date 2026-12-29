"use client";

import { useId } from "react";
import { EVENT_CATEGORIES, type EventCategory } from "@/domain/events/student-event-proposal";
import { CampusInput, CampusLabel } from "@/components/ui/campus-controls";
import { categories, CategoryArt, Mark, type Category } from "@/components/ui/campus-print-v2/static";

export type ProposalCategorySelection = Readonly<{id: EventCategory | null; custom: string}>;

// The artwork key is presentation-only. The existing native form and its
// server parser continue to receive the canonical EventCategory (arts).
const artKey: Record<EventCategory, Category> = {
  pageants: "pageants", arts: "music", culture: "culture", clubs: "clubs",
  careers: "careers", sports: "sports", other: "other",
};
const proposalCategories = Object.keys(EVENT_CATEGORIES) as EventCategory[];

export function ProposalCategoryPicker({value,onChange,disabled=false}: {
  value:ProposalCategorySelection;
  onChange:(next:ProposalCategorySelection)=>void;
  disabled?:boolean;
}) {
  const customId=useId()+"-custom-category";
  return <fieldset className="cp-picker" disabled={disabled}>
    <legend className="cp-body">Event category</legend>
    <div className="cp-options">
      {proposalCategories.map(id=><label key={id} className="cp-choice cp-label" data-kind={artKey[id]}>
        <input type="radio" name="category" value={id} required checked={id===value.id}
          onChange={()=>onChange({id,custom:""})}/>
        <CategoryArt id={artKey[id]}/>
        <span className="cp-choice-name">{categories[artKey[id]]}</span>
        <span aria-hidden="true" className="cp-indicator"><Mark name="check"/></span>
      </label>)}
    </div>
    {value.id==="other" ? <div className="cp-custom">
      <CampusLabel className="cp-label" htmlFor={customId}>Custom category</CampusLabel>
      <CampusInput id={customId} name="customCategory" className="cp-input"
        value={value.custom} maxLength={48} required readOnly={disabled}
        placeholder="e.g. Community service"
        onChange={e=>onChange({id:"other",custom:e.currentTarget.value})}/>
    </div> : <input type="hidden" name="customCategory" value=""/>}
  </fieldset>;
}
