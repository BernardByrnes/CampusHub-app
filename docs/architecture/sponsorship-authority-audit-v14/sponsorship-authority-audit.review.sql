-- Inactive FG14 closed capabilities and A6 vocabulary; do not register/apply
-- outside an explicitly scoped new task-owned disposable proof.
-- Four enum labels are vocabulary, not grants or runtime authorization.
ALTER TYPE "public"."role_grant_capability" ADD VALUE 'sponsor.manage';
--> statement-breakpoint
ALTER TYPE "public"."role_grant_capability" ADD VALUE 'sponsor.placement_create';
--> statement-breakpoint
ALTER TYPE "public"."role_grant_capability" ADD VALUE 'sponsor.placement_approve';
--> statement-breakpoint
ALTER TYPE "public"."role_grant_capability" ADD VALUE 'sponsor.placement_suspend';
--> statement-breakpoint
-- Drizzle applies all pending steps in one transaction; do not use new typed
-- enum values before commit. Inspect text only; no defaults or grant inserts.
ALTER TABLE "public"."role_grants" ADD CONSTRAINT "role_grants_sponsorship_scope" CHECK (
  ("capability"::text NOT IN ('sponsor.manage', 'sponsor.placement_create', 'sponsor.placement_approve', 'sponsor.placement_suspend')
   OR ("module_scope" = 'sponsorship' AND "role" = 'guild_administrator')) IS TRUE
);
--> statement-breakpoint
ALTER TABLE "public"."audit_events" DROP CONSTRAINT "audit_events_event_type_closed",
  ADD CONSTRAINT "audit_events_event_type_closed" CHECK (
    "event_type" IN ('publication.published', 'sport.created', 'sport.changed', 'sport.deactivated', 'competition.created', 'competition.changed', 'competition.deactivated', 'team.created', 'team.changed', 'team.deactivated', 'fixture.created', 'fixture.changed', 'fixture.postponed', 'fixture.cancelled', 'fixture.completed', 'fixture.abandoned', 'result.draft_created', 'result.draft_changed', 'result.published', 'result.corrected', 'event.created', 'event.changed', 'event.published', 'event.postponed', 'event.republished', 'event.cancelled', 'organiser.created', 'organiser.changed', 'opportunity.assessment_recorded', 'sponsor.created', 'sponsor.changed', 'placement.draft_created', 'placement.draft_changed', 'placement.approved', 'placement.suspended')
  ),
  DROP CONSTRAINT "audit_events_resource_type_closed",
  ADD CONSTRAINT "audit_events_resource_type_closed" CHECK (
    "resource_type" IN ('publication', 'sport', 'competition', 'team', 'fixture', 'result', 'event', 'organiser', 'opportunity', 'sponsor', 'placement')
  ),
  ADD CONSTRAINT "audit_events_sponsorship_contract" CHECK ((
    (("event_type" IN ('sponsor.created','sponsor.changed')) = ("resource_type" = 'sponsor'))
    AND (("event_type" IN ('placement.draft_created','placement.draft_changed','placement.approved','placement.suspended')) = ("resource_type" = 'placement'))
    AND CASE WHEN "resource_type" IN ('sponsor','placement') THEN
      "resource_version" IS NOT NULL AND "resource_version" >= 1
      AND jsonb_typeof("event_facts") = 'object'
      AND jsonb_typeof("event_facts"->'version') = 'number'
      AND "event_facts"->'version' = to_jsonb("resource_version")
      AND "event_facts"->'action' = to_jsonb(split_part("event_type",'.',2))
      AND CASE
        WHEN "event_type" = 'sponsor.created' THEN
          "resource_version" = 1 AND "event_facts" ?& ARRAY['action','version']
          AND "event_facts" - ARRAY['action','version'] = '{}'::jsonb
        WHEN "event_type" = 'sponsor.changed' THEN
          "resource_version" >= 2 AND "event_facts" ?& ARRAY['action','version']
          AND "event_facts" - ARRAY['action','version'] = '{}'::jsonb
        WHEN "event_type" = 'placement.draft_created' THEN
          "resource_version" = 1 AND "event_facts" ?& ARRAY['action','version','lifecycle']
          AND "event_facts" - ARRAY['action','version','lifecycle'] = '{}'::jsonb
          AND "event_facts"->'lifecycle' = '"draft"'::jsonb
        WHEN "event_type" = 'placement.draft_changed' THEN
          "resource_version" >= 2 AND "event_facts" ?& ARRAY['action','version','lifecycle']
          AND "event_facts" - ARRAY['action','version','lifecycle'] = '{}'::jsonb
          AND "event_facts"->'lifecycle' = '"draft"'::jsonb
        WHEN "event_type" = 'placement.approved' THEN
          "resource_version" BETWEEN 2 AND 2147483646
          AND "event_facts" ?& ARRAY['action','version','lifecycle','approvalDraftVersion','policyVersion','complianceAffirmed']
          AND "event_facts" - ARRAY['action','version','lifecycle','approvalDraftVersion','policyVersion','complianceAffirmed'] = '{}'::jsonb
          AND "event_facts"->'lifecycle' = '"approved"'::jsonb
          AND jsonb_typeof("event_facts"->'approvalDraftVersion') = 'number'
          AND "event_facts"->'approvalDraftVersion' = to_jsonb("resource_version"::bigint - 1)
          AND jsonb_typeof("event_facts"->'policyVersion') = 'string'
          AND "event_facts"->>'policyVersion' ~ '^[A-Za-z0-9._-]{1,128}$'
          AND "event_facts"->'complianceAffirmed' = 'true'::jsonb
        WHEN "event_type" = 'placement.suspended' THEN
          "resource_version" >= 3
          AND "event_facts" ?& ARRAY['action','version','lifecycle','approvedVersion']
          AND "event_facts" - ARRAY['action','version','lifecycle','approvedVersion'] = '{}'::jsonb
          AND "event_facts"->'lifecycle' = '"suspended"'::jsonb
          AND jsonb_typeof("event_facts"->'approvedVersion') = 'number'
          AND "event_facts"->'approvedVersion' = to_jsonb("resource_version"::bigint - 1)
        ELSE false END
    ELSE true END
  ) IS TRUE);
--> statement-breakpoint
-- Same resulting resource revision may be audited once by this new family.
-- Historical other audit types/indexes unaffected; no mutable resource FK.
CREATE UNIQUE INDEX "audit_events_sponsorship_revision_once"
  ON "public"."audit_events" ("tenant_id","resource_type","resource_id","resource_version")
  WHERE "event_type" IN ('sponsor.created','sponsor.changed','placement.draft_created','placement.draft_changed','placement.approved','placement.suspended');
