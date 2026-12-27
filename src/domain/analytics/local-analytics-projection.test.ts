import {describe,it,expect} from "vitest";
import {validateLocalAnalyticsProjection,type FixedAnalyticsPeriod} from "./local-analytics-projection";
const period:FixedAnalyticsPeriod={startDay:"2026-12-20",endDay:"2026-12-27",timezone:"Africa/Kampala",exampleFloor:10};
const m={period_start:"2026-12-20",period_end:"2026-12-27",timezone:"Africa/Kampala",example_floor:10,registered:50,verified:25,weekly_active:30,returning_members:15,published:3};
const r=[{title:"Fictional Reach 9",reach:null,eligible:null,open_rate:null},{title:"Fictional Reach 10",reach:10,eligible:30,open_rate:33.3},{title:"Fictional Reach 11",reach:11,eligible:30,open_rate:36.7}];
describe("already-masked exact fixed fictional aggregate projection",()=>{
 it("accepts bounded paired counts and null rows plus threshold-boundary 10 and 11",()=>expect(validateLocalAnalyticsProjection(m,r,period)).toMatchObject({registered:50,verified:25,weeklyActive:30,returning:15,notices:r}));
 it("denies individual fields, extra data, unmasked small/complement, incorrect rate or period",()=>{
  expect(validateLocalAnalyticsProjection({...m,member_id:"fake"},r,period)).toBeNull();
  for(const invalid of [{...m,registered:19,verified:9},{...m,verified:null},{...m,returning_members:21},{...m,period_end:"2026-12-28"},{...m,published:2}])expect(validateLocalAnalyticsProjection(invalid,r,period)).toBeNull();
  for(const invalid of [{...r[1],reach:9,open_rate:30},{...r[1],eligible:19,open_rate:52.6},{...r[1],open_rate:99},{...r[1],eligible:null},{...r[1],pseudonym:"fake"},{...r[1],title:"Real person"}])expect(validateLocalAnalyticsProjection(m,[r[0],invalid,r[2]],period)).toBeNull();
 });
 it("cohort and activity suppression may be shown as neutral unavailable, not zero or invented rate",()=>{
  const suppressed={...m,registered:null,verified:null,weekly_active:null,returning_members:null,published:null};expect(validateLocalAnalyticsProjection(suppressed,[],period)).toMatchObject({registered:null,published:null,notices:[]});
  expect(validateLocalAnalyticsProjection(suppressed,r,period)).toBeNull();
  expect(validateLocalAnalyticsProjection(m,r,{...period,exampleFloor:11})).toBeNull();
 });
});
