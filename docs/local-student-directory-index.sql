-- For the owned, disposable fictional governance QA database only.
-- Do not run against a hosted, shared or real-student database. Not a migration.
DO $mode$
BEGIN
  IF current_database() !~ '^campushub_local_governance_[a-f0-9]{16}_auth_test$' THEN
    RAISE EXCEPTION 'Directory index is scoped to the disposable governance exercise';
  END IF;
END
$mode$;

-- Same deterministic collation/expression as the directory's prefix/order key.
-- The existing memberships_tenant_identity_unique and membership primary key
-- bound the join and exact current-tenant anchor lookup.
CREATE INDEX local_student_directory_name_idx
  ON public.auth_users ((lower(btrim(name)) COLLATE "C"), id);
