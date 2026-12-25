-- INERT A10 candidate; not in active db:migrate journal.
-- When approved for registration, put this statement before Stage 02 in ONE
-- standard migration. Stage 02 compares enum text and has no new enum default;
-- actual writers may use the new enum literal only after migration commits.
ALTER TYPE public.xp_source_kind ADD VALUE 'daily_quiz_completion';

--> statement-breakpoint
-- INERT V1.4 Quiz candidate, review source ONLY. Stage 01 precedes Stage 02
-- in the same ordinary Drizzle transaction. No new enum value is consumed
-- before commit: compare source_kind::text, no new enum default.
-- Not active journal/schema barrel; never execute on existing or production DB.
-- No ACL, actual bank/void/session/provider authority or cleanup role granted.
ALTER TABLE public.xp_source_claims DROP CONSTRAINT xp_source_claims_rule_shape,
 ADD CONSTRAINT xp_source_claims_rule_shape CHECK (rule_id IN ('verification.complete','profile.field','poll.participation','event.rsvp','quiz.participation','quiz.accuracy','streak.milestone','quiz.completion') AND rule_version>=1),
 ADD CONSTRAINT quiz_claim_kind_shape CHECK ((source_kind::text='daily_quiz_completion')=(rule_id='quiz.completion') AND (source_kind::text<>'daily_quiz_completion' OR (source_occurrence='initial_eligible_quiz_day_completion' AND rule_version=1)));
ALTER TABLE public.xp_ledger_entries DROP CONSTRAINT xp_ledger_entries_rule_shape,
 ADD CONSTRAINT xp_ledger_entries_rule_shape CHECK (rule_id IN ('verification.complete','profile.field','poll.participation','event.rsvp','quiz.participation','quiz.accuracy','streak.milestone','quiz.completion') AND rule_version>=1),
 ADD CONSTRAINT quiz_ledger_kind_shape CHECK ((source_kind::text='daily_quiz_completion')=(rule_id='quiz.completion') AND (source_kind::text<>'daily_quiz_completion' OR (source_occurrence='initial_eligible_quiz_day_completion' AND rule_version=1 AND request_idempotency_key_digest IS NULL)));

