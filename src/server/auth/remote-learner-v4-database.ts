import "server-only";
import type {Pool} from "pg";
import {isUuid} from "@/domain/identifiers/uuid";
import type {RemoteHostedTestContract} from "@/server/config/remote-hosted-proof-contract";
import type {LocalHostedTestContract} from "@/server/config/local-hosted-proof-contract";
import {buildFictionalRemoteLearnerManifest} from "@/domain/content/fictional-remote-learner-manifest";
import {materializeRemoteLearnerV4,REMOTE_LEARNER_V4_MISSION,LOCAL_V4_SITE_ID,LOCAL_V4_PROVIDER_PROJECT,type V4Anchor,type V4Manifest} from "@/domain/content/fictional-remote-learner-v4";
type Query=Pick<Pool,"query">;
type V4Identity=Readonly<{run:string;role:string;database:string;origin:string;siteId:string;sourceCommit:string;providerProject:string;anchorSha256:string;learnerRevision:"fictional-v4"}>;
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
 
const catalog=`with expected_tables(schema_name,table_name) as (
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
    has_schema_privilege(current_user,'campushub_inbox_proof','USAGE') and not exists(select 1 from pg_roles api where api.rolname in ('anon','authenticated','service_role') and has_schema_privilege(api.oid,'campushub_inbox_proof','USAGE'))
    and not exists(select 1 from actual a cross join lateral aclexplode(coalesce(a.relacl,acldefault('r',a.relowner))) acl where acl.grantee=r.oid and acl.is_grantable) exact_reads,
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
`;
// Exact SQL projection: timestamp strings are UTC microsecond precision regardless of the session timezone.
const ts=(alias:string,column:string)=>"to_char("+alias+"."+column+" at time zone 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"')";
const normalized=(alias:string,columns:readonly string[])=>"to_jsonb("+alias+") || jsonb_build_object("+columns.map(c=>"'"+c+"',"+ts(alias,c)).join(",")+")";
function anchorProjection(){return "jsonb_build_object('slug',t.slug,'tenant_id',t.id,'campus_id',ca.id,'membership_id',m.id,'event_id',e.id,'tenant',"+normalized("t",["created_at","updated_at"])+",'campus',"+normalized("ca",["created_at","updated_at"])+",'event',"+normalized("e",["starts_at","ends_at","created_at","updated_at","cancellation_retention_until"])+",'history',"+normalized("h",["starts_at","ends_at","postponed_from_starts_at","occurred_at","cancellation_retention_until"])+")";}
function anchorQuery(params:Readonly<{slugs:string;emails:string;receipts:string;marker:boolean}>){
 return "select "+anchorProjection()+" anchor from "+(params.marker?"valid_marker vm cross join ":"")+"tenants t join memberships m on m.tenant_id=t.id join campuses ca on ca.tenant_id=t.id and ca.id=m.campus_id "+
 "join auth_users u on u.id::text=m.identity_subject_id join campushub_inbox_proof.receipts n on n.tenant_id=t.id and n.membership_id=m.id "+
 "join events e on e.id=n.event_id and e.tenant_id=t.id and e.campus_id=ca.id join event_lifecycle_history h on h.tenant_id=e.tenant_id and h.event_id=e.id and h.sequence=1 and h.event_version=e.version "+
 "where t.slug=any("+params.slugs+"::text[]) and u.email=substring(t.slug from 8)||'@example.invalid' and u.email=any("+params.emails+"::text[]) "+
 "and n.id=case when t.slug=("+params.slugs+"::text[])[1] then ("+params.receipts+"::uuid[])[1] else ("+params.receipts+"::uuid[])[2] end "+
 "and n.kind='event_changed' and n.source_version=e.version and m.lifecycle='verified' and m.assurance_level='L2' and m.campus_provenance='institution_verified' and m.academic_year is null and m.academic_year_provenance='optional' "+
 "and u.email_verified and not u.two_factor_enabled and exists(select 1 from tenant_module_states ms where ms.tenant_id=t.id and ms.module='event' and ms.enabled) order by t.slug";
}
function scopeParams(run:string){
 const f=buildFictionalRemoteLearnerManifest(run);if(!f)return null;
 return {slugs:["hosted-alpha-"+run,"hosted-beta-"+run],emails:["alpha-"+run+"@example.invalid","beta-"+run+"@example.invalid"],receipts:f.receipts.map(x=>x.id)};
}
/** Pure owner rehearsal query specification; no connection or data read here.
 * The caller must first verify the isolated local owner and exact v3 marker. */
export function v4OwnerAnchorQuery(run:string){
 const s=scopeParams(run);if(!s)return null;
 return {sql:anchorQuery({slugs:"$1",emails:"$2",receipts:"$3",marker:false}),params:[s.slugs,s.emails,s.receipts]};
}
const runtimeTables=[["public.tenants","tenants"],["public.campuses","campuses"],["public.events","events"],["public.event_lifecycle_history","event_lifecycle_history"],
 ["public.publications","publications"],["public.publication_audience_criteria","publication_audience_criteria"],["public.opportunities","opportunities"],["public.opp_audience_criteria","opp_audience_criteria"],
 ["public.event_rsvps","event_rsvps"],["public.xp_ledger_entries","xp_ledger_entries"],["campushub_inbox_proof.receipts","receipts"]] as const;
