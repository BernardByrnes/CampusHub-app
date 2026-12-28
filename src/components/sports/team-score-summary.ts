import type { StudentResultItem } from "@/application/sports/list-results";
import { isUuid } from "@/domain/identifiers/uuid";
import { parseResultScore } from "@/domain/sports/results";

/** The existing list is ordered by published/updated result, not match date.
 * Compare only the exact selected team identity within the already visible page.
 * Scores are not official standings, points or sport-specific tiebreak winners. */
export function teamScoreSummary(items:readonly StudentResultItem[],teamId:unknown){
  if(!isUuid(teamId)||items.length===0)return null;
  const rows=items.map(item=>{
    if(!isUuid(item.homeTeamId)||!isUuid(item.awayTeamId)||item.homeTeamId===item.awayTeamId)return null;
    const home=item.homeTeamId===teamId,away=item.awayTeamId===teamId;
    if(home===away)return null;
    const homeScore=parseResultScore(item.homeScore),awayScore=parseResultScore(item.awayScore);
    if(homeScore===null||awayScore===null)return null;
    return {name:home?item.homeTeamName:item.awayTeamName,opponent:home?item.awayTeamName:item.homeTeamName,
      scored:home?homeScore:awayScore,conceded:home?awayScore:homeScore};
  });
  const first=rows[0];
  if(!first||rows.some(row=>!row||row.name!==first.name))return null;
  const sample=rows.slice(0,5).filter(row=>row!==null);
  return {teamName:first.name,sample,ahead:sample.filter(row=>row.scored>row.conceded).length,
    tied:sample.filter(row=>row.scored===row.conceded).length,behind:sample.filter(row=>row.scored<row.conceded).length};
}
