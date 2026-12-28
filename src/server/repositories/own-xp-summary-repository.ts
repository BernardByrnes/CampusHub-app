import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { assuranceAtLeast, parseAssuranceLevel } from "@/domain/authorization/assurance-level";
import type { TrustedRequestContext } from "@/domain/authorization/trusted-request-context";
import { isUuid } from "@/domain/identifiers/uuid";
import { isValidIanaTimezone } from "@/domain/tenancy/tenant";
import { OWN_XP_RECENT_LIMIT, OWN_XP_SUPPORTED_RULES, projectOwnXpSummary, type OwnXpSummary } from "@/domain/xp/own-xp-summary";
import type { CampusHubDatabase } from "@/server/db/client";
import { memberships, tenants, xpLedgerEntries } from "@/server/db/schema";
import type {OwnPlaySessionGuard} from "@/server/play/play-session-guard";

type Database = Pick<CampusHubDatabase,"transaction">;
type Outcome = Readonly<{kind:"DENIED"|"UNAVAILABLE"}> | Readonly<{kind:"OWN_XP_SUMMARY";summary:OwnXpSummary}>;

/** Unexposed local CH-XP-001/003 reader, not signed transport/A3 permission.
 * Current server-owned selected context is not itself a permit; reread exact
 * active Tenant + own verified Membership before any ledger lookup. The XP
 * history is cross-feature within that Membership, so Quiz being off does not
 * silently erase existing Event XP. No production factory or role grant here. */
export async function readOwnXpSummary(database:Database,context:TrustedRequestContext,guard?:OwnPlaySessionGuard):Promise<Outcome>{
  if(!context||!isUuid(context.tenantId)||!isUuid(context.membershipId)||
    typeof context.identitySubjectId!=="string"||context.identitySubjectId.trim().length===0)return {kind:"DENIED"};
  try{
    return await database.transaction(async tx=>{
      const [tenant]=await tx.select({id:tenants.id,status:tenants.status,timezone:tenants.timezone})
        .from(tenants).where(eq(tenants.id,context.tenantId)).limit(1).for("share");
      if(!tenant||tenant.id!==context.tenantId||tenant.status!=="active")return {kind:"DENIED"} as const;
      if(!isValidIanaTimezone(tenant.timezone))return {kind:"UNAVAILABLE"} as const;
      const [member]=await tx.select({id:memberships.id,tenantId:memberships.tenantId,identitySubjectId:memberships.identitySubjectId,
        lifecycle:memberships.lifecycle,assuranceLevel:memberships.assuranceLevel}).from(memberships)
        .where(and(eq(memberships.tenantId,tenant.id),eq(memberships.id,context.membershipId),eq(memberships.identitySubjectId,context.identitySubjectId))).limit(1).for("share");
      const assurance=parseAssuranceLevel(member?.assuranceLevel);
      if(!member||member.id!==context.membershipId||member.tenantId!==tenant.id||member.identitySubjectId!==context.identitySubjectId||
        member.lifecycle!=="verified"||!assurance||!assuranceAtLeast(assurance,"L1"))return {kind:"DENIED"} as const;
      if(guard&&!await guard.lock(tx,context))return {kind:"DENIED"} as const;
      const [event,quiz]=OWN_XP_SUPPORTED_RULES;
      // ONE statement snapshot for total, cap, rejected historical rows and
      // bounded recent history, after exact authority locks. Use actual DB UTC
      // clock and current Tenant IANA zone for today's cap; do not recalculate
      // immutable stored tenant_day values. No int-cast sum overflow or
      // exclusion of unsupported older history, and no raw identifiers in DTO.
      const result=await tx.execute(sql`
        with observed as materialized (select clock_timestamp() at),
        active_day as materialized (select (at at time zone ${tenant.timezone})::date as d from observed),
        own as not materialized (
          select id,entry_type,amount,rule_id,rule_version,source_kind,source_occurrence,tenant_day,occurred_at
          from ${xpLedgerEntries} where tenant_id=${tenant.id} and membership_id=${member.id}
        ), totals as (
          select coalesce(sum(amount),0)::text as "totalXp",
            coalesce(sum(amount) filter (where entry_type='award' and tenant_day=d),0)::text as "awardedToday",
            coalesce(bool_or(entry_type='capped_award' and tenant_day=d),false) as "cappedAwardToday",
            coalesce(sum(amount) filter (where rule_id=${event.ruleId} and rule_version=${event.version} and source_kind::text=${event.kind} and source_occurrence=${event.occurrence}),0)::text as "eventXp",
            coalesce(sum(amount) filter (where rule_id=${quiz.ruleId} and rule_version=${quiz.version} and source_kind::text=${quiz.kind} and source_occurrence=${quiz.occurrence}),0)::text as "quizXp",
            count(*) filter (where not (
              ((rule_id=${event.ruleId} and rule_version=${event.version} and source_kind::text=${event.kind} and source_occurrence=${event.occurrence})
              or (rule_id=${quiz.ruleId} and rule_version=${quiz.version} and source_kind::text=${quiz.kind} and source_occurrence=${quiz.occurrence}))
              and ((entry_type='award' and amount>0) or (entry_type='capped_award' and amount=0)
                or (entry_type='correction' and amount>0) or (entry_type='reversal' and amount<0))
              and isfinite(tenant_day) and isfinite(occurred_at)
            ))::text as "invalidCount"
          from own cross join active_day
        ), recent as (
          select entry_type,amount,rule_id,rule_version,source_kind,source_occurrence,tenant_day,occurred_at,id
          from own order by occurred_at desc,id desc limit ${OWN_XP_RECENT_LIMIT+1}
        )
        select (select d::text from active_day) as "tenantDay", totals.*,
          coalesce((select jsonb_agg(jsonb_build_object(
            'entryType',entry_type::text,'amount',amount,'ruleId',rule_id,'ruleVersion',rule_version,
            'sourceKind',source_kind::text,'sourceOccurrence',source_occurrence,
            'tenantDay',tenant_day::text,'occurredAt',occurred_at
          ) order by occurred_at desc,id desc) from recent),'[]'::jsonb) as recent
        from totals
      `);
      if(guard&&!await guard.recheck(tx,context))return {kind:"DENIED"} as const;
      const summary=result.rows.length===1?projectOwnXpSummary(result.rows[0]):null;
      return summary?{kind:"OWN_XP_SUMMARY",summary} as const:{kind:"UNAVAILABLE"} as const;
    });
  }catch{return {kind:"UNAVAILABLE"};}
}
