import {isUuid} from "@/domain/identifiers/uuid";
import {parseOpportunityBoardFilter} from "./opportunity-search";
import type {OpportunityType} from "./opportunity-vocabulary";

export type OrdinaryBoardFilters = Readonly<{
  type: OpportunityType|null; keyword:string; afterId:string|null; beforeId:string|null;
}>;

/** Private native POST form. Never accept identity, audience, deadline, raw SQL cursor or extra fields. */
export function parseOrdinaryOpportunityBoardForm(form: FormData):OrdinaryBoardFilters|null {
  if(!(form instanceof FormData))return null;
  const fields=["type","keyword","direction","anchor"];
  if([...form.keys()].some(key=>!key.startsWith("$ACTION_")&&!fields.includes(key))||fields.some(k=>form.getAll(k).length>1))return null;
  const type=form.get("type"), keyword=form.get("keyword"), direction=form.get("direction"), anchor=form.get("anchor");
  if(typeof keyword!=="string"||typeof type!=="string")return null;
  const board=parseOpportunityBoardFilter(type===""?null:type,keyword);
  if(!board)return null;
  const normalized=board.terms.join(" ");
  if(direction===null&&anchor===null)return {type:board.type,keyword:normalized,afterId:null,beforeId:null};
  if((direction!=="next"&&direction!=="previous")||!isUuid(anchor))return null;
  return {type:board.type,keyword:normalized,afterId:direction==="next"?anchor.toLowerCase():null,beforeId:direction==="previous"?anchor.toLowerCase():null};
}
