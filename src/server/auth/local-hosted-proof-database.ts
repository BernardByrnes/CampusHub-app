import "server-only";
import type { Pool } from "pg";
import {verifyLocalLearnerV4Database} from "./remote-learner-v4-database";
import type { LocalHostedTestContract } from "@/server/config/local-hosted-proof-contract";

// Actual catalog and fixture identity are checked through the restricted
// login; no role creation, migration, write, or real-provider credential.
export async function verifyLocalHostedTestDatabase(pool: Pick<Pool,"query">, contract: LocalHostedTestContract): Promise<boolean> {
  if(contract.learnerRevision==="fictional-v4")return verifyLocalLearnerV4Database(pool,contract);
   if(contract.learnerReadOnly===true)return verifyLocalLearnerDatabase(pool,contract);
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

/** Local-only exact synthetic learner fixture; never used by remote-proof.
 * Only aggregate admission evidence, no private rows returned; every request
 * still resolves a fresh session and current selected membership separately. */
async function verifyLocalLearnerDatabase(pool:Pick<Pool,"query">,c:LocalHostedTestContract):Promise<boolean>{
 const publicTables=[
 "academic_divisions","audit_events","auth_accounts","auth_sessions","auth_two_factors","auth_users","auth_verifications",
 "campuses","competitions","event_audience_criteria","event_lifecycle_history","event_rsvp_idempotency","event_rsvps","events",
 "fixtures","guild_terms","memberships","opp_audience_criteria","opportunities","opportunity_vetting_records","organisers",
 "programmes","publication_audience_criteria","publications","quiz_attempt_generations","quiz_attempts","quiz_completion_sources",
 "quiz_editions","quiz_retry_receipts","quiz_snapshot_items","quiz_snapshots","residences","result_revisions","results",
 "role_grants","sponsor_placements","sponsors","sports","teams","tenant_academic_year_config","tenant_module_states","tenants",
 "xp_event_rsvp_source_claims","xp_ledger_entries","xp_source_claims",
 ];
 const readTables=[
 "tenants","campuses","memberships","guild_terms","role_grants","tenant_module_states","events","event_audience_criteria",
 "organisers","event_lifecycle_history","event_rsvps","publications","publication_audience_criteria","academic_divisions","programmes",
 "residences","tenant_academic_year_config","auth_users","auth_accounts","auth_two_factors","auth_verifications",
 "opportunities","opp_audience_criteria","xp_ledger_entries",
 ];
 if(!/^[a-f0-9]{16}$/.test(c.run)||c.role!=="campushub_hosted_student_"+c.run||c.database!=="campushub_hosted_local_"+c.run+"_auth_test"||!/^https:\/\/127\.0\.0\.1:\d+$/.test(c.origin))return false;
 try{
 const scopes=["hosted-alpha-"+c.run,"hosted-beta-"+c.run],emails=["alpha-"+c.run+"@example.invalid","beta-"+c.run+"@example.invalid"];
 const result=await pool.query(`with expected_tables(schema_name,table_name) as (
    select 'public',t from unnest($1::text[]) t union all select 'drizzle','__drizzle_migrations'
    union all select 'campushub_hosted_fixture','admission' union all select 'campushub_inbox_proof','receipts'
  ), expected_read(schema_name,table_name) as (
    select 'public',t from unnest($2::text[]) t union all select 'public','auth_sessions'
    union all select 'campushub_hosted_fixture','admission' union all select 'campushub_inbox_proof','receipts'
  ), actual as (
    select n.nspname::text schema_name,c.relname::text table_name,c.oid,c.relowner,c.relacl,c.relrowsecurity,c.relforcerowsecurity,c.relkind
    from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname in ('public','drizzle','campushub_hosted_fixture','campushub_inbox_proof') and c.relkind in ('r','p','v','m','f')
  ), expected_policies(schema_name,table_name,command,qualification,check_expression) as (
    select 'public',t,'SELECT','true',null::text from unnest($2::text[]) t union all
    select 'campushub_hosted_fixture','admission','SELECT','true',null union all select 'campushub_inbox_proof','receipts','SELECT','true',null union all
    select 'public','auth_sessions','SELECT','true',null union all select 'public','auth_sessions','INSERT',null,'true' union all
    select 'public','auth_sessions','UPDATE','true','true' union all select 'public','auth_sessions','DELETE','true',null
  ), observed_policies as (
    select schemaname::text schema_name,tablename::text table_name,cmd command,qual qualification,with_check check_expression,
      roles::text[] applied_roles,permissive from pg_policies
    where schemaname in ('public','drizzle','campushub_hosted_fixture','campushub_inbox_proof')
  ), catalog as materialized (
  select current_database()::text db,current_user::text role,session_user::text login,
    r.rolcanlogin and not(r.rolsuper or r.rolcreatedb or r.rolcreaterole or r.rolreplication or r.rolbypassrls) restricted,
    not exists(select 1 from pg_auth_members m where m.member=r.oid) no_role_membership,
    not has_database_privilege(current_user,current_database(),'CREATE') and not exists(
      select 1 from pg_namespace n where n.nspname in ('public','drizzle','campushub_hosted_fixture','campushub_inbox_proof')
        and (n.nspowner=r.oid or has_schema_privilege(current_user,n.oid,'CREATE'))) no_create_or_ownership,
    not exists(select 1 from pg_database d where d.datname=current_database() and d.datdba=r.oid) and
    not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname in ('public','drizzle','campushub_hosted_fixture','campushub_inbox_proof') and c.relowner=r.oid) and
    not exists(select 1 from pg_proc p join pg_namespace n on p.pronamespace=n.oid
      where n.nspname in ('public','drizzle','campushub_hosted_fixture','campushub_inbox_proof')
      and (p.proowner=r.oid or (p.prosecdef and has_function_privilege(current_user,p.oid,'EXECUTE')))) and
    not exists(select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname in ('public','drizzle','campushub_hosted_fixture','campushub_inbox_proof')
      and (case when c.relkind='S' then has_sequence_privilege(current_user,c.oid,'USAGE,UPDATE') else false end)) no_privileged_execution,
    (select count(*) from actual)=(select count(*) from expected_tables) and
    not exists(select schema_name,table_name from expected_tables except select schema_name,table_name from actual) and
    not exists(select 1 from actual where not relrowsecurity or relkind not in ('r','p')) exact_tables,
    (select count(*) from observed_policies)=(select count(*) from expected_policies) and
    not exists(select schema_name,table_name,command,qualification,check_expression from expected_policies except
      select schema_name,table_name,command,qualification,check_expression from observed_policies
      where applied_roles=array[current_user::text] and permissive='PERMISSIVE') exact_policies,
    not exists(select 1 from actual a where not exists(select 1 from expected_read e where e.schema_name=a.schema_name and e.table_name=a.table_name)
      and has_any_column_privilege(current_user,a.oid,'SELECT')) and
    not exists(select 1 from expected_read e left join actual a using(schema_name,table_name)
      where a.oid is null or not has_table_privilege(current_user,a.oid,'SELECT')) and
    has_schema_privilege(current_user,'campushub_inbox_proof','USAGE') exact_reads,
    not exists(select 1 from actual a where not(a.schema_name='public' and a.table_name='auth_sessions')
      and (has_any_column_privilege(current_user,a.oid,'INSERT,UPDATE') or has_table_privilege(current_user,a.oid,'DELETE,TRUNCATE,TRIGGER'))) read_only_domain,
    has_table_privilege(current_user,'public.auth_sessions','SELECT') and has_table_privilege(current_user,'public.auth_sessions','INSERT') and has_table_privilege(current_user,'public.auth_sessions','DELETE') and
    has_column_privilege(current_user,'public.auth_sessions','updated_at','UPDATE') and
    not exists(select 1 from pg_attribute a where a.attrelid='public.auth_sessions'::regclass and a.attnum>0 and not a.attisdropped
      and a.attname<>'updated_at' and has_column_privilege(current_user,a.attrelid,a.attnum,'UPDATE'))
    and not has_table_privilege(current_user,'public.auth_sessions','TRUNCATE,TRIGGER') narrow_session_write,
    not exists(select 1 from actual a cross join pg_roles api where api.rolname in ('anon','authenticated','service_role')
      and (has_table_privilege(api.oid,a.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or
        has_any_column_privilege(api.oid,a.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) and
    not exists(select 1 from actual a cross join lateral aclexplode(coalesce(a.relacl,acldefault('r',a.relowner))) acl where acl.grantee=0) and
    not exists(select 1 from actual a join pg_attribute col on col.attrelid=a.oid and col.attnum>0 and not col.attisdropped
      cross join lateral aclexplode(col.attacl) acl where acl.grantee=0) no_public_api_access
  from pg_roles r where r.rolname=current_user)
 select c.*,case when c.db=$3::text and c.role=$4::text and c.login=$4::text and c.restricted is true and c.no_role_membership is true and c.no_create_or_ownership is true and c.no_privileged_execution is true and c.exact_tables is true and c.exact_policies is true and c.exact_reads is true and c.read_only_domain is true and c.narrow_session_write is true and c.no_public_api_access is true then (
with valid_marker as materialized (
    select min(run_id::text) run_id,min(mission::text) mission from campushub_hosted_fixture.admission
    having count(*)=1 and bool_and(run_id::text=$5::text and mission::text='fictional-read-only-learner-v3') is true
  ), own as materialized (
    select t.id tenant_id,m.id membership_id,t.slug,t.timezone
    from tenants t join memberships m on m.tenant_id=t.id join campuses campus on campus.tenant_id=t.id and campus.id=m.campus_id
    join auth_users u on u.id::text=m.identity_subject_id
    where t.status='active' and campus.status='active' and m.lifecycle='verified' and m.assurance_level='L2'
      and m.campus_provenance='institution_verified' and m.academic_year is null and m.academic_year_provenance='optional'
      and u.email_verified and not u.two_factor_enabled
      and ((t.slug=$6 and u.email=$7) or (t.slug=$8 and u.email=$9))
  ) select to_jsonb(f) from (select run_id,mission,
    (select count(*)=2 from auth_users where email=any($10::text[]) and email_verified and not two_factor_enabled)
      and (select count(*)=2 from auth_users) and (select count(*)=2 from auth_accounts)
      and (select count(*)=0 from auth_two_factors) and (select count(*)=0 from auth_verifications)
      and (select count(*)=0 from role_grants) exact_accounts,
    (select count(*)=2 from own) and (select count(distinct tenant_id)=2 from own)
      and (select count(*)=2 from tenants) and (select count(*)=2 from campuses) and (select count(*)=2 from memberships)
      and (select count(*)=2 from events) and (select count(*)=2 from event_lifecycle_history) exact_campuses,
    (select count(*)=54 from publications) and (select count(*)=4 from publication_audience_criteria)
      and not exists(select 1 from own o where (select count(*) from publications p where p.tenant_id=o.tenant_id and p.title like 'Fictional %')<>27
        or (select count(*) from publication_audience_criteria p where p.tenant_id=o.tenant_id)<>2) exact_notices,
    (select count(*)=52 from opportunities) and (select count(*)=4 from opp_audience_criteria)
      and not exists(select 1 from own o where (select count(*) from opportunities p where p.tenant_id=o.tenant_id and p.title like 'Fictional %')<>26
        or (select count(*) from opp_audience_criteria p where p.tenant_id=o.tenant_id)<>2) exact_opportunities,
    (select count(*)=1 from xp_ledger_entries) and
      (select count(*)=1 from xp_ledger_entries x join own o on x.tenant_id=o.tenant_id and x.membership_id=o.membership_id
        join events e on e.tenant_id=x.tenant_id and e.id=x.source_reference_id
        where o.slug=$6 and x.entry_type='award' and x.amount=5 and x.rule_id='event.rsvp' and x.rule_version=1 and x.source_kind='event_rsvp'
          and x.source_occurrence='initial_eligible_rsvp') exact_xp,
    (select count(*)=2 from campushub_inbox_proof.receipts) and not exists(
      select 1 from own o where (select count(*) from campushub_inbox_proof.receipts n
        join events e on e.tenant_id=n.tenant_id and e.id=n.event_id
        where n.tenant_id=o.tenant_id and n.membership_id=o.membership_id and n.source_version=e.version and n.kind='event_changed')<>1
        or (select count(*) from campushub_inbox_proof.receipts n where n.tenant_id=o.tenant_id and n.membership_id=o.membership_id and n.read_at is null)<>(case when o.slug=$6 then 1 else 0 end)) exact_inbox
    from valid_marker) f
 ) else null end fixture from catalog c`,[publicTables,readTables,c.database,c.role,c.run,scopes[0],emails[0],scopes[1],emails[1],emails]);
 const row=result.rows[0];
 if(result.rows.length!==1||row?.db!==c.database||row?.role!==c.role||row?.login!==c.role||![row.restricted,row.no_role_membership,row.no_create_or_ownership,row.no_privileged_execution,row.exact_tables,row.exact_policies,row.exact_reads,row.read_only_domain,row.narrow_session_write,row.no_public_api_access].every(v=>v===true))return false;
 const f=row.fixture;return f?.run_id===c.run&&f?.mission==="fictional-read-only-learner-v3"&&[f.exact_accounts,f.exact_campuses,f.exact_notices,f.exact_opportunities,f.exact_xp,f.exact_inbox].every(v=>v===true);
 }catch{return false}
}
