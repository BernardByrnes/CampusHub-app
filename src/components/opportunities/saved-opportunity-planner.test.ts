import { describe, expect, it } from "vitest";
import { savedOpportunityPlan, savedOpportunityItems, savedOpportunityControlIsReady } from "./saved-opportunity-planner";

const item=(id:string,d:number,state:"active"|"expired")=>({id,deadline:new Date(d),state});
const late=item("late",400,"active"),soon=item("soon",100,"active"),closed=item("closed",50,"expired"),old=item("old",20,"expired");
describe("private loaded saved-opportunity application planner",()=>{
 it("puts active opportunities in earliest deadline order and preserves expired records in their own recent order",()=>{
  const input=[late,old,closed,soon];const plan=savedOpportunityPlan(input);
  expect(plan.open).toEqual([soon,late]);expect(plan.expired).toEqual([closed,old]);expect(plan.next).toBe(soon);
  expect(input).toEqual([late,old,closed,soon]);expect(savedOpportunityItems(plan,"all")).toEqual([soon,late,closed,old]);
 });
 it("uses only the canonical existing active/expired state and never infers eligibility from a client clock",()=>{
  const pastButAdmitted=item("serverActive",10,"active"),expiredButFuture=item("serverExpired",800,"expired");
  const plan=savedOpportunityPlan([expiredButFuture,pastButAdmitted]);
  expect(savedOpportunityItems(plan,"open")).toEqual([pastButAdmitted]);expect(savedOpportunityItems(plan,"expired")).toEqual([expiredButFuture]);
 });
 it("keeps equal deadline order stable, proper next item after removal and distinct empty views",()=>{
  const equal=item("equal",100,"active");
  expect(savedOpportunityPlan([equal,soon]).open).toEqual([equal,soon]);
  const after=savedOpportunityPlan([late,closed]);expect(after.next).toBe(late);
  const onlyClosed=savedOpportunityPlan([closed]);expect(onlyClosed.next).toBeNull();expect(savedOpportunityItems(onlyClosed,"open")).toEqual([]);
  expect(savedOpportunityItems(savedOpportunityPlan([]),"all")).toEqual([]);
 });
});

it("never re-enables another saved item while its current control revision precedes a confirmed removal",()=>{
 expect(savedOpportunityControlIsReady(4,null)).toBe(true);
 expect(savedOpportunityControlIsReady(4,5)).toBe(false);
 expect(savedOpportunityControlIsReady(5,5)).toBe(true);
 expect(savedOpportunityControlIsReady(6,5)).toBe(true);
 expect(savedOpportunityControlIsReady(NaN,5)).toBe(false);
});
