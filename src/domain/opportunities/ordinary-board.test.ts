import {describe,expect,it} from "vitest";
import {parseOrdinaryOpportunityBoardForm} from "./ordinary-board";
const id="11111111-1111-4111-8111-111111111111";
function form(entries:readonly (readonly [string,string])[]){const result=new FormData();for(const [k,v] of entries)result.append(k,v);return result;}
describe("ordinary Opportunity private filter form",()=>{
  it("normalizes composed Unicode and keeps literal terms, type and a single authorized anchor hint",()=>{
    expect(parseOrdinaryOpportunityBoardForm(form([["type","graduate_role"],["keyword","  CAFE\u0301  50%_ "],["direction","previous"],["anchor",id]]))).toEqual({type:"graduate_role",keyword:"caf\u00e9 50%_",afterId:null,beforeId:id});
    expect(parseOrdinaryOpportunityBoardForm(form([["type",""],["keyword","   "]]))).toEqual({type:null,keyword:"",afterId:null,beforeId:null});
  });
  it.each([
    [["type","fake"],["keyword","x"]],
    [["type",""],["keyword","x"],["keyword","y"]],
    [["type",""],["keyword","one two three four five six seven eight nine"]],
    [["type",""],["keyword","x"],["tenant","foreign"]],
    [["type",""],["keyword","x"],["direction","next"]],
    [["type",""],["keyword","x"],["anchor",id]],
    [["type",""],["keyword","x"],["direction","previous"],["anchor","invalid"]],
    [["type",""],["keyword","x"],["direction","previous"],["anchor",id],["direction","next"]],
  ].map(entries=>({entries})))("rejects malformed/ambiguous form $entries",({entries})=>{expect(parseOrdinaryOpportunityBoardForm(form(entries.map(([k,v])=>[k,v] as const)))).toBeNull()});
  it("rejects non FormData and accepts only React action metadata besides exact fields",()=>{
    expect(parseOrdinaryOpportunityBoardForm({} as FormData)).toBeNull();
    expect(parseOrdinaryOpportunityBoardForm(form([["type",""],["keyword",""],["$ACTION_ID_test",""]]))).not.toBeNull();
  });
});
