-- Forward-only RSVP and Daily Quiz interoperability candidate.
-- Dispatch non-Quiz rows before planning the private Quiz query. Keep the
-- typed Quiz constraint deferred and invoker-scoped; no access grants.
CREATE OR REPLACE FUNCTION public.quiz_require_typed() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.source_kind::text<>'daily_quiz_completion' THEN
   RETURN NEW;
 END IF;
 IF NOT EXISTS(
  SELECT 1 FROM public.quiz_completion_sources p WHERE p.tenant_id=NEW.tenant_id AND p.membership_id=NEW.membership_id AND p.source_id=NEW.source_reference_id AND p.claim_id=NEW.id)
 THEN RAISE EXCEPTION 'quiz requires typed logical source' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
