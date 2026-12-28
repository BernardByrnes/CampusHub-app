import "server-only";
import type { Pool } from "pg";
import type { LocalHostedTestContract } from "@/server/config/local-hosted-proof-contract";

// Actual catalog and fixture identity are checked through the restricted
// login; no role creation, migration, write, or real-provider credential.
export async function verifyLocalHostedTestDatabase(pool: Pick<Pool,"query">, contract: LocalHostedTestContract): Promise<boolean> {
  try {
    const proof = await pool.query(
      `select current_database() as db, current_user as role, session_user as login,
              not (r.rolsuper or r.rolcreatedb or r.rolcreaterole or r.rolreplication or r.rolbypassrls)
                and r.rolcanlogin as restricted,
              not exists (select 1 from pg_auth_members m where m.member=r.oid) as no_role_membership,
              not has_schema_privilege(current_user,'public','CREATE') and
              not has_schema_privilege(current_user,'campushub_hosted_fixture','CREATE') as no_schema_create,
              not exists (
                select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
                where n.nspname in ('public','campushub_hosted_fixture') and c.relkind in ('r','p','v')
                  and not (n.nspname='public' and c.relname='auth_sessions')
                  and (has_any_column_privilege(current_user,c.oid,'INSERT') or
                       has_any_column_privilege(current_user,c.oid,'UPDATE') or
                       has_table_privilege(current_user,c.oid,'DELETE,TRUNCATE,TRIGGER'))
              ) as read_only_domain
         from pg_roles r where r.rolname=current_user`,
    );
    const p = proof.rows[0];
    if (proof.rows.length !== 1 || p.db !== contract.database || p.role !== contract.role ||
        p.login !== contract.role || ![p.restricted,p.no_role_membership,p.no_schema_create,p.read_only_domain].every(v=>v===true)) return false;
    const marker = await pool.query(
      "select run_id, mission from campushub_hosted_fixture.admission",
    );
    if (marker.rows.length !== 1 || marker.rows[0].run_id !== contract.run ||
        marker.rows[0].mission !== "fictional-read-only") return false;
    // Count-only proof: precisely the two explicitly seeded fictional accounts,
    // no factor enrollment or delegated role grants. No credential rows returned.
    const accounts = await pool.query(
      `select count(*)::int as total, count(distinct email)::int as unique_emails,
              coalesce(bool_and(email=any($1::text[]) and email_verified and not two_factor_enabled),false) as fictional
         from auth_users`, [["alpha-"+contract.run+"@example.invalid","beta-"+contract.run+"@example.invalid"]],
    );
    const a=accounts.rows[0];
    if (accounts.rows.length !== 1 || a.total!==2 || a.unique_emails!==2 || a.fictional!==true) return false;
    const grants=await pool.query("select count(*)::int as total from role_grants");
    return grants.rows.length===1&&grants.rows[0].total===0;
  } catch { return false; }
}