CREATE TABLE public.quiz_editions (
 tenant_id uuid NOT NULL REFERENCES public.tenants(id), id uuid NOT NULL,
 local_day date NOT NULL, timezone text NOT NULL, opens_at timestamptz NOT NULL, closes_at timestamptz NOT NULL,
 current_snapshot_id uuid NOT NULL, current_snapshot_revision int NOT NULL CHECK(current_snapshot_revision>0),
 PRIMARY KEY (tenant_id,id), UNIQUE(tenant_id,local_day), UNIQUE(tenant_id,id,local_day),
 CHECK (opens_at=(local_day::timestamp AT TIME ZONE timezone) AND closes_at=((local_day+1)::timestamp AT TIME ZONE timezone) AND closes_at>opens_at)
);
CREATE TABLE public.quiz_snapshots (
 tenant_id uuid NOT NULL, edition_id uuid NOT NULL, id uuid NOT NULL, revision int NOT NULL CHECK(revision>0),
 PRIMARY KEY (tenant_id,edition_id,id), UNIQUE(tenant_id,edition_id,revision), UNIQUE(tenant_id,edition_id,id,revision),
 FOREIGN KEY (tenant_id,edition_id) REFERENCES public.quiz_editions(tenant_id,id)
);
ALTER TABLE public.quiz_editions ADD CONSTRAINT quiz_edition_current_snapshot_fk FOREIGN KEY(tenant_id,id,current_snapshot_id,current_snapshot_revision)
 REFERENCES public.quiz_snapshots(tenant_id,edition_id,id,revision) DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE public.quiz_snapshot_items (
 tenant_id uuid NOT NULL, edition_id uuid NOT NULL, snapshot_id uuid NOT NULL,
 slot int NOT NULL CHECK(slot BETWEEN 1 AND 5), source_question_id uuid NOT NULL, source_version int NOT NULL CHECK(source_version>0),
 question_id uuid NOT NULL, question_text text NOT NULL CHECK(btrim(question_text)<>''),
 option_a uuid NOT NULL, option_b uuid NOT NULL, option_c uuid NOT NULL, option_d uuid, correct_option uuid NOT NULL,
 option_a_text text NOT NULL CHECK(btrim(option_a_text)<>''), option_b_text text NOT NULL CHECK(btrim(option_b_text)<>''), option_c_text text NOT NULL CHECK(btrim(option_c_text)<>''), option_d_text text,
 CHECK ((option_d IS NULL AND option_d_text IS NULL) OR (option_d IS NOT NULL AND option_d_text IS NOT NULL AND btrim(option_d_text)<>'')),
 CHECK (btrim(option_a_text)<>btrim(option_b_text) AND btrim(option_a_text)<>btrim(option_c_text) AND btrim(option_b_text)<>btrim(option_c_text)
        AND (option_d_text IS NULL OR (btrim(option_d_text)<>btrim(option_a_text) AND btrim(option_d_text)<>btrim(option_b_text) AND btrim(option_d_text)<>btrim(option_c_text)))),
 PRIMARY KEY(tenant_id,edition_id,snapshot_id,slot),
 UNIQUE(tenant_id,edition_id,snapshot_id,source_question_id), UNIQUE(tenant_id,edition_id,snapshot_id,question_id),
 FOREIGN KEY(tenant_id,edition_id,snapshot_id) REFERENCES public.quiz_snapshots(tenant_id,edition_id,id),
 CHECK(option_a<>option_b AND option_a<>option_c AND option_b<>option_c AND
       (option_d IS NULL OR (option_d<>option_a AND option_d<>option_b AND option_d<>option_c))),
 CHECK(correct_option IN(option_a,option_b,option_c) OR (option_d IS NOT NULL AND correct_option=option_d))
);
CREATE FUNCTION public.quiz_require_five() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (SELECT count(*) FROM public.quiz_snapshot_items WHERE tenant_id=NEW.tenant_id AND edition_id=NEW.edition_id AND snapshot_id=NEW.id)<>5
 THEN RAISE EXCEPTION 'quiz snapshot requires exactly five distinct items' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER quiz_snapshot_requires_five AFTER INSERT ON public.quiz_snapshots
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.quiz_require_five();
CREATE FUNCTION public.quiz_guard_edition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'quiz logical edition cannot delete' USING ERRCODE='23514'; END IF;
 IF ROW(OLD.tenant_id,OLD.id,OLD.local_day,OLD.timezone,OLD.opens_at,OLD.closes_at)
 IS DISTINCT FROM ROW(NEW.tenant_id,NEW.id,NEW.local_day,NEW.timezone,NEW.opens_at,NEW.closes_at)
 OR NEW.current_snapshot_revision<=OLD.current_snapshot_revision OR NEW.current_snapshot_id=OLD.current_snapshot_id
 THEN RAISE EXCEPTION 'quiz edition identity immutable; snapshot pointer only advances' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER quiz_edition_guard BEFORE UPDATE OR DELETE ON public.quiz_editions FOR EACH ROW EXECUTE FUNCTION public.quiz_guard_edition();
CREATE TRIGGER quiz_snapshot_immutable BEFORE UPDATE OR DELETE ON public.quiz_snapshots FOR EACH ROW EXECUTE FUNCTION public.xp_immutable_row_reject_mutation();
CREATE TRIGGER quiz_item_immutable BEFORE UPDATE OR DELETE ON public.quiz_snapshot_items FOR EACH ROW EXECUTE FUNCTION public.xp_immutable_row_reject_mutation();

