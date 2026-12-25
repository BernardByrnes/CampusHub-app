import "server-only";
import {and,eq,sql} from "drizzle-orm";
import type {TrustedRequestContext} from "@/domain/authorization/trusted-request-context";
import type {CampusHubDatabase} from "@/server/db/client";
import {authUsers,authSessions,authTwoFactors} from "@/server/db/schema";
import {getAuth} from "@/server/auth/auth";
import {isIsolatedPlayEngineeringWorkspace} from "./play-engineering-workspace";

type ReadTx=Pick<CampusHubDatabase,"select"|"execute">;
/** Explicit private engineering-only proof. No provider token appears in a DTO or caller parameter.
 * Caller first locks current Tenant/module/Membership, then calls lock; recheck
 * after resource/cap waits and once more before transaction completion. */
export type OwnPlaySessionGuard=Readonly<{
 lock(tx:ReadTx,context:TrustedRequestContext):Promise<boolean>;
 recheck(tx:ReadTx,context:TrustedRequestContext):Promise<boolean>;
}>;
export async function readPlaySessionGuard(headers:Headers):Promise<Readonly<{identitySubjectId:string;guard:OwnPlaySessionGuard}>|null>{
 if(!isIsolatedPlayEngineeringWorkspace())return null;
 try{
  const auth=getAuth();if(!auth)return null;
  const current=await auth.api.getSession({headers,query:{disableCookieCache:true}});
  if(!current||typeof current.user.id!=="string"||!current.user.id||
    typeof current.session.id!=="string"||!current.session.id||
    typeof current.session.token!=="string"||!current.session.token||current.session.userId!==current.user.id)return null;
  const subject=current.user.id,sessionId=current.session.id,token=current.session.token;
  async function recheck(tx:ReadTx,context:TrustedRequestContext){
   if(context.identitySubjectId!==subject)return false;
   // Own-subject boolean only: any currently privileged university membership
   // requires account-wide MFA, even while selected campus uses ordinary Play.
   // Fixture role cannot mutate grants/term/factor policy; not an A3 release claim.
   const result=await tx.execute(sql`
    with t as materialized (select clock_timestamp() AS observed_at),
    account as (
      select u.two_factor_enabled, s.mfa_verified_at, s.created_at, s.expires_at,
        exists(select 1 from auth_two_factors f where f.user_id=u.id and f.verified=true) factor,
        exists(select 1 from memberships m join tenants ten on ten.id=m.tenant_id
          join role_grants g on g.tenant_id=m.tenant_id and g.membership_id=m.id
          join guild_terms gt on gt.tenant_id=g.tenant_id and gt.id=g.guild_term_id
          where m.identity_subject_id=u.id and m.lifecycle='verified' and ten.status='active'
           and gt.status='active' and gt.starts_at<=t.observed_at and gt.ends_at>t.observed_at and g.revoked_at is null
           and g.expires_at>t.observed_at and g.expires_at<=gt.ends_at) privileged,
        t.observed_at
      from auth_users u join auth_sessions s on s.user_id=u.id cross join t
      where u.id=${subject} and s.id=${sessionId} and s.token=${token}
    )
    select (expires_at>observed_at and created_at<=observed_at and
      (not(two_factor_enabled or privileged) or (two_factor_enabled and factor and
       mfa_verified_at=created_at and mfa_verified_at<=observed_at))) is true as allowed from account`);
   return result.rows.length===1&&result.rows[0]?.allowed===true;
  }
  const guard:OwnPlaySessionGuard={
   async lock(tx,context){
    if(context.identitySubjectId!==subject)return false;
    if(!await recheck(tx,context))return false;
    const users=await tx.select({id:authUsers.id}).from(authUsers).where(eq(authUsers.id,subject)).for("share");
    if(users.length!==1)return false;
    const factors=await tx.select({id:authTwoFactors.id}).from(authTwoFactors).where(eq(authTwoFactors.userId,subject)).for("share");
    if(factors.length>1)return false;
    const sessions=await tx.select({id:authSessions.id}).from(authSessions).where(and(eq(authSessions.id,sessionId),
      eq(authSessions.userId,subject),eq(authSessions.token,token))).for("share");
    return sessions.length===1&&await recheck(tx,context);
   },recheck
  };
  return {identitySubjectId:subject,guard};
 }catch{return null}
}
