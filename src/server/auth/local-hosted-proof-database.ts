import "server-only";
import type { Pool } from "pg";
import type { LocalHostedTestContract } from "@/server/config/local-hosted-proof-contract";

// Actual catalog and fixture identity are checked through the restricted
// login; no role creation, migration, write, or real-provider credential.
export async function verifyLocalHostedTestDatabase(pool: Pick<Pool,"query">, contract: LocalHostedTestContract): Promise<boolean> {
  try {
        // One fresh coherent guarded local proof, mirroring the remote staging shape.
    const proof=await pool.query(`with catalog as materialized (select current_database()::text as db, current_user::text as role, session_user::text as login,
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
         from pg_roles r where r.rolname=current_user)
       select c.*,case when c.db=$1::text and c.role=$2::text and c.login=$2::text
         and c.restricted is true and c.no_role_membership is true and c.no_schema_create is true and c.read_only_domain is true
       then (
         with valid_marker as materialized (
           select min(run_id::text) run_id,min(mission::text) mission
           from campushub_hosted_fixture.admission
           having count(*)=1 and bool_and(run_id::text=$3::text and mission::text='fictional-read-only') is true
         )
         select jsonb_build_object('marker',to_jsonb(m),'accounts',(
           select to_jsonb(a) from (select count(*)::int as total,count(distinct email)::int as unique_emails,
             coalesce(bool_and(email=any($4::text[]) and email_verified and not two_factor_enabled),false) as fictional from auth_users) a
         ),'grants',(select jsonb_build_object('total',count(*)::int) from role_grants))
         from valid_marker m
       ) else null end fixture from catalog c`,[contract.database,contract.role,contract.run,["alpha-"+contract.run+"@example.invalid","beta-"+contract.run+"@example.invalid"]]);
    const p=proof.rows[0];
    if(proof.rows.length!==1||p.db!==contract.database||p.role!==contract.role||p.login!==contract.role||![p.restricted,p.no_role_membership,p.no_schema_create,p.read_only_domain].every(v=>v===true))return false;
    const m=p.fixture?.marker,a=p.fixture?.accounts,g=p.fixture?.grants;
    return !!m&&m.run_id===contract.run&&m.mission==="fictional-read-only"&&!!a&&a.total===2&&a.unique_emails===2&&a.fictional===true&&!!g&&g.total===0;
} catch { return false; }
}