CREATE TABLE public.quiz_attempts (
 tenant_id uuid NOT NULL, membership_id uuid NOT NULL, id uuid NOT NULL,
 edition_id uuid NOT NULL, edition_day date NOT NULL, current_generation int NOT NULL CHECK(current_generation>0),
 PRIMARY KEY(tenant_id,membership_id,id), UNIQUE(tenant_id,membership_id,edition_day),
 UNIQUE(tenant_id,membership_id,id,edition_id),
 FOREIGN KEY(tenant_id,membership_id) REFERENCES public.memberships(tenant_id,id),
 FOREIGN KEY(tenant_id,edition_id,edition_day) REFERENCES public.quiz_editions(tenant_id,id,local_day)
);
CREATE TABLE public.quiz_attempt_generations (
 tenant_id uuid NOT NULL, membership_id uuid NOT NULL, source_id uuid NOT NULL, edition_id uuid NOT NULL,
 generation int NOT NULL CHECK(generation>0), attempt_id uuid NOT NULL,
 snapshot_id uuid NOT NULL, snapshot_revision int NOT NULL CHECK(snapshot_revision>0),
 version int NOT NULL CHECK(version>0), started_at timestamptz NOT NULL,
 state text NOT NULL CHECK(state IN('open','completed','voided')),
 snapshot_key_id uuid NOT NULL, snapshot_mac text NOT NULL CHECK(snapshot_mac~'^[0-9a-f]{64}$'),
 completed_version int, accepted_at timestamptz, award_day date, correct int, potential_xp int, credited_xp int,
 receipt_issued boolean NOT NULL DEFAULT false,
 PRIMARY KEY(tenant_id,membership_id,source_id,generation), UNIQUE(tenant_id,membership_id,source_id,edition_id,generation),
 UNIQUE(tenant_id,membership_id,source_id,attempt_id), UNIQUE(tenant_id,membership_id,source_id,generation,completed_version),
 UNIQUE(tenant_id,membership_id,source_id,generation,completed_version,accepted_at),
 FOREIGN KEY(tenant_id,membership_id,source_id,edition_id) REFERENCES public.quiz_attempts(tenant_id,membership_id,id,edition_id),
 FOREIGN KEY(tenant_id,edition_id,snapshot_id,snapshot_revision) REFERENCES public.quiz_snapshots(tenant_id,edition_id,id,revision),
 CHECK ((completed_version IS NULL AND accepted_at IS NULL AND award_day IS NULL AND correct IS NULL AND potential_xp IS NULL AND credited_xp IS NULL AND NOT receipt_issued AND state<>'completed')
 OR (completed_version IS NOT NULL AND completed_version>1 AND completed_version<=version AND accepted_at IS NOT NULL AND award_day IS NOT NULL AND correct IS NOT NULL AND correct BETWEEN 0 AND 5 AND potential_xp IS NOT NULL AND potential_xp=5+correct AND credited_xp IS NOT NULL AND credited_xp IN(0,potential_xp)
 AND state<>'open' AND (state<>'completed' OR completed_version=version)))
);
ALTER TABLE public.quiz_attempts ADD CONSTRAINT quiz_current_generation_fk FOREIGN KEY(tenant_id,membership_id,id,edition_id,current_generation)
 REFERENCES public.quiz_attempt_generations(tenant_id,membership_id,source_id,edition_id,generation) DEFERRABLE INITIALLY DEFERRED;
