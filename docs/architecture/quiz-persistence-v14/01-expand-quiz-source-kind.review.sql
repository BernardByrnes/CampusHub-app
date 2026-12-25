-- INERT A10 candidate; do not register/apply through db:migrate.
-- PostgreSQL enum expansion must be COMMITTED before Stage 02 uses the value.
ALTER TYPE public.xp_source_kind ADD VALUE 'daily_quiz_completion';
