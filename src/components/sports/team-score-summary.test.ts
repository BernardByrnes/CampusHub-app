
import {describe,expect,it} from "vitest";
import type {StudentResultItem} from "@/application/sports/list-results";
import {teamScoreSummary} from "./team-score-summary";
const focus="00000000-0000-4000-8000-000000000021",other="00000000-0000-4000-8000-000000000022",sameName="00000000-0000-4000-8000-000000000023";
const row:StudentResultItem={resultId:"00000000-0000-4000-8000-000000000024",fixtureId:"00000000-0000-4000-8000-000000000025",sportName:"Football",competitionName:"Campus League",homeTeamId:focus,awayTeamId:other,homeTeamName:"North",awayTeamName:"South",homeScore:3,awayScore:1,campusLabel:"Main",startsAt:new Date("2026-12-25"),venue:"Pitch",revisionNumber:1,corrected:false,correctedAt:null};
describe("exact team score summary",()=>{
  it("uses the listed latest five rows, orients away scores and never treats older scores as latest",()=>{
    const away={...row,homeTeamId:other,awayTeamId:focus,homeTeamName:"South",awayTeamName:"North",homeScore:0,awayScore:2};
    const even={...row,homeScore:2,awayScore:2},loss={...row,homeScore:0,awayScore:4};
    expect(teamScoreSummary([row,away,even,loss,row,loss],focus)).toMatchObject({teamName:"North",ahead:3,tied:1,behind:1,sample:[{scored:3,conceded:1},{scored:2,conceded:0},{scored:2,conceded:2},{scored:0,conceded:4},{scored:3,conceded:1}]});
  });
  it("does not aggregate a same-name separate team, missing identity or an invalid score",()=>{
    for(const items of [[],[{...row,homeTeamId:sameName}],[{...row,homeTeamId:undefined}],[{...row,awayTeamId:focus}],[{...row,homeScore:-1}],[row,{...row,homeTeamName:"Different"}]])expect(teamScoreSummary(items,focus)).toBeNull();
  });
});
