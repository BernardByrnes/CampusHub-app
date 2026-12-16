CREATE TYPE "public"."opportunity_lifecycle" AS ENUM('draft', 'published', 'expired', 'under_review', 'suspended');--> statement-breakpoint
CREATE TYPE "public"."opportunity_type" AS ENUM('internship', 'scholarship', 'fellowship', 'graduate_role', 'competition', 'hackathon', 'volunteering', 'campus_role');--> statement-breakpoint
CREATE TABLE "opportunities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"type" "opportunity_type" NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"provider_name" text NOT NULL,
	"eligibility" text NOT NULL,
	"deadline" timestamp with time zone NOT NULL,
	"application_method" text NOT NULL,
	"application_url" text NOT NULL,
	"visibility" "publication_visibility" NOT NULL,
	"audience_mode" "publication_audience_mode" NOT NULL,
	"lifecycle" "opportunity_lifecycle" DEFAULT 'draft' NOT NULL,
	"publish_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opportunities_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "opportunities_version_positive" CHECK ("opportunities"."version" >= 1),
	CONSTRAINT "opportunities_text_nonempty" CHECK (char_length(btrim("opportunities"."title")) > 0 AND char_length(btrim("opportunities"."description")) > 0 AND char_length(btrim("opportunities"."provider_name")) > 0 AND char_length(btrim("opportunities"."eligibility")) > 0 AND char_length(btrim("opportunities"."application_method")) > 0),
	CONSTRAINT "opportunities_https_prefix" CHECK ("opportunities"."application_url" ~ '^https://[^[:space:]]+$'),
	CONSTRAINT "opportunities_publish_time" CHECK (("opportunities"."lifecycle" <> 'draft' OR "opportunities"."publish_at" IS NULL) AND ("opportunities"."lifecycle" NOT IN ('published', 'expired', 'under_review') OR "opportunities"."publish_at" IS NOT NULL) AND ("opportunities"."publish_at" IS NULL OR "opportunities"."publish_at" < "opportunities"."deadline"))
);
--> statement-breakpoint
CREATE TABLE "opp_audience_criteria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"opportunity_id" uuid NOT NULL,
	"dimension" "publication_audience_dimension" NOT NULL,
	"provenance_policy" "publication_audience_provenance_policy" NOT NULL,
	"campus_id" uuid,
	"academic_division_id" uuid,
	"programme_id" uuid,
	"academic_year" integer,
	"residence_target" "publication_audience_residence_target",
	"residence_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "opp_audience_criteria_payload_shape" CHECK ((
        ("opp_audience_criteria"."dimension" = 'campus' AND "opp_audience_criteria"."campus_id" IS NOT NULL AND "opp_audience_criteria"."academic_division_id" IS NULL AND "opp_audience_criteria"."programme_id" IS NULL AND "opp_audience_criteria"."academic_year" IS NULL AND "opp_audience_criteria"."residence_target" IS NULL AND "opp_audience_criteria"."residence_id" IS NULL)
        OR ("opp_audience_criteria"."dimension" = 'academic_division' AND "opp_audience_criteria"."campus_id" IS NULL AND "opp_audience_criteria"."academic_division_id" IS NOT NULL AND "opp_audience_criteria"."programme_id" IS NULL AND "opp_audience_criteria"."academic_year" IS NULL AND "opp_audience_criteria"."residence_target" IS NULL AND "opp_audience_criteria"."residence_id" IS NULL)
        OR ("opp_audience_criteria"."dimension" = 'programme' AND "opp_audience_criteria"."campus_id" IS NULL AND "opp_audience_criteria"."academic_division_id" IS NULL AND "opp_audience_criteria"."programme_id" IS NOT NULL AND "opp_audience_criteria"."academic_year" IS NULL AND "opp_audience_criteria"."residence_target" IS NULL AND "opp_audience_criteria"."residence_id" IS NULL)
        OR ("opp_audience_criteria"."dimension" = 'academic_year' AND "opp_audience_criteria"."campus_id" IS NULL AND "opp_audience_criteria"."academic_division_id" IS NULL AND "opp_audience_criteria"."programme_id" IS NULL AND "opp_audience_criteria"."academic_year" IS NOT NULL AND "opp_audience_criteria"."academic_year" >= 1 AND "opp_audience_criteria"."residence_target" IS NULL AND "opp_audience_criteria"."residence_id" IS NULL)
        OR ("opp_audience_criteria"."dimension" = 'residence' AND "opp_audience_criteria"."campus_id" IS NULL AND "opp_audience_criteria"."academic_division_id" IS NULL AND "opp_audience_criteria"."programme_id" IS NULL AND "opp_audience_criteria"."academic_year" IS NULL AND "opp_audience_criteria"."residence_target" IS NOT NULL AND (("opp_audience_criteria"."residence_target" = 'specific_residence' AND "opp_audience_criteria"."residence_id" IS NOT NULL) OR ("opp_audience_criteria"."residence_target" IN ('any_resident', 'non_resident') AND "opp_audience_criteria"."residence_id" IS NULL)))
      ))
);
--> statement-breakpoint
CREATE TABLE "opportunity_vetting_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"opportunity_id" uuid NOT NULL,
	"checked_version" integer NOT NULL,
	"checked_url" text NOT NULL,
	"actor_membership_id" uuid NOT NULL,
	"checked_at" timestamp with time zone NOT NULL,
	"provider_identity" text NOT NULL,
	"payment_requirement" text NOT NULL,
	"contact_details" text NOT NULL,
	"awarding_body" text NOT NULL,
	"domain_mismatch" boolean NOT NULL,
	"redirect" boolean NOT NULL,
	"prohibited_domain" boolean,
	"prohibited_category" boolean,
	"prohibited_behaviour" boolean,
	CONSTRAINT "opp_vetting_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "opp_vetting_version_positive" CHECK ("opportunity_vetting_records"."checked_version" >= 1),
	CONSTRAINT "opp_vetting_https_prefix" CHECK ("opportunity_vetting_records"."checked_url" ~ '^https://[^[:space:]]+$'),
	CONSTRAINT "opp_vetting_provider_values" CHECK ("opportunity_vetting_records"."provider_identity" IN ('confirmed', 'weak', 'unknown')),
	CONSTRAINT "opp_vetting_payment_values" CHECK ("opportunity_vetting_records"."payment_requirement" IN ('none', 'required', 'unknown')),
	CONSTRAINT "opp_vetting_contact_values" CHECK ("opportunity_vetting_records"."contact_details" IN ('confirmed', 'unverifiable', 'unknown')),
	CONSTRAINT "opp_vetting_awarding_values" CHECK ("opportunity_vetting_records"."awarding_body" IN ('confirmed', 'unconfirmed', 'unknown'))
);
--> statement-breakpoint
ALTER TABLE "opportunities" ADD CONSTRAINT "opportunities_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "opp_audience_criteria" ADD CONSTRAINT "opp_audience_criteria_opp_same_tenant_fk" FOREIGN KEY ("tenant_id","opportunity_id") REFERENCES "public"."opportunities"("tenant_id","id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "opp_audience_criteria" ADD CONSTRAINT "opp_audience_criteria_campus_same_tenant_fk" FOREIGN KEY ("tenant_id","campus_id") REFERENCES "public"."campuses"("tenant_id","id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "opp_audience_criteria" ADD CONSTRAINT "opp_audience_criteria_division_same_tenant_fk" FOREIGN KEY ("tenant_id","academic_division_id") REFERENCES "public"."academic_divisions"("tenant_id","id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "opp_audience_criteria" ADD CONSTRAINT "opp_audience_criteria_programme_same_tenant_fk" FOREIGN KEY ("tenant_id","programme_id") REFERENCES "public"."programmes"("tenant_id","id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "opp_audience_criteria" ADD CONSTRAINT "opp_audience_criteria_residence_same_tenant_fk" FOREIGN KEY ("tenant_id","residence_id") REFERENCES "public"."residences"("tenant_id","id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "opportunity_vetting_records" ADD CONSTRAINT "opp_vetting_opportunity_same_tenant_fk" FOREIGN KEY ("tenant_id","opportunity_id") REFERENCES "public"."opportunities"("tenant_id","id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "opportunity_vetting_records" ADD CONSTRAINT "opp_vetting_actor_same_tenant_fk" FOREIGN KEY ("tenant_id","actor_membership_id") REFERENCES "public"."memberships"("tenant_id","id") ON DELETE restrict ON UPDATE cascade;--> statement-breakpoint
CREATE INDEX "opportunities_tenant_lifecycle_deadline" ON "opportunities" USING btree ("tenant_id","lifecycle","deadline","id");--> statement-breakpoint
CREATE INDEX "opp_audience_criteria_tenant_opp" ON "opp_audience_criteria" USING btree ("tenant_id","opportunity_id","dimension","id");--> statement-breakpoint
CREATE UNIQUE INDEX "opp_audience_criteria_campus_unique" ON "opp_audience_criteria" USING btree ("tenant_id","opportunity_id","campus_id") WHERE "opp_audience_criteria"."dimension" = 'campus';--> statement-breakpoint
CREATE UNIQUE INDEX "opp_audience_criteria_division_unique" ON "opp_audience_criteria" USING btree ("tenant_id","opportunity_id","academic_division_id") WHERE "opp_audience_criteria"."dimension" = 'academic_division';--> statement-breakpoint
CREATE UNIQUE INDEX "opp_audience_criteria_programme_unique" ON "opp_audience_criteria" USING btree ("tenant_id","opportunity_id","programme_id") WHERE "opp_audience_criteria"."dimension" = 'programme';--> statement-breakpoint
CREATE UNIQUE INDEX "opp_audience_criteria_academic_year_unique" ON "opp_audience_criteria" USING btree ("tenant_id","opportunity_id","academic_year") WHERE "opp_audience_criteria"."dimension" = 'academic_year';--> statement-breakpoint
CREATE UNIQUE INDEX "opp_audience_criteria_specific_residence_unique" ON "opp_audience_criteria" USING btree ("tenant_id","opportunity_id","residence_id") WHERE "opp_audience_criteria"."dimension" = 'residence' AND "opp_audience_criteria"."residence_target" = 'specific_residence';--> statement-breakpoint
CREATE UNIQUE INDEX "opp_audience_criteria_residence_target_unique" ON "opp_audience_criteria" USING btree ("tenant_id","opportunity_id","residence_target") WHERE "opp_audience_criteria"."dimension" = 'residence' AND "opp_audience_criteria"."residence_target" IN ('any_resident', 'non_resident');--> statement-breakpoint
CREATE INDEX "opp_vetting_tenant_opp_version" ON "opportunity_vetting_records" USING btree ("tenant_id","opportunity_id","checked_version","checked_at");