-- Persisted day/version/time must agree with the immutable edition; the
-- transaction still must obtain trusted current DB time after all waits.
CREATE FUNCTION public.quiz_validate_generation_time() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE e public.quiz_editions%ROWTYPE; a public.quiz_attempts%ROWTYPE; p public.quiz_attempt_generations%ROWTYPE;
BEGIN
 -- Actual application transaction must acquire these rows in edition→source
 -- order before touching a generation. The guard also binds structural facts
 -- on direct SQL and prevents a concurrent pointer change before commit.
 SELECT * INTO e FROM public.quiz_editions WHERE tenant_id=NEW.tenant_id AND id=NEW.edition_id FOR SHARE;
 IF NOT FOUND OR NEW.started_at<e.opens_at OR NEW.started_at>=e.closes_at
 OR (NEW.accepted_at IS NOT NULL AND (NEW.accepted_at<NEW.started_at OR NEW.accepted_at>e.closes_at+interval '15 minutes'
 OR NEW.award_day<>(NEW.accepted_at AT TIME ZONE e.timezone)::date))
 THEN RAISE EXCEPTION 'quiz generation clock or accepted day mismatch' USING ERRCODE='23514'; END IF;
 IF TG_OP='INSERT' OR (NEW.completed_version IS NOT NULL AND OLD.completed_version IS NULL) THEN
  SELECT * INTO a FROM public.quiz_attempts WHERE tenant_id=NEW.tenant_id AND membership_id=NEW.membership_id
   AND id=NEW.source_id AND edition_id=NEW.edition_id FOR SHARE;
  IF NOT FOUND OR NEW.snapshot_id<>e.current_snapshot_id OR NEW.snapshot_revision<>e.current_snapshot_revision
  THEN RAISE EXCEPTION 'quiz exact current source/snapshot required' USING ERRCODE='23514'; END IF;
  IF TG_OP='INSERT' THEN
   IF NEW.state<>'open' OR NEW.receipt_issued OR NEW.completed_version IS NOT NULL
   THEN RAISE EXCEPTION 'quiz initial generation must be open' USING ERRCODE='23514'; END IF;
   IF NEW.generation=1 THEN
    IF a.current_generation<>1 OR NEW.version<>1
    THEN RAISE EXCEPTION 'quiz first generation/version must be one' USING ERRCODE='23514'; END IF;
   ELSE
    SELECT * INTO p FROM public.quiz_attempt_generations WHERE tenant_id=NEW.tenant_id AND membership_id=NEW.membership_id
     AND source_id=NEW.source_id AND generation=NEW.generation-1 FOR SHARE;
    IF NOT FOUND OR a.current_generation<>NEW.generation-1 OR p.state<>'voided'
     OR NEW.snapshot_revision<=p.snapshot_revision OR NEW.version::bigint<>p.version::bigint+1
    THEN RAISE EXCEPTION 'quiz generation requires exact voided predecessor' USING ERRCODE='23514'; END IF;
   END IF;
  ELSIF a.current_generation<>NEW.generation
  THEN RAISE EXCEPTION 'quiz first completion requires current generation' USING ERRCODE='23514'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER quiz_generation_time BEFORE INSERT OR UPDATE ON public.quiz_attempt_generations FOR EACH ROW EXECUTE FUNCTION public.quiz_validate_generation_time();
CREATE FUNCTION public.quiz_require_generation_pointer() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.quiz_attempts a WHERE a.tenant_id=NEW.tenant_id AND a.membership_id=NEW.membership_id
 AND a.id=NEW.source_id AND a.edition_id=NEW.edition_id AND a.current_generation=NEW.generation)
 THEN RAISE EXCEPTION 'quiz generation must advance exact source pointer atomically' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER quiz_generation_pointer_required AFTER INSERT ON public.quiz_attempt_generations
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.quiz_require_generation_pointer();

