import { describe, expect, it } from "vitest";
import { OWN_XP_RECENT_LIMIT, projectOwnXpSummary } from "./own-xp-summary";

const event={entryType:"award",amount:5,ruleId:"event.rsvp",ruleVersion:1,sourceKind:"event_rsvp",sourceOccurrence:"initial_eligible_rsvp",
  tenantDay:"2026-12-25",occurredAt:"2026-12-25T12:00:00.000Z"};
const quiz={entryType:"award",amount:9,ruleId:"quiz.completion",ruleVersion:1,sourceKind:"daily_quiz_completion",sourceOccurrence:"initial_eligible_quiz_day_completion",
  tenantDay:"2026-12-25",occurredAt:"2026-12-25T11:00:00.000Z"};
const raw=(extra:Record<string,unknown>={})=>({tenantDay:"2026-12-25",totalXp:"14",awardedToday:"14",cappedAwardToday:false,invalidCount:"0",recent:[event,quiz],
  eventXp:extra.totalXp??"5",quizXp:extra.totalXp===undefined?"9":"0",...extra});

describe("unexposed private own XP snapshot projection",()=>{
 it("returns actual signed ledger total and privacy-minimal action, immutable day, cap facts only",()=>{
   expect(projectOwnXpSummary(raw())).toEqual({totalXp:14,tenantDay:"2026-12-25",awardedToday:14,dailyCap:50,remainingToday:36,capReached:false,cappedAwardToday:false,hasMore:false,achievements:{eventXp:true,quizXp:true},
     recent:[{action:"EVENT_RSVP",outcome:"AWARDED",amount:5,tenantDay:"2026-12-25",occurredAt:"2026-12-25T12:00:00.000Z"},
       {action:"DAILY_QUIZ",outcome:"AWARDED",amount:9,tenantDay:"2026-12-25",occurredAt:"2026-12-25T11:00:00.000Z"}]});
   expect(projectOwnXpSummary(raw({totalXp:"0",awardedToday:"0",recent:[]}))).toMatchObject({totalXp:0,awardedToday:0,remainingToday:50,recent:[],hasMore:false});
   expect(JSON.stringify(projectOwnXpSummary(raw()))).not.toMatch(/sourceKind|sourceOccurrence|membershipId|tenantId|ruleId|reason|receipt|key|actor|rank|answer/i);
 });
 it("capped amount zero does not falsely fill the cap; correction/reversal affects total only",()=>{
   const capped={...quiz,entryType:"capped_award",amount:0};
   const correction={...event,entryType:"correction",amount:3,occurredAt:"2026-12-25T13:00:00.000Z"};
   const reversal={...event,entryType:"reversal",amount:-5,occurredAt:"2026-12-25T12:30:00.000Z"};
   expect(projectOwnXpSummary(raw({totalXp:"43",awardedToday:"45",cappedAwardToday:true,recent:[correction,reversal,capped]}))).toMatchObject({
     totalXp:43,awardedToday:45,remainingToday:5,capReached:false,cappedAwardToday:true,
     recent:[{action:"CORRECTION",outcome:"CORRECTED",amount:3},{action:"REVERSAL",outcome:"REVERSED",amount:-5},{action:"DAILY_QUIZ",outcome:"CAPPED",amount:0}],
   });
   expect(projectOwnXpSummary(raw({totalXp:"50",awardedToday:"50",recent:[]}))).toMatchObject({capReached:true,remainingToday:0,cappedAwardToday:false});
   expect(projectOwnXpSummary(raw({totalXp:"-2",awardedToday:"0",recent:[reversal]}))?.totalXp).toBe(-2);
 });
 it("fails closed on unsupported historical rows and all malformed or unsafe signed numeric/cap/dates",()=>{
   for(const extra of [{invalidCount:"1"},{invalidCount:"-1"},{invalidCount:null},{totalXp:"9007199254740992"},
       {totalXp:"-9007199254740992"},{totalXp:"00014"},{totalXp:"1e3"},{totalXp:14},{awardedToday:"51"},{awardedToday:"-1"},
       {tenantDay:"2026-02-30"},{cappedAwardToday:"true"},
       {recent:[{...event,ruleId:"poll.participation",sourceKind:"poll_participation"}]},
       {recent:[{...event,ruleVersion:2}]},{recent:[{...event,sourceOccurrence:"unapproved-occurrence"}]},
       {recent:[{...event,entryType:"capped_award",amount:5}]},{recent:[{...event,entryType:"award",amount:0}]},
       {recent:[{...event,entryType:"reversal",amount:2}]},{recent:[{...event,entryType:"correction",amount:-2}]},
       {recent:[{...event,sourceReferenceId:"private-synthetic-id"}]},
       {recent:[{...event,tenantDay:"2026-02-30"}]},{recent:[{...event,occurredAt:"infinity"}]},
       {recent:[quiz,event]}]){
     expect(projectOwnXpSummary(raw(extra))).toBeNull();
   }
   expect(projectOwnXpSummary(raw({totalXp:"9007199254740991"}))?.totalXp).toBe(Number.MAX_SAFE_INTEGER);
 });
 it("derives private milestones from the whole net category, not the displayed ten rows",()=>{
    const recent=Array.from({length:OWN_XP_RECENT_LIMIT+1},()=>quiz);
    expect(projectOwnXpSummary(raw({totalXp:"45",awardedToday:"0",eventXp:"5",quizXp:"40",recent}))?.achievements).toEqual({eventXp:true,quizXp:true});
    expect(projectOwnXpSummary(raw({totalXp:"40",eventXp:"0",quizXp:"40",recent}))?.achievements).toEqual({eventXp:false,quizXp:true});
    expect(projectOwnXpSummary(raw({totalXp:"0",eventXp:"0",quizXp:"0",recent:[{...event,entryType:"capped_award",amount:0}]}))?.achievements).toEqual({eventXp:false,quizXp:false});
    expect(projectOwnXpSummary(raw({totalXp:"35",eventXp:"-5",quizXp:"40",recent}))?.achievements).toEqual({eventXp:false,quizXp:true});
    for(const extra of [{eventXp:undefined},{quizXp:null},{eventXp:"01"},{eventXp:"6"},{eventXp:"9007199254740992"}])expect(projectOwnXpSummary(raw(extra))).toBeNull();
  });
 it("bounded recent cap+1, stable equal timestamp order, historical tenant day never rebucketed",()=>{
   const same={...event,tenantDay:"2026-12-24",occurredAt:"2026-12-25T12:00:00.123456+00:00"};
   const many=Array.from({length:OWN_XP_RECENT_LIMIT+1},()=>same);
   const summary=projectOwnXpSummary(raw({recent:many}));
   expect(summary?.recent).toHaveLength(OWN_XP_RECENT_LIMIT);
   expect(summary?.recent[0]).toMatchObject({tenantDay:"2026-12-24",occurredAt:"2026-12-25T12:00:00.123Z"});
   expect(summary?.hasMore).toBe(true);
   expect(projectOwnXpSummary(raw({recent:[...many,same]}))).toBeNull();
   expect(projectOwnXpSummary(raw({recent:many,invalidCount:"1"}))).toBeNull(); // unsupported older than visible cap
 });
});
