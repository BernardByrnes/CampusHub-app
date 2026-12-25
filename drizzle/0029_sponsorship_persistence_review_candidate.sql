-- INERT REVIEW CANDIDATE ONLY. Not in Drizzle journal, schema barrel or runtime.
-- Owner-confirmed core Pilot Sponsorship: one Sponsor + one ad/flight Placement.
-- Exact structural constraints only; no policy, media relation, actual actor
-- authority, audit events, metrics, ACLs, or personal contacts/notes.
CREATE TABLE public.sponsors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  version integer NOT NULL DEFAULT 1,
  name text NOT NULL,
  category text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sponsors_tenant_id_id_unique UNIQUE (tenant_id,id),
  CONSTRAINT sponsors_version_positive CHECK (version>=1),
  CONSTRAINT sponsors_name_shape CHECK (char_length(name) BETWEEN 1 AND 120 AND name=btrim(name) AND name !~ '[[:cntrl:]]'),
  CONSTRAINT sponsors_category_shape CHECK (category ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
  CONSTRAINT sponsors_timestamp_order CHECK (isfinite(created_at) AND isfinite(updated_at) AND updated_at>=created_at)
);
--> statement-breakpoint

CREATE TABLE public.sponsor_placements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  sponsor_id uuid NOT NULL,
  -- Snapshot of the exact approved/current-at-write Sponsor revision, not a
  -- reference to a mutable revision. The later service must lock and recheck
  -- the actual same-Tenant current Sponsor row before write/read, not merely FK.
  sponsor_version integer NOT NULL,
  sponsor_name text NOT NULL,
  category text NOT NULL,
  title text NOT NULL,
  creative_ref uuid NOT NULL, -- opaque reference only; actual same-Tenant A8 asset proof held
  cta_label text NOT NULL,
  destination_url text NOT NULL,
  slot text NOT NULL DEFAULT 'discover',
  audience text NOT NULL,
  campus_id uuid,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  creator_membership_id uuid NOT NULL,
  lifecycle text NOT NULL DEFAULT 'draft',
  version integer NOT NULL DEFAULT 1,
  approved_by_membership_id uuid,
  approval_draft_version integer,
  approved_version integer,
  approval_policy_version text,
  approval_policy_checked_at timestamptz,
  approval_policy_expires_at timestamptz,
  approved_at timestamptz,
  compliance_affirmed boolean NOT NULL DEFAULT false,
  suspended_by_membership_id uuid,
  suspended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT sponsor_placements_tenant_id_id_unique UNIQUE (tenant_id,id),
  CONSTRAINT sponsor_placements_sponsor_same_tenant_fk FOREIGN KEY (tenant_id,sponsor_id)
    REFERENCES public.sponsors(tenant_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT sponsor_placements_campus_same_tenant_fk FOREIGN KEY (tenant_id,campus_id)
    REFERENCES public.campuses(tenant_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT sponsor_placements_creator_same_tenant_fk FOREIGN KEY (tenant_id,creator_membership_id)
    REFERENCES public.memberships(tenant_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT sponsor_placements_approver_same_tenant_fk FOREIGN KEY (tenant_id,approved_by_membership_id)
    REFERENCES public.memberships(tenant_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT sponsor_placements_suspender_same_tenant_fk FOREIGN KEY (tenant_id,suspended_by_membership_id)
    REFERENCES public.memberships(tenant_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT sponsor_placements_versions_positive CHECK (version>=1 AND sponsor_version>=1),
  CONSTRAINT sponsor_placements_text_shape CHECK (
    char_length(sponsor_name) BETWEEN 1 AND 120 AND sponsor_name=btrim(sponsor_name) AND sponsor_name !~ '[[:cntrl:]]'
    AND category ~ '^[a-z0-9][a-z0-9-]{0,63}$'
    AND char_length(title) BETWEEN 1 AND 160 AND title=btrim(title) AND title !~ '[[:cntrl:]]'
    AND char_length(cta_label) BETWEEN 1 AND 60 AND cta_label=btrim(cta_label) AND cta_label !~ '[[:cntrl:]]'
    -- Structural syntax only. Use exact pure canonical parser and actual policy at service.
    AND char_length(destination_url)<=2048 AND destination_url ~ '^https://[^[:space:]]+$'
  ),
  CONSTRAINT sponsor_placements_scope_shape CHECK (
    slot='discover' AND ((audience='university' AND campus_id IS NULL) OR (audience='campus' AND campus_id IS NOT NULL))
  ),
  CONSTRAINT sponsor_placements_flight_shape CHECK (isfinite(starts_at) AND isfinite(ends_at) AND starts_at<ends_at),
  CONSTRAINT sponsor_placements_lifecycle_shape CHECK (lifecycle IN ('draft','approved','suspended')),
  CONSTRAINT sponsor_placements_timestamp_order CHECK (isfinite(created_at) AND isfinite(updated_at) AND updated_at>=created_at),
  CONSTRAINT sponsor_placements_approval_shape CHECK (
    (lifecycle='draft'
      AND approved_by_membership_id IS NULL AND approval_draft_version IS NULL AND approved_version IS NULL
      AND approval_policy_version IS NULL AND approval_policy_checked_at IS NULL AND approval_policy_expires_at IS NULL
      AND approved_at IS NULL AND NOT compliance_affirmed)
    OR
    (lifecycle IN ('approved','suspended')
      AND approved_by_membership_id IS NOT NULL
      AND approval_draft_version IS NOT NULL AND approval_draft_version BETWEEN 1 AND 2147483645
      AND approved_version IS NOT NULL AND approved_version::bigint=approval_draft_version::bigint+1
      AND approval_policy_version IS NOT NULL AND approval_policy_version ~ '^[A-Za-z0-9._-]{1,128}$'
      AND approval_policy_checked_at IS NOT NULL AND isfinite(approval_policy_checked_at)
      AND approval_policy_expires_at IS NOT NULL AND isfinite(approval_policy_expires_at)
      AND approved_at IS NOT NULL AND isfinite(approved_at) AND compliance_affirmed
      AND approval_policy_checked_at<=approved_at AND approved_at<approval_policy_expires_at
      AND approved_at>=created_at AND approved_at<ends_at AND updated_at>=approved_at)
  ),
  CONSTRAINT sponsor_placements_suspension_shape CHECK (
    (lifecycle='suspended' AND suspended_by_membership_id IS NOT NULL AND suspended_at IS NOT NULL
      AND isfinite(suspended_at) AND approved_at IS NOT NULL AND approved_version IS NOT NULL
      AND version::bigint=approved_version::bigint+1
      AND suspended_at>=approved_at AND suspended_at<ends_at AND updated_at>=suspended_at)
    OR
    (lifecycle<>'suspended' AND suspended_by_membership_id IS NULL AND suspended_at IS NULL
      AND (lifecycle='draft' OR (approved_version IS NOT NULL AND version=approved_version)))
  )
);
--> statement-breakpoint
CREATE INDEX sponsor_placements_tenant_lifecycle_flight
  ON public.sponsor_placements(tenant_id,lifecycle,starts_at,ends_at,id);
--> statement-breakpoint
CREATE INDEX sponsor_placements_tenant_sponsor
  ON public.sponsor_placements(tenant_id,sponsor_id,id);
--> statement-breakpoint

-- Row lifecycle guards enforce structural old/new invariants only. No authority
-- table lookups or physical lock-order shortcut; later service owns exact current
-- Sponsor, Tenant, Campus, actor, policy, version/time and audit transaction recheck.
CREATE FUNCTION public.sponsor_review_revision_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $guard$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.version<>1 THEN
      RAISE EXCEPTION 'Sponsor initial version must be one' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id,NEW.tenant_id,NEW.created_at) IS DISTINCT FROM ROW(OLD.id,OLD.tenant_id,OLD.created_at)
    OR NEW.version::bigint<>OLD.version::bigint+1 OR NEW.updated_at<OLD.updated_at THEN
    RAISE EXCEPTION 'Invalid Sponsor revision transition' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$guard$;
--> statement-breakpoint
CREATE TRIGGER sponsors_review_revision_guard BEFORE INSERT OR UPDATE ON public.sponsors
FOR EACH ROW EXECUTE FUNCTION public.sponsor_review_revision_guard();
--> statement-breakpoint

CREATE FUNCTION public.sponsor_placement_review_transition_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $guard$
DECLARE material_changed boolean;
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.lifecycle<>'draft' OR NEW.version<>1 THEN
      RAISE EXCEPTION 'Placement must begin as draft version one' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF ROW(NEW.id,NEW.tenant_id,NEW.sponsor_id,NEW.creator_membership_id,NEW.created_at)
      IS DISTINCT FROM ROW(OLD.id,OLD.tenant_id,OLD.sponsor_id,OLD.creator_membership_id,OLD.created_at)
    OR NEW.version::bigint<>OLD.version::bigint+1 OR NEW.updated_at<OLD.updated_at THEN
    RAISE EXCEPTION 'Invalid Placement identity or version transition' USING ERRCODE='23514';
  END IF;
  material_changed:=ROW(NEW.sponsor_version,NEW.sponsor_name,NEW.category,NEW.title,NEW.creative_ref,
    NEW.cta_label,NEW.destination_url,NEW.slot,NEW.audience,NEW.campus_id,NEW.starts_at,NEW.ends_at)
    IS DISTINCT FROM ROW(OLD.sponsor_version,OLD.sponsor_name,OLD.category,OLD.title,OLD.creative_ref,
    OLD.cta_label,OLD.destination_url,OLD.slot,OLD.audience,OLD.campus_id,OLD.starts_at,OLD.ends_at);
  IF OLD.lifecycle='draft' AND NEW.lifecycle='draft' THEN
    IF NEW.sponsor_version<OLD.sponsor_version OR (NEW.sponsor_version=OLD.sponsor_version AND
      ROW(NEW.sponsor_name,NEW.category) IS DISTINCT FROM ROW(OLD.sponsor_name,OLD.category)) THEN
      RAISE EXCEPTION 'Invalid draft Sponsor snapshot revision' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.lifecycle='draft' AND NEW.lifecycle='approved' THEN
    IF material_changed OR NEW.approval_draft_version IS DISTINCT FROM OLD.version
      OR NEW.approved_version IS DISTINCT FROM NEW.version OR NEW.version>=2147483647
      OR NEW.approved_at<OLD.updated_at OR NEW.approval_policy_checked_at<OLD.updated_at
      OR NEW.updated_at IS DISTINCT FROM NEW.approved_at THEN
      RAISE EXCEPTION 'Approval must bind unchanged exact draft and leave suspension capacity' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.lifecycle='approved' AND NEW.lifecycle='suspended' THEN
    IF NEW.suspended_at<OLD.updated_at OR NEW.updated_at IS DISTINCT FROM NEW.suspended_at
      OR material_changed OR ROW(NEW.approved_by_membership_id,NEW.approval_draft_version,NEW.approved_version,
      NEW.approval_policy_version,NEW.approval_policy_checked_at,NEW.approval_policy_expires_at,NEW.approved_at,NEW.compliance_affirmed)
      IS DISTINCT FROM ROW(OLD.approved_by_membership_id,OLD.approval_draft_version,OLD.approved_version,
      OLD.approval_policy_version,OLD.approval_policy_checked_at,OLD.approval_policy_expires_at,OLD.approved_at,OLD.compliance_affirmed) THEN
      RAISE EXCEPTION 'Suspension cannot change approved content or evidence' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Unsupported Placement lifecycle transition' USING ERRCODE='23514';
END;
$guard$;
--> statement-breakpoint
CREATE TRIGGER sponsor_placements_review_transition_guard BEFORE INSERT OR UPDATE ON public.sponsor_placements
FOR EACH ROW EXECUTE FUNCTION public.sponsor_placement_review_transition_guard();
--> statement-breakpoint

-- No ordinary hard removal in this candidate. A7 may later approve a scoped
-- lawful redaction/retention path; these guards do not decide indefinite retention.
CREATE FUNCTION public.sponsor_review_no_ordinary_removal() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $guard$
BEGIN
  RAISE EXCEPTION 'Ordinary Sponsor removal not supported' USING ERRCODE='23514';
END;
$guard$;
--> statement-breakpoint
CREATE TRIGGER sponsors_review_no_delete BEFORE DELETE ON public.sponsors
FOR EACH ROW EXECUTE FUNCTION public.sponsor_review_no_ordinary_removal();
--> statement-breakpoint
CREATE TRIGGER sponsors_review_no_truncate BEFORE TRUNCATE ON public.sponsors
FOR EACH STATEMENT EXECUTE FUNCTION public.sponsor_review_no_ordinary_removal();
--> statement-breakpoint
CREATE TRIGGER sponsor_placements_review_no_delete BEFORE DELETE ON public.sponsor_placements
FOR EACH ROW EXECUTE FUNCTION public.sponsor_review_no_ordinary_removal();
--> statement-breakpoint
CREATE TRIGGER sponsor_placements_review_no_truncate BEFORE TRUNCATE ON public.sponsor_placements
FOR EACH STATEMENT EXECUTE FUNCTION public.sponsor_review_no_ordinary_removal();
