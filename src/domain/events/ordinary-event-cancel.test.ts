import {describe,it,expect} from "vitest";
import {parseOrdinaryEventCancelCommand,parseOrdinaryEventCancelForm} from "./ordinary-event-cancel";
const id="11111111-1111-4111-8111-111111111111";
describe("ordinary fictional Event cancellation",()=>{
 it("requires an exact saved version and bounded explicit reason",()=>{
  expect(parseOrdinaryEventCancelCommand({eventId:id,expectedVersion:2,reason:"  Venue unavailable  "})).toEqual({eventId:id,expectedVersion:2,reason:"Venue unavailable"});
  expect(parseOrdinaryEventCancelCommand({eventId:id,expectedVersion:2,reason:"  "})).toBeNull();
  expect(parseOrdinaryEventCancelCommand({eventId:id,expectedVersion:2147483647,reason:"Closed"})).toBeNull();
 });
 it("requires actual separate confirmation and one reason before submit",()=>{
  const form=new FormData();form.set("reason","Venue unavailable");
  expect(parseOrdinaryEventCancelForm(id,2,form)).toBeNull();
  form.set("confirm","yes");
  expect(parseOrdinaryEventCancelForm(id,2,form)).toEqual({eventId:id,expectedVersion:2,reason:"Venue unavailable"});
  form.append("reason","Different");expect(parseOrdinaryEventCancelForm(id,2,form)).toBeNull();
 });
});
