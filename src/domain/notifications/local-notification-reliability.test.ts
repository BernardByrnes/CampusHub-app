import {describe,it,expect} from "vitest";
import {nextReliabilityAttempt} from "./local-notification-reliability";
describe("one known-no-effect local notification recovery",()=>{
 it("admits a first pending delivery exactly once",()=>{
  expect(nextReliabilityAttempt("pending",0,"initial",false,false)).toBe(1);
  expect(nextReliabilityAttempt("pending",0,"recover",true,false)).toBeNull();
 });
 it("recovers one definitively refused receipt only after ready",()=>{
  expect(nextReliabilityAttempt("known_refused",1,"recover",true,true)).toBe(2);
  expect(nextReliabilityAttempt("known_refused",1,"recover",false,true)).toBeNull();
  expect(nextReliabilityAttempt("known_refused",1,"recover",true,false)).toBeNull();
  expect(nextReliabilityAttempt("known_refused",1,"initial",true,true)).toBeNull();
 });
 it("never resends completed or uncertain effects",()=>{
  for(const state of ["attempting","delivered","withheld","held","unknown"] as const){
    expect(nextReliabilityAttempt(state,1,"recover",true,true)).toBeNull();
    expect(nextReliabilityAttempt(state,1,"initial",true,true)).toBeNull();
  }
  expect(nextReliabilityAttempt("known_refused",2,"recover",true,true)).toBeNull();
 });
});