-- Short-lived private receipt: independent purpose key ID from snapshot MAC.
-- A permanent one-way non-content issuance marker in the aggregate prevents
-- reinsertion after deletion, but there is NO aggregate→receipt FK.
CREATE TABLE public.quiz_retry_receipts (
 tenant_id uuid NOT NULL, membership_id uuid NOT NULL, source_id uuid NOT NULL,
 generation int NOT NULL, completed_version int NOT NULL, accepted_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 receipt_key uuid NOT NULL, receipt_key_id uuid NOT NULL,
 intent_mac text NOT NULL CHECK(intent_mac~'^[0-9a-f]{64}$'),
 PRIMARY KEY(tenant_id,membership_id,source_id,generation),
 FOREIGN KEY(tenant_id,membership_id,source_id,generation,completed_version,accepted_at)
 REFERENCES public.quiz_attempt_generations(tenant_id,membership_id,source_id,generation,completed_version,accepted_at),
 CHECK(expires_at=accepted_at+interval '48 hours')
);
CREATE TABLE public.quiz_completion_sources (
 tenant_id uuid NOT NULL, membership_id uuid NOT NULL, source_id uuid NOT NULL, generation int NOT NULL, completed_version int NOT NULL,
 claim_id uuid NOT NULL, ledger_id uuid NOT NULL,
 entry_type public.xp_ledger_entry_type NOT NULL CHECK(entry_type IN('award','capped_award')),
 awarded_before int NOT NULL CHECK(awarded_before BETWEEN 0 AND 50),
 rule_id text NOT NULL DEFAULT 'quiz.completion' CHECK(rule_id='quiz.completion'),
 rule_version int NOT NULL DEFAULT 1 CHECK(rule_version=1),
 source_kind public.xp_source_kind NOT NULL CHECK(source_kind::text='daily_quiz_completion'),
 source_occurrence text NOT NULL DEFAULT 'initial_eligible_quiz_day_completion' CHECK(source_occurrence='initial_eligible_quiz_day_completion'),
 PRIMARY KEY(tenant_id,membership_id,source_id), UNIQUE(tenant_id,claim_id), UNIQUE(tenant_id,ledger_id),
 FOREIGN KEY(tenant_id,membership_id,source_id,generation,completed_version)
 REFERENCES public.quiz_attempt_generations(tenant_id,membership_id,source_id,generation,completed_version) DEFERRABLE INITIALLY DEFERRED,
 FOREIGN KEY(tenant_id,claim_id,membership_id,ledger_id,entry_type,rule_id,rule_version,source_kind,source_id,source_occurrence)
 REFERENCES public.xp_source_claims(tenant_id,id,membership_id,canonical_ledger_entry_id,expected_entry_type,rule_id,rule_version,source_kind,source_reference_id,source_occurrence) DEFERRABLE INITIALLY DEFERRED
);
CREATE TRIGGER quiz_typed_immutable BEFORE UPDATE OR DELETE ON public.quiz_completion_sources FOR EACH ROW EXECUTE FUNCTION public.xp_immutable_row_reject_mutation();
CREATE FUNCTION public.quiz_require_typed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.source_kind::text='daily_quiz_completion' AND NOT EXISTS(
  SELECT 1 FROM public.quiz_completion_sources p WHERE p.tenant_id=NEW.tenant_id AND p.membership_id=NEW.membership_id AND p.source_id=NEW.source_reference_id AND p.claim_id=NEW.id)
 THEN RAISE EXCEPTION 'quiz requires typed logical source' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER quiz_claim_requires_typed AFTER INSERT ON public.xp_source_claims
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.quiz_require_typed();
CREATE FUNCTION public.quiz_check_typed_result() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.quiz_attempt_generations g
 JOIN public.xp_ledger_entries l ON l.tenant_id=g.tenant_id AND l.membership_id=g.membership_id
 WHERE g.tenant_id=NEW.tenant_id AND g.membership_id=NEW.membership_id AND g.source_id=NEW.source_id AND g.generation=NEW.generation
 AND g.completed_version=NEW.completed_version AND l.id=NEW.ledger_id AND l.source_claim_id=NEW.claim_id AND
 l.amount=g.credited_xp AND l.tenant_day=g.award_day AND l.occurred_at=g.accepted_at AND
 ((NEW.entry_type='award' AND g.credited_xp=g.potential_xp AND NEW.awarded_before+g.potential_xp<=50) OR (NEW.entry_type='capped_award' AND g.credited_xp=0 AND NEW.awarded_before+g.potential_xp>50)))
 THEN RAISE EXCEPTION 'quiz result/ledger day, amount or lineage mismatch' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER quiz_typed_result AFTER INSERT ON public.quiz_completion_sources
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.quiz_check_typed_result();
CREATE FUNCTION public.quiz_require_completion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.completed_version IS NOT NULL AND NOT EXISTS(
  SELECT 1 FROM public.quiz_completion_sources c WHERE c.tenant_id=NEW.tenant_id AND c.membership_id=NEW.membership_id AND c.source_id=NEW.source_id
  AND ((c.generation=NEW.generation AND c.completed_version=NEW.completed_version) OR (c.generation<NEW.generation AND NEW.credited_xp=0)))
 THEN RAISE EXCEPTION 'quiz complete result lacks once-only typed claim' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER quiz_generation_requires_claim AFTER INSERT OR UPDATE ON public.quiz_attempt_generations
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.quiz_require_completion();
-- Terminal evidence may only be marked void by the synthetic test lineage;
-- the original aggregate, receipt and accepted source facts stay immutable.
CREATE FUNCTION public.quiz_guard_generation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'quiz generation cannot delete' USING ERRCODE='23514'; END IF;
 IF ROW(OLD.tenant_id,OLD.membership_id,OLD.source_id,OLD.edition_id,OLD.generation,OLD.attempt_id,OLD.snapshot_id,OLD.snapshot_revision,OLD.started_at,OLD.snapshot_key_id,OLD.snapshot_mac)
 IS DISTINCT FROM ROW(NEW.tenant_id,NEW.membership_id,NEW.source_id,NEW.edition_id,NEW.generation,NEW.attempt_id,NEW.snapshot_id,NEW.snapshot_revision,NEW.started_at,NEW.snapshot_key_id,NEW.snapshot_mac)
 THEN RAISE EXCEPTION 'quiz immutable generation facts' USING ERRCODE='23514'; END IF;
 -- One metadata bit only: the first exact receipt insert in the finalization
 -- transaction records issuance once. The marker retains no answers/key/MAC.
 IF NOT OLD.receipt_issued AND NEW.receipt_issued AND OLD.state='completed' AND
 ROW(OLD.state,OLD.version,OLD.completed_version,OLD.accepted_at,OLD.award_day,OLD.correct,OLD.potential_xp,OLD.credited_xp)
 IS NOT DISTINCT FROM ROW(NEW.state,NEW.version,NEW.completed_version,NEW.accepted_at,NEW.award_day,NEW.correct,NEW.potential_xp,NEW.credited_xp)
 THEN RETURN NEW; END IF;
 IF NEW.receipt_issued IS DISTINCT FROM OLD.receipt_issued
 OR NEW.version::bigint<>OLD.version::bigint+1 OR OLD.state='voided' OR (OLD.state='completed' AND NEW.state<>'voided')
 OR (OLD.state='open' AND NEW.state NOT IN('completed','voided'))
 OR (OLD.state='open' AND NEW.state='voided' AND NEW.completed_version IS NOT NULL)
 OR (OLD.completed_version IS NOT NULL AND ROW(OLD.completed_version,OLD.accepted_at,OLD.award_day,OLD.correct,OLD.potential_xp,OLD.credited_xp)
 IS DISTINCT FROM ROW(NEW.completed_version,NEW.accepted_at,NEW.award_day,NEW.correct,NEW.potential_xp,NEW.credited_xp))
 THEN RAISE EXCEPTION 'quiz immutable generation facts' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER quiz_generation_guard BEFORE UPDATE OR DELETE ON public.quiz_attempt_generations FOR EACH ROW EXECUTE FUNCTION public.quiz_guard_generation();

