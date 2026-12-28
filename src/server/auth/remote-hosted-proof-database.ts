import "server-only";
import type {Pool} from "pg";
import type {RemoteHostedTestContract} from "@/server/config/remote-hosted-proof-contract";
/** Verify the restricted DB login and independently seeded fictional marker.
 * Count-only queries return no personal records, account IDs or credential values.
 * Initial stage is deliberately much narrower than normal local engineering. */
export async function verifyRemoteHostedTestDatabase(pool:Pick<Pool,"query">,contract:RemoteHostedTestContract):Promise<boolean>{
 try{
  const proof=await pool.query(`select current_database() db, current_user role, session_user login,
    r.rolcanlogin and not(r.rolsuper or r.rolcreatedb or r.rolcreaterole or r.rolreplication or r.rolbypassrls) restricted,
    not exists(select 1 from pg_auth_members m where m.member=r.oid) no_role_membership,
    not has_schema_privilege(current_user,'public','CREATE') and not has_schema_privilege(current_user,'campushub_hosted_fixture','CREATE')
      and not has_database_privilege(current_user,current_database(),'CREATE') no_create,
    not exists(select 1 from pg_database d where d.datname=current_database() and d.datdba=r.oid) and
      not exists(select 1 from pg_namespace n where n.nspname in ('public','campushub_hosted_fixture','drizzle') and n.nspowner=r.oid) and
      not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','campushub_hosted_fixture','drizzle') and c.relowner=r.oid) and
      not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','campushub_hosted_fixture','drizzle') and p.proowner=r.oid) no_ownership,
    not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','campushub_hosted_fixture','drizzle') and p.prosecdef and has_function_privilege(current_user,p.oid,'EXECUTE')) and
      not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','campushub_hosted_fixture','drizzle') and c.relkind='S' and has_sequence_privilege(current_user,c.oid,'USAGE,UPDATE')) no_privileged_execution,
    not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
       where n.nspname in ('public','campushub_hosted_fixture','drizzle') and c.relkind in ('r','p','v','m','f')
       and not(n.nspname='public' and c.relname='auth_sessions') and
       (has_any_column_privilege(current_user,c.oid,'INSERT') or has_any_column_privilege(current_user,c.oid,'UPDATE') or
        has_table_privilege(current_user,c.oid,'DELETE,TRUNCATE,TRIGGER'))) read_only_domain,
    has_table_privilege(current_user,'public.auth_sessions','SELECT') and has_table_privilege(current_user,'public.auth_sessions','INSERT')
      and has_table_privilege(current_user,'public.auth_sessions','DELETE') and
      has_column_privilege(current_user,'public.auth_sessions','updated_at','UPDATE') and
      not exists(select 1 from pg_attribute a where a.attrelid='public.auth_sessions'::regclass and a.attnum>0 and not a.attisdropped
       and a.attname<>'updated_at' and has_column_privilege(current_user,a.attrelid,a.attnum,'UPDATE')) and
      not has_table_privilege(current_user,'public.auth_sessions','TRUNCATE,TRIGGER') narrow_session_write
    from pg_roles r where r.rolname=current_user`);
  const p=proof.rows[0];
  if(proof.rows.length!==1||p.db!==contract.database||p.role!==contract.role||p.login!==contract.role||
    ![p.restricted,p.no_role_membership,p.no_create,p.no_ownership,p.no_privileged_execution,p.read_only_domain,p.narrow_session_write].every(v=>v===true))return false;
  // Client-side TLS is strictly certificate-verified by explicit pg configuration.
  // Do not infer client transport from provider-side backend socket metadata.
  const marker=await pool.query("select run_id,mission,site_id,source_commit,provider_project from campushub_hosted_fixture.admission");
  const m=marker.rows[0];if(marker.rows.length!==1||m.run_id!==contract.run||m.mission!=="fictional-read-only"||m.site_id!==contract.siteId||m.source_commit!==contract.sourceCommit||m.provider_project!==contract.providerProject)return false;
  const expected=["alpha-"+contract.run+"@example.invalid","beta-"+contract.run+"@example.invalid"];
  const a=await pool.query(`select (select count(*)::int from auth_users) users,
    (select count(*)::int from auth_users where email=any($1::text[]) and email_verified and not two_factor_enabled) fictional,
    (select count(*)::int from auth_accounts) accounts,
    (select count(*)::int from auth_two_factors) factors,
    (select count(*)::int from auth_verifications) verifications,
    (select count(*)::int from role_grants) grants,
    (select count(*)::int from tenants) tenants,
    (select count(*)::int from campuses) campuses,
    (select count(*)::int from memberships) memberships,
    (select count(*)::int from memberships m join auth_users u on u.id=m.identity_subject_id join tenants t on t.id=m.tenant_id
       where m.lifecycle='verified' and t.status='active' and
       ((u.email=$2 and t.slug=$4) or (u.email=$3 and t.slug=$5))) own_memberships,
    (select count(*)::int from events) events,
    (select count(*)::int from event_lifecycle_history) event_history,
    (select count(*)::int from publications) publications`,[expected,...expected,"hosted-alpha-"+contract.run,"hosted-beta-"+contract.run]);
  const x=a.rows[0];return a.rows.length===1&&x.users===2&&x.fictional===2&&x.accounts===2&&x.factors===0&&x.verifications===0&&x.grants===0&&
    x.tenants===2&&x.campuses===2&&x.memberships===2&&x.own_memberships===2&&x.events===2&&x.event_history===2&&x.publications===0;
 }catch{return false}
}
