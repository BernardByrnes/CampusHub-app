import {
  EVENT_RSVP_RULE_ID, EVENT_RSVP_RULE_VERSION, EVENT_RSVP_SOURCE_KIND, EVENT_RSVP_SOURCE_OCCURRENCE,
  XP_PILOT_DAILY_CAP,
} from "@/domain/xp/xp-ledger";

/** The only actual local ordinary XP producer pairs currently proven. Historical
 * facts are not recalculated from today's rule amounts; unsupported placeholders
 * fail closed instead of silently changing a student's balance or labelling. */
export const OWN_XP_SUPPORTED_RULES = [
  { ruleId: EVENT_RSVP_RULE_ID, version: EVENT_RSVP_RULE_VERSION, kind: EVENT_RSVP_SOURCE_KIND,
    occurrence: EVENT_RSVP_SOURCE_OCCURRENCE, action: "EVENT_RSVP" },
  { ruleId: "quiz.completion", version: 1, kind: "daily_quiz_completion",
    occurrence: "initial_eligible_quiz_day_completion", action: "DAILY_QUIZ" },
] as const;
export const OWN_XP_RECENT_LIMIT = 10 as const;

type OwnXpAction = "EVENT_RSVP" | "DAILY_QUIZ" | "CORRECTION" | "REVERSAL";
type OwnXpHistoryItem = Readonly<{
  action: OwnXpAction; outcome: "AWARDED" | "CAPPED" | "CORRECTED" | "REVERSED";
  amount: number; tenantDay: string; occurredAt: string;
}>;
export type OwnXpSummary = Readonly<{
  totalXp: number; tenantDay: string; awardedToday: number; dailyCap: typeof XP_PILOT_DAILY_CAP;
  remainingToday: number; capReached: boolean; cappedAwardToday: boolean;
  recent: readonly OwnXpHistoryItem[]; hasMore: boolean;
  // Only two category flags, computed from the complete own ledger in the same snapshot.
  achievements: Readonly<{ eventXp: boolean; quizXp: boolean }>;
}>;

function rec(v:unknown):v is Record<string,unknown>{return typeof v==="object"&&v!==null&&!Array.isArray(v);}
function day(v:unknown):v is string{
  if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith("0000"))return false;
  const at=new Date(v+"T00:00:00.000Z");
  return Number.isFinite(at.getTime())&&at.toISOString().slice(0,10)===v;
}
function safeSignedPgText(v:unknown):number|null{
  // pg sum(integer) produces bigint; the query explicitly returns text.
  if(typeof v!=="string"||!(/^(0|-?[1-9]\d*)$/).test(v)||v.length>17)return null;
  const amount=Number(v);
  return Number.isSafeInteger(amount)?amount:null;
}
function history(v:unknown):OwnXpHistoryItem|null{
  if(!rec(v)||Object.keys(v).length!==8||!day(v.tenantDay)||typeof v.occurredAt!=="string"||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(v.occurredAt)||
    !day(v.occurredAt.slice(0,10))||typeof v.amount!=="number"||!Number.isSafeInteger(v.amount))return null;
  const when=new Date(v.occurredAt);
  if(!Number.isFinite(when.getTime()))return null;
  const rule=OWN_XP_SUPPORTED_RULES.find(r=>r.ruleId===v.ruleId&&r.version===v.ruleVersion&&r.kind===v.sourceKind&&r.occurrence===v.sourceOccurrence);
  if(!rule)return null;
  // Correction/reversal labels are deliberately generic: no actor/source,
  // support case, raw reason, receipt, answer, or free-text metadata is exposed.
  const base={amount:v.amount,tenantDay:v.tenantDay,occurredAt:when.toISOString()};
  if(v.entryType==="award"&&v.amount>0)return {...base,action:rule.action,outcome:"AWARDED"};
  if(v.entryType==="capped_award"&&v.amount===0)return {...base,action:rule.action,outcome:"CAPPED"};
  if(v.entryType==="correction"&&v.amount>0)return {...base,action:"CORRECTION",outcome:"CORRECTED"};
  if(v.entryType==="reversal"&&v.amount<0)return {...base,action:"REVERSAL",outcome:"REVERSED"};
  return null;
}

/** Pure exact projection of one consistently scoped DB read. invalidCount is
 * calculated across the ENTIRE own ledger, not merely bounded recent rows.
 * The DB's immutable tenant_day is preserved even if timezone changes later. */
export function projectOwnXpSummary(value:unknown):OwnXpSummary|null{
  if(!rec(value)||!day(value.tenantDay)||typeof value.cappedAwardToday!=="boolean"||!Array.isArray(value.recent)||
    value.recent.length>OWN_XP_RECENT_LIMIT+1)return null;
  const total=safeSignedPgText(value.totalXp),today=safeSignedPgText(value.awardedToday),invalid=safeSignedPgText(value.invalidCount);
  const eventXp=safeSignedPgText(value.eventXp),quizXp=safeSignedPgText(value.quizXp);
  if(total===null||today===null||today<0||today>XP_PILOT_DAILY_CAP||invalid!==0||eventXp===null||quizXp===null||
    BigInt(eventXp)+BigInt(quizXp)!==BigInt(total))return null;
  const parsed:OwnXpHistoryItem[]=[];
  for(const row of value.recent){
    const p=history(row);
    if(!p||parsed.length>0&&p.occurredAt>parsed[parsed.length-1]!.occurredAt)return null;
    parsed.push(p);
  }
  return {totalXp:total,tenantDay:value.tenantDay,awardedToday:today,dailyCap:XP_PILOT_DAILY_CAP,
    remainingToday:XP_PILOT_DAILY_CAP-today,capReached:today===XP_PILOT_DAILY_CAP,cappedAwardToday:value.cappedAwardToday,
    recent:parsed.slice(0,OWN_XP_RECENT_LIMIT),hasMore:parsed.length>OWN_XP_RECENT_LIMIT,
    achievements:{eventXp:eventXp>0,quizXp:quizXp>0}};
}
