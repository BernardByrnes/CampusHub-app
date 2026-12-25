-- INERT A10 candidate; not in active db:migrate journal.
-- When approved for registration, put this statement before Stage 02 in ONE
-- standard migration. Stage 02 compares enum text and has no new enum default;
-- actual writers may use the new enum literal only after migration commits.
ALTER TYPE public.xp_source_kind ADD VALUE 'daily_quiz_completion';