CREATE FUNCTION public.quiz_issue_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 UPDATE public.quiz_attempt_generations SET receipt_issued=true
 WHERE tenant_id=NEW.tenant_id AND membership_id=NEW.membership_id AND source_id=NEW.source_id
 AND generation=NEW.generation AND completed_version=NEW.completed_version AND accepted_at=NEW.accepted_at
 AND state='completed' AND NOT receipt_issued AND snapshot_key_id<>NEW.receipt_key_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'quiz receipt requires exact newly completed generation and independent key' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER quiz_receipt_issue BEFORE INSERT ON public.quiz_retry_receipts FOR EACH ROW EXECUTE FUNCTION public.quiz_issue_receipt();
CREATE TRIGGER quiz_receipt_immutable BEFORE UPDATE ON public.quiz_retry_receipts FOR EACH ROW EXECUTE FUNCTION public.xp_immutable_row_reject_mutation();

CREATE FUNCTION public.quiz_require_initial_receipt() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 -- Check only the transition that first creates a terminal result. Later
 -- lawful physical removal must not invalidate the immutable score/XP.
 IF NEW.completed_version IS NOT NULL AND (TG_OP='INSERT' OR OLD.completed_version IS NULL)
 AND NOT EXISTS(SELECT 1 FROM public.quiz_attempt_generations g JOIN public.quiz_retry_receipts r
 ON r.tenant_id=g.tenant_id AND r.membership_id=g.membership_id AND r.source_id=g.source_id AND r.generation=g.generation
 WHERE g.tenant_id=NEW.tenant_id AND g.membership_id=NEW.membership_id AND g.source_id=NEW.source_id
 AND g.generation=NEW.generation AND g.completed_version=NEW.completed_version AND g.receipt_issued
 AND r.completed_version=g.completed_version AND r.accepted_at=g.accepted_at)
 THEN RAISE EXCEPTION 'quiz finalization requires initial private receipt atomically' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE CONSTRAINT TRIGGER quiz_initial_receipt_required AFTER INSERT OR UPDATE ON public.quiz_attempt_generations
 DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.quiz_require_initial_receipt();

