import "server-only";
import {and,eq,sql} from "drizzle-orm";
import {db} from "@/server/db/client";
import {memberships,tenants,tenantModuleStates} from "@/server/db/schema";
import {readCurrentMfaSession} from "@/server/auth/auth";
import {validateLocalAnalyticsProjection,type LocalAnalyticsMemberProjection,type LocalAnalyticsNoticeProjection} from "@/domain/analytics/local-analytics-projection";
import {localGuildAnalyticsActor} from "./local-guild-analytics-fixture";
type Actor=NonNullable<Awaited<ReturnType<typeof localGuildAnalyticsActor>>>;
async function currentViewer(a:Actor,headers:Headers){
 const p=a.plan,proof=await readCurrentMfaSession(headers);if(!proof||proof.identitySubjectId!==a.subjectId||proof.sessionId!==a.sessionId)return null;
 const [tenant]=await db.select({label:tenants.displayName,timezone:tenants.timezone}).from(tenants).where(and(eq(tenants.id,p.tenantId),eq(tenants.slug,p.tenantSlug),eq(tenants.status,"active"))).limit(1);
 if(!tenant?.label.trim()||tenant.timezone!==a.period.timezone)return null;
 const [member]=await db.select({id:memberships.id}).from(memberships).where(and(eq(memberships.tenantId,p.tenantId),eq(memberships.id,p.viewerMembershipId),eq(memberships.identitySubjectId,a.subjectId),eq(memberships.lifecycle,"verified"),eq(memberships.assuranceLevel,"L2"))).limit(1);
 if(!member)return null;
 const [module]=await db.select({enabled:tenantModuleStates.enabled}).from(tenantModuleStates).where(and(eq(tenantModuleStates.tenantId,p.tenantId),eq(tenantModuleStates.module,"analytics"))).limit(1);
 if(!module?.enabled)return null;
 const authority=await db.execute<{allowed:boolean}>(sql`SELECT TRUE allowed FROM local_analytics_viewers WHERE tenant_id=${p.tenantId} AND viewer_membership_id=${p.viewerMembershipId} AND revoked_at IS NULL AND expires_at>clock_timestamp() LIMIT 2`);
 return authority.rows.length===1&&authority.rows[0].allowed?tenant.label:null;
}
/** Only already masked aggregate view columns, never raw pseudonyms, observations, population or eligibility. No collection or actual role. */
export async function readLocalGuildAnalytics(headers:Headers,tenant?:string){
 try{
  const a=await localGuildAnalyticsActor(headers,tenant);if(!a)return null;
  const label=await currentViewer(a,headers);if(!label)return null;
  // Fixed owned fixture period; tenant chosen by exact signed viewer plan, not by arbitrary query.
  const rows=await db.execute<LocalAnalyticsMemberProjection>(sql`SELECT period_start,period_end,timezone,example_floor,registered,verified,weekly_active,returning_members,published FROM local_analytics_member_rollup WHERE tenant_id=${a.plan.tenantId} LIMIT 2`);
  if(rows.rows.length!==1)return null;
  const notices=await db.execute<LocalAnalyticsNoticeProjection>(sql`SELECT title,reach,eligible,open_rate FROM local_analytics_notice_rollup WHERE tenant_id=${a.plan.tenantId} ORDER BY title LIMIT 101`);
  if(notices.rows.length>100)return null;
  const metrics=validateLocalAnalyticsProjection(rows.rows[0],notices.rows,a.period);
  const after=await localGuildAnalyticsActor(headers,tenant);
  if(!metrics||!after||after.sessionId!==a.sessionId||after.subjectId!==a.subjectId||after.plan.tenantId!==a.plan.tenantId||await currentViewer(after,headers)!==label)return null;
  return {label,metrics};
 }catch{return null}
}
