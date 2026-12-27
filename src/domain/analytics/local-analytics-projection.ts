export type AggregateCount=number|null;
export type LocalAnalyticsMemberProjection=Readonly<{period_start:string;period_end:string;timezone:string;example_floor:number;registered:AggregateCount;verified:AggregateCount;weekly_active:AggregateCount;returning_members:AggregateCount;published:AggregateCount}>;
export type LocalAnalyticsNoticeProjection=Readonly<{title:string;reach:AggregateCount;eligible:AggregateCount;open_rate:number|null}>;
export type FixedAnalyticsPeriod=Readonly<{startDay:string;endDay:string;timezone:"Africa/Kampala";exampleFloor:number}>;
const shape=(v:unknown,keys:readonly string[]):v is Record<string,unknown>=>!!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const count=(v:unknown,max=1000):v is AggregateCount=>v===null||(typeof v==="number"&&Number.isSafeInteger(v)&&v>=0&&v<=max);
/** Defensive parser of already suppressed aggregate-only DB views; never accepts raw rows, IDs or real thresholds. */
export function validateLocalAnalyticsProjection(raw:unknown,noticeRaw:unknown,period:FixedAnalyticsPeriod){
 if(!Number.isSafeInteger(period.exampleFloor)||period.exampleFloor<2||period.exampleFloor>100||!shape(raw,["period_start","period_end","timezone","example_floor","registered","verified","weekly_active","returning_members","published"]))return null;
 const k=period.exampleFloor;
 if(raw.period_start!==period.startDay||raw.period_end!==period.endDay||raw.timezone!==period.timezone||raw.example_floor!==k)return null;
 if(!count(raw.registered)||!count(raw.verified)||!count(raw.weekly_active)||!count(raw.returning_members)||!count(raw.published,100)||!Array.isArray(noticeRaw)||noticeRaw.length>100)return null;
 const m=raw as unknown as LocalAnalyticsMemberProjection;
 if((m.registered===null)!==(m.verified===null)||(m.weekly_active===null)!==(m.returning_members===null))return null;
 if(m.registered!==null&&m.verified!==null&&(m.verified<k||m.registered-m.verified<k))return null;
 if(m.weekly_active!==null&&m.returning_members!==null&&(m.returning_members<k||m.weekly_active-m.returning_members<k||(m.registered!==null&&m.registered-m.weekly_active<k)))return null;
 if((m.published===null&&noticeRaw.length!==0)||(m.published!==null&&m.published!==noticeRaw.length))return null;
 const notices:LocalAnalyticsNoticeProjection[]=[];
 for(const n of noticeRaw){
  if(!shape(n,["title","reach","eligible","open_rate"])||typeof n.title!=="string"||!/^Fictional [A-Za-z0-9 -]{1,70}$/.test(n.title)||!count(n.reach)||!count(n.eligible))return null;
  const allNull=n.reach===null&&n.eligible===null&&n.open_rate===null;
  if(!allNull){
   if(n.reach===null||n.eligible===null||n.reach<k||n.eligible-n.reach<k||(m.registered!==null&&n.eligible>m.registered)||typeof n.open_rate!=="number"||!Number.isFinite(n.open_rate)||Math.abs(n.open_rate-Math.round(n.reach/n.eligible*1000)/10)>0.000001)return null;
  }
  notices.push({title:n.title,reach:n.reach,eligible:n.eligible,open_rate:n.open_rate as number|null});
 }
 return {periodStart:m.period_start,periodEnd:m.period_end,timezone:m.timezone,exampleFloor:k,registered:m.registered,verified:m.verified,weeklyActive:m.weekly_active,returning:m.returning_members,published:m.published,notices};
}
