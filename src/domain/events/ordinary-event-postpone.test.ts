import {describe,expect,it} from "vitest";
import {parseOrdinaryEventPostponeForm} from "./ordinary-event-postpone";
const id="11111111-1111-4111-8111-111111111111";
function form(overrides:Record<string,string>={}){
 const data=new FormData();
 for(const [name,value] of Object.entries({startsAt:"2026-12-30T10:00",endsAt:"2026-12-30T12:00",reason:"  New venue schedule  ",confirm:"yes",...overrides}))data.append(name,value);
 return data;
}
describe("ordinary confirmed later-date postponement input",()=>{
 it("uses the explicit UTC replacement schedule and required reason",()=>{
  expect(parseOrdinaryEventPostponeForm(id,2,form())).toEqual({eventId:id,expectedVersion:2,startsAt:new Date("2026-12-30T10:00Z"),endsAt:new Date("2026-12-30T12:00Z"),reason:"New venue schedule"});
 });
 it("keeps no end time as null",()=>expect(parseOrdinaryEventPostponeForm(id,2,form({endsAt:""}))?.endsAt).toBeNull());
 it("requires a real date, later end when supplied, reason and explicit confirmation",()=>{
  const invalid:Record<string,string>[]=[{startsAt:"2026-02-31T10:00"},{endsAt:"2026-12-30T09:00"},{reason:" "},{confirm:"no"}];
  for(const overrides of invalid)expect(parseOrdinaryEventPostponeForm(id,2,form(overrides))).toBeNull();
 });
});
