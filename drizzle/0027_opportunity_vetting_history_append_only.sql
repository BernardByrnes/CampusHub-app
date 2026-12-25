-- Historical assessment facts are append-only during ordinary application operation.
-- This guards the linked A6 record against silent history mutation. It does not
-- authorize permanent retention, real grants or an operational redaction process.
CREATE FUNCTION "public"."opp_vetting_reject_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'opportunity_vetting_records is append-only; % is not permitted', TG_OP
    USING ERRCODE = '42501';
END;
$$;--> statement-breakpoint
CREATE TRIGGER "opp_vetting_reject_row_mutation"
BEFORE UPDATE OR DELETE ON "public"."opportunity_vetting_records"
FOR EACH ROW
EXECUTE FUNCTION "public"."opp_vetting_reject_mutation"();--> statement-breakpoint
CREATE TRIGGER "opp_vetting_reject_truncate"
BEFORE TRUNCATE ON "public"."opportunity_vetting_records"
FOR EACH STATEMENT
EXECUTE FUNCTION "public"."opp_vetting_reject_mutation"();
