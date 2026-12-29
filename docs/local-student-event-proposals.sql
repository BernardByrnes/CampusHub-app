-- Owned synthetic governance database setup. Never apply to a shared or hosted database.
DO $mode$
BEGIN
  IF current_database() !~ '^campushub_local_governance_[a-f0-9]{16}_auth_test$' THEN
    RAISE EXCEPTION 'Local event proposal schema requires the disposable governance exercise';
  END IF;
END
$mode$;

CREATE TABLE public.local_student_event_proposals (
  tenant_id uuid NOT NULL,
  id uuid NOT NULL,
  proposer_id uuid NOT NULL,
  campus_id uuid NOT NULL,
  category text NOT NULL CHECK (category IN ('pageants','arts','culture','clubs','careers','sports','other')),
  custom_category text,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  description text NOT NULL CHECK (char_length(btrim(description)) BETWEEN 1 AND 5000),
  venue text NOT NULL CHECK (char_length(btrim(venue)) BETWEEN 1 AND 200),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz,
  rsvp_enabled boolean NOT NULL,
  state text NOT NULL CHECK (state IN ('submitted','published','declined','withdrawn')),
  version integer NOT NULL CHECK (version > 0),
  review_note text CHECK (review_note IS NULL OR char_length(btrim(review_note)) BETWEEN 1 AND 500),
  event_id uuid,
  change_request text CHECK (change_request IS NULL OR char_length(btrim(change_request)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id,id),
  UNIQUE (tenant_id,event_id),
  CHECK ((state = 'published') = (event_id IS NOT NULL)),
  CHECK (ends_at IS NULL OR ends_at > starts_at),
  CHECK ((category = 'other' AND custom_category IS NOT NULL AND char_length(btrim(custom_category)) BETWEEN 1 AND 48) OR
    (category <> 'other' AND custom_category IS NULL)),
  FOREIGN KEY (tenant_id,proposer_id) REFERENCES public.memberships(tenant_id,id),
  FOREIGN KEY (tenant_id,campus_id) REFERENCES public.campuses(tenant_id,id),
  FOREIGN KEY (tenant_id,event_id) REFERENCES public.events(tenant_id,id)
);
CREATE INDEX local_event_proposals_owned ON public.local_student_event_proposals(tenant_id,proposer_id,created_at DESC,id DESC);
CREATE INDEX local_event_proposals_queue ON public.local_student_event_proposals(tenant_id,created_at DESC,id DESC);
CREATE INDEX local_event_proposals_pending ON public.local_student_event_proposals(tenant_id,proposer_id) WHERE state='submitted';

CREATE TABLE public.local_student_event_proposal_history (
  tenant_id uuid NOT NULL,
  proposal_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  actor_id uuid NOT NULL,
  operation text NOT NULL CHECK (operation IN ('submit','edit','publish','decline','withdraw','request_change','cancel','reschedule')),
  occurred_at timestamptz NOT NULL,
  PRIMARY KEY (tenant_id,proposal_id,version),
  FOREIGN KEY (tenant_id,proposal_id) REFERENCES public.local_student_event_proposals(tenant_id,id),
  FOREIGN KEY (tenant_id,actor_id) REFERENCES public.memberships(tenant_id,id)
);
REVOKE ALL ON public.local_student_event_proposals, public.local_student_event_proposal_history FROM PUBLIC;


-- The existing in-app read/receipt contract, in this new disposable fixture.
CREATE TABLE public.local_notification_preferences (
  tenant_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  change_enabled boolean NOT NULL,
  PRIMARY KEY (tenant_id,membership_id),
  FOREIGN KEY (tenant_id,membership_id) REFERENCES public.memberships(tenant_id,id)
);
CREATE TABLE public.local_notification_receipts (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  event_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('event_changed','event_cancelled')),
  source_version integer NOT NULL CHECK (source_version>0),
  created_at timestamptz NOT NULL,
  read_at timestamptz CHECK (read_at IS NULL OR read_at>=created_at),
  UNIQUE (tenant_id,membership_id,event_id,kind,source_version),
  FOREIGN KEY (tenant_id,membership_id) REFERENCES public.memberships(tenant_id,id),
  FOREIGN KEY (tenant_id,event_id) REFERENCES public.events(tenant_id,id)
);
CREATE INDEX local_proposal_notice_page ON public.local_notification_receipts(tenant_id,membership_id,created_at DESC,id DESC);
REVOKE ALL ON public.local_notification_preferences, public.local_notification_receipts FROM PUBLIC;