async function exactRows(q:Query,c:V4Identity,m:V4Manifest){
 const checks=runtimeTables.map(([table],i)=>{
  const actual="select to_jsonb(r) from "+table+" r",wanted="select to_jsonb(r) from jsonb_populate_recordset(null::"+table+",$"+(i+8)+"::jsonb) r";
  return "not exists(("+actual+" except all "+wanted+") union all ("+wanted+" except all "+actual+"))";
 });
 const r=await q.query("select case when current_database()::text=$1 and current_user::text=$2 and session_user::text=$2 and "+
  "(select count(*)=1 and bool_and(run_id=$3 and mission=$4 and site_id=$5 and source_commit=$6 and provider_project=$7) is true from campushub_hosted_fixture.admission) then ("+checks.join(" and ")+") else false end exact",
  [c.database,c.role,c.run,REMOTE_LEARNER_V4_MISSION,c.siteId,c.sourceCommit,c.providerProject,...runtimeTables.map(([,key])=>JSON.stringify(m.next[key]))]);
 return r.rows.length===1&&r.rows[0]?.exact===true;
}
function identityOK(c:V4Identity){
 return c.learnerRevision==="fictional-v4"&&/^[a-f0-9]{16}$/.test(c.run)&&isUuid(c.siteId)&&/^[a-f0-9]{40}$/.test(c.sourceCommit)&&/^[a-z0-9][a-z0-9-]{3,62}[a-z0-9]$/.test(c.providerProject)&&/^[a-f0-9]{64}$/.test(c.anchorSha256);
}
async function verifyV4(q:Query,c:V4Identity):Promise<boolean>{
 if(!identityOK(c))return false;
 const s=scopeParams(c.run);if(!s)return false;
 try{
  const suffix="with valid_marker as materialized(select min(run_id::text) run_id,min(mission::text) mission from campushub_hosted_fixture.admission having count(*)=1 and bool_and(run_id::text=$5::text and mission::text=$14::text and site_id::text=$11::text and source_commit::text=$12::text and provider_project::text=$13::text) is true), own as materialized ("+
   anchorQuery({slugs:"$6",emails:"$7",receipts:"$8",marker:true})+") "+
   "select jsonb_build_object('run_id',run_id,'mission',mission,'anchors',(select jsonb_agg(anchor order by anchor->>'slug') from own),"+
   "'exact_scope', (select count(*)=2 from own) and (select count(*)=2 from auth_users where email=any($10::text[]) and email_verified and not two_factor_enabled) "+
   "and (select count(*)=2 from auth_users) and (select count(*)=2 from auth_accounts) and (select count(*)=0 from auth_two_factors) and (select count(*)=0 from auth_verifications) "+
   "and (select count(*)=0 from role_grants) and (select count(*)=2 from memberships) and (select count(*)=2 from tenant_module_states where module='event' and enabled) "+
   "and (select count(*)=2 from tenant_module_states) and (select count(*)=0 from guild_terms) and (select count(*)=0 from event_audience_criteria) "+
   "and (select count(*)=0 from organisers) and (select count(*)=0 from academic_divisions) and (select count(*)=0 from programmes) "+
   "and (select count(*)=0 from residences) and (select count(*)=0 from tenant_academic_year_config)) from valid_marker) else null end fixture from catalog c";
  // The existing reviewed catalog query and parameters $1..$5 and $10..$14 stay exact.
  // $9 is explicitly typed in a harmless equality, because $6..$8 are the new arrays.
  const typed=suffix.replace("mission::text=$14::text","mission::text=$14::text and $9::text='v4'");
  const r=await q.query(catalog+typed,[publicTables,readTables,c.database,c.role,c.run,s.slugs,s.emails,s.receipts,"v4",s.emails,c.siteId,c.sourceCommit,c.providerProject,REMOTE_LEARNER_V4_MISSION]);
  const row=r.rows[0];
  if(r.rows.length!==1||row?.db!==c.database||row.role!==c.role||row.login!==c.role||![row.restricted,row.no_role_membership,row.no_create_or_ownership,row.no_privileged_execution,row.exact_tables,row.exact_policies,row.exact_reads,row.read_only_domain,row.narrow_session_write,row.no_public_api_access].every(v=>v===true))return false;
  const f=row.fixture;
  if(f?.run_id!==c.run||f?.mission!==REMOTE_LEARNER_V4_MISSION||f.exact_scope!==true||!Array.isArray(f.anchors))return false;
  const m=materializeRemoteLearnerV4(c.run,f.anchors,"v4",c.anchorSha256);
  return m!==null&&await exactRows(q,c,m);
 }catch{return false;}
}
export async function verifyRemoteLearnerV4Database(q:Query,c:RemoteHostedTestContract){
 if(c.learnerRevision!=="fictional-v4"||!c.anchorSha256||c.role!=="campushub_stage_student_"+c.run||(c.database!=="postgres"&&c.database!=="campushub_stage_"+c.run)||!/^https:\/\/campushub-[a-z0-9-]+\.netlify\.app$/.test(c.origin))return false;
 return verifyV4(q,{...c,learnerRevision:"fictional-v4",anchorSha256:c.anchorSha256});
}
export async function verifyLocalLearnerV4Database(q:Query,c:LocalHostedTestContract){
 if(c.learnerRevision!=="fictional-v4"||!c.v4SourceCommit||!c.anchorSha256||c.learnerReadOnly!==true||c.role!=="campushub_hosted_student_"+c.run||c.database!=="campushub_hosted_local_"+c.run+"_auth_test"||!/^https:\/\/127\.0\.0\.1:\d+$/.test(c.origin))return false;
 return verifyV4(q,{...c,siteId:LOCAL_V4_SITE_ID,providerProject:LOCAL_V4_PROVIDER_PROJECT,sourceCommit:c.v4SourceCommit,learnerRevision:"fictional-v4",anchorSha256:c.anchorSha256});
}
