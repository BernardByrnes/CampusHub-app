ALTER TABLE "audit_events" DROP CONSTRAINT "audit_events_event_type_closed";--> statement-breakpoint
ALTER TABLE "audit_events" DROP CONSTRAINT "audit_events_resource_type_closed";--> statement-breakpoint
CREATE UNIQUE INDEX "audit_events_opportunity_assessment_once" ON "audit_events" USING btree ("tenant_id",("event_facts" ->> 'vettingRecordId')) WHERE "audit_events"."event_type" = 'opportunity.assessment_recorded';--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_opportunity_assessment_contract" CHECK (("audit_events"."event_type" = 'opportunity.assessment_recorded') = ("audit_events"."resource_type" = 'opportunity')
        AND ("audit_events"."event_type" <> 'opportunity.assessment_recorded' OR (
          "audit_events"."resource_version" IS NOT NULL AND "audit_events"."event_facts" ? 'vettingRecordId'
          AND ("audit_events"."event_facts" - 'vettingRecordId') = '{}'::jsonb
          AND jsonb_typeof("audit_events"."event_facts" -> 'vettingRecordId') = 'string'
          AND ("audit_events"."event_facts" ->> 'vettingRecordId') ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        )));--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_event_type_closed" CHECK ("audit_events"."event_type" IN ('publication.published', 'sport.created', 'sport.changed', 'sport.deactivated', 'competition.created', 'competition.changed', 'competition.deactivated', 'team.created', 'team.changed', 'team.deactivated', 'fixture.created', 'fixture.changed', 'fixture.postponed', 'fixture.cancelled', 'fixture.completed', 'fixture.abandoned', 'result.draft_created', 'result.draft_changed', 'result.published', 'result.corrected', 'event.created', 'event.changed', 'event.published', 'event.postponed', 'event.republished', 'event.cancelled', 'organiser.created', 'organiser.changed', 'opportunity.assessment_recorded'));--> statement-breakpoint
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_resource_type_closed" CHECK ("audit_events"."resource_type" IN ('publication', 'sport', 'competition', 'team', 'fixture', 'result', 'event', 'organiser', 'opportunity'));