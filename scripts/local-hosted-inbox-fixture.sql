-- Disposable local learner-proof schema only. Never a canonical migration.
-- Run once as the owner after canonical fixture setup; do not run on a provider.
BEGIN;
DO $proof$
DECLARE
  run text := substring(current_database() from '^campushub_hosted_local_([a-f0-9]{16})_auth_test$');
  runtime text := 'campushub_hosted_student_' || run;
BEGIN
  IF run IS NULL OR inet_server_addr() IS NULL
    OR current_user::text = runtime OR current_user <> session_user
    OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = runtime AND rolcanlogin
      AND NOT (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls))
  THEN
    RAISE EXCEPTION 'Disposable learner inbox fixture identity required';
  END IF;

  CREATE SCHEMA campushub_inbox_proof;
  REVOKE ALL ON SCHEMA campushub_inbox_proof FROM PUBLIC;
  CREATE TABLE campushub_inbox_proof.receipts (
    id uuid PRIMARY KEY,
    tenant_id uuid NOT NULL,
    membership_id uuid NOT NULL,
    event_id uuid NOT NULL,
    kind text NOT NULL CHECK (kind IN ('event_changed','event_cancelled')),
    source_version integer NOT NULL CHECK (source_version > 0),
    created_at timestamptz NOT NULL,
    read_at timestamptz,
    CHECK (read_at IS NULL OR read_at >= created_at),
    UNIQUE (tenant_id,membership_id,event_id,kind,source_version),
    FOREIGN KEY (tenant_id,membership_id) REFERENCES public.memberships (tenant_id,id)
  );
  REVOKE ALL ON TABLE campushub_inbox_proof.receipts FROM PUBLIC;
  CREATE INDEX fixture_inbox_by_member ON campushub_inbox_proof.receipts
    (tenant_id,membership_id,created_at DESC,id DESC);
  CREATE INDEX fixture_inbox_unread_by_member ON campushub_inbox_proof.receipts
    (tenant_id,membership_id,created_at DESC,id DESC) WHERE read_at IS NULL;

  ALTER TABLE campushub_inbox_proof.receipts ENABLE ROW LEVEL SECURITY;
  -- The one fixture role can read the static fictional table; only the app's
  -- fresh signed membership SQL can project a student's own rows. No owner,
  -- PUBLIC, API, write grants, actions or notification senders are added.
  EXECUTE format('CREATE POLICY fictional_inbox_runtime_select ON campushub_inbox_proof.receipts FOR SELECT TO %I USING (true)', runtime);
  EXECUTE format('GRANT USAGE ON SCHEMA campushub_inbox_proof TO %I', runtime);
  EXECUTE format('GRANT SELECT ON TABLE campushub_inbox_proof.receipts TO %I', runtime);
END
$proof$;
COMMIT;