CREATE FUNCTION public.quiz_guard_source() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.current_generation<>1 THEN RAISE EXCEPTION 'quiz first logical generation must be one' USING ERRCODE='23514'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'quiz logical source cannot delete' USING ERRCODE='23514'; END IF;
 IF ROW(OLD.tenant_id,OLD.membership_id,OLD.id,OLD.edition_id,OLD.edition_day)
 IS DISTINCT FROM ROW(NEW.tenant_id,NEW.membership_id,NEW.id,NEW.edition_id,NEW.edition_day)
 OR NEW.current_generation::bigint<>OLD.current_generation::bigint+1
 OR NOT EXISTS(SELECT 1 FROM public.quiz_attempt_generations p JOIN public.quiz_attempt_generations n
 ON n.tenant_id=p.tenant_id AND n.membership_id=p.membership_id AND n.source_id=p.source_id
 WHERE p.tenant_id=OLD.tenant_id AND p.membership_id=OLD.membership_id AND p.source_id=OLD.id
 AND p.generation=OLD.current_generation AND p.state='voided' AND n.generation=NEW.current_generation
 AND n.snapshot_revision>p.snapshot_revision AND n.version::bigint=p.version::bigint+1 AND n.state='open')
 THEN RAISE EXCEPTION 'quiz current generation must advance verified lineage' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER quiz_source_guard BEFORE INSERT OR UPDATE OR DELETE ON public.quiz_attempts FOR EACH ROW EXECUTE FUNCTION public.quiz_guard_source();

-- Same existing XP append-only statement guard, without blocking an exact
-- later lawful receipt DELETE; no role or cleanup capability is granted.
CREATE TRIGGER quiz_editions_reject_truncate BEFORE TRUNCATE ON public.quiz_editions
 FOR EACH STATEMENT EXECUTE FUNCTION public.xp_immutable_row_reject_mutation();
CREATE TRIGGER quiz_snapshots_reject_truncate BEFORE TRUNCATE ON public.quiz_snapshots
 FOR EACH STATEMENT EXECUTE FUNCTION public.xp_immutable_row_reject_mutation();
CREATE TRIGGER quiz_snapshot_items_reject_truncate BEFORE TRUNCATE ON public.quiz_snapshot_items
 FOR EACH STATEMENT EXECUTE FUNCTION public.xp_immutable_row_reject_mutation();
CREATE TRIGGER quiz_attempts_reject_truncate BEFORE TRUNCATE ON public.quiz_attempts
 FOR EACH STATEMENT EXECUTE FUNCTION public.xp_immutable_row_reject_mutation();
CREATE TRIGGER quiz_attempt_generations_reject_truncate BEFORE TRUNCATE ON public.quiz_attempt_generations
 FOR EACH STATEMENT EXECUTE FUNCTION public.xp_immutable_row_reject_mutation();
CREATE TRIGGER quiz_completion_sources_reject_truncate BEFORE TRUNCATE ON public.quiz_completion_sources
 FOR EACH STATEMENT EXECUTE FUNCTION public.xp_immutable_row_reject_mutation();
CREATE TRIGGER quiz_retry_receipts_reject_truncate BEFORE TRUNCATE ON public.quiz_retry_receipts
 FOR EACH STATEMENT EXECUTE FUNCTION public.xp_immutable_row_reject_mutation();
