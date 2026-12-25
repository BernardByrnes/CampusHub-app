# 8V-B.A4 Identifier Inventory

## Classification and boundary

This inventory covers identifiers visible in the current production foundation
and future identifier classes required by the frozen authority. It deliberately
does not invent formats for future identifiers. `CURRENT` means the identifier
exists in current schema, domain, repository, context, or collection code.
`FUTURE_REQUIRED` means the frozen product contract requires a later identifier
class but the implementation is not present. `FORBIDDEN_GLOBAL_BEHAVIORAL_LINK`
means an identity identifier must not be used as a cross-Tenant behavioral join
key, even if a future account model contains it.

## Current identifiers

| Identifier | Owner/surface | Current representation or use | Classification |
| --- | --- | --- | --- |
| `tenant.id` | Tenant root and Tenant-bound foreign keys | PostgreSQL UUID primary key. | `CURRENT` |
| `tenant.slug` | Tenant lookup/routing hint | Validated lower-case slug; not an authorization grant. | `CURRENT` |
| identitySubjectId | External/global identity seam | Opaque non-empty Better Auth user ID ordinarily paired with an explicit Tenant to locate Membership; see exact account-self selection exception below. | CURRENT |
| authUser.id | Global Auth identity | Better Auth account key; supplied as the identity subject for one explicit Tenant-bound Membership lookup. | CURRENT |
| authSession.id | Global Auth session | Revocable session record; it does not own Tenant resources or Memberships. | CURRENT |
| authSession.userId | Global Auth session relation | References one global Auth user; it is not a Tenant membership list. | CURRENT |
| authAccount.id | Global Auth credential record | Better Auth credential/provider record with no Tenant-specific profile or behavioral fields. | CURRENT |
| authAccount.userId | Global Auth account relation | References one global Auth user; it carries no Tenant authority. | CURRENT |
| authVerification.id | Global Auth verification record | Better Auth verification token row; it grants no Tenant authority. | CURRENT |
| `RequestContext.identitySubjectId` | Trusted active context | Server-produced identity subject fact for one active Tenant. | `CURRENT` |
| `membership.id` | Membership resource | PostgreSQL UUID primary key; always read with Tenant scope. | `CURRENT` |
| `membership.tenantId` | Membership ownership | PostgreSQL UUID FK to `tenant.id`; determines Membership Tenant ownership. | `CURRENT` |
| `membership.identitySubjectId` | Membership-to-identity relation | Opaque subject relation, unique only with `membership.tenantId`. | `CURRENT` |
| `membership.campusId` | Membership Campus affiliation | Nullable PostgreSQL UUID paired with `membership.tenantId` for a same-Tenant Campus FK; null is a transitional incomplete state. | `CURRENT` |
| `membership.academicDivisionId` | Membership Academic Division affiliation | Nullable PostgreSQL UUID paired with `membership.tenantId` for a same-Tenant Academic Division FK. | `CURRENT` |
| `membership.programmeId` | Membership Programme affiliation | Nullable PostgreSQL UUID paired with `membership.tenantId` and `membership.academicDivisionId` for a same-Tenant Programme/Division FK. | `CURRENT` |
| `membership.residenceId` | Membership Residence affiliation | Nullable PostgreSQL UUID paired with `membership.tenantId` for a same-Tenant Residence FK; absent for unknown and non-resident states. | `CURRENT` |
| `RequestContext.tenantId` | Trusted active context | One active Tenant UUID; no Tenant list. | `CURRENT` |
| `RequestContext.membershipId` | Trusted active context | One active Membership UUID for `RequestContext.tenantId`. | `CURRENT` |
| `publication.id` | Publication resource | PostgreSQL UUID primary key; direct and collection reads are Tenant-scoped. | `CURRENT` |
| `publication.tenantId` | Publication ownership | PostgreSQL UUID FK to `tenant.id`. | `CURRENT` |
| `publicationAudienceCriteria.id` | Publication audience criterion resource | PostgreSQL UUID primary key; every criterion is Tenant- and Publication-bound. | `CURRENT` |
| `publicationAudienceCriteria.tenantId` | Audience criterion ownership | PostgreSQL UUID paired with `publicationAudienceCriteria.publicationId` for the same-Tenant Publication FK. | `CURRENT` |
| `publicationAudienceCriteria.publicationId` | Audience criterion Publication relation | PostgreSQL UUID paired with `publicationAudienceCriteria.tenantId`; never an unscoped audience relation. | `CURRENT` |
| `publicationAudienceCriteria.campusId` | Audience Campus target | Nullable PostgreSQL UUID populated only for the `campus` dimension and paired with `tenantId` for a same-Tenant FK. | `CURRENT` |
| `publicationAudienceCriteria.academicDivisionId` | Audience Academic Division target | Nullable PostgreSQL UUID populated only for the `academic_division` dimension and paired with `tenantId` for a same-Tenant FK. | `CURRENT` |
| `publicationAudienceCriteria.programmeId` | Audience Programme target | Nullable PostgreSQL UUID populated only for the `programme` dimension and paired with `tenantId` for a same-Tenant FK. | `CURRENT` |
| `publicationAudienceCriteria.residenceId` | Audience Residence target | Nullable PostgreSQL UUID populated only for a `specific_residence` target and paired with `tenantId` for a same-Tenant FK. | `CURRENT` |
| `auditEvent.id` | Tenant audit event identity | PostgreSQL UUID primary key for one immutable audit event. | `CURRENT` |
| `auditEvent.tenantId` | Audit event ownership | PostgreSQL UUID FK to `tenant.id`; every audit read and append is explicitly Tenant-scoped. | `CURRENT` |
| `auditEvent.actorMembershipId` | Audit actor attribution | PostgreSQL UUID paired with `auditEvent.tenantId` for a same-Tenant Membership FK; no `identitySubjectId` is stored. | `CURRENT` |
| `auditEvent.resourceId` | Historical resource reference | PostgreSQL UUID carried with closed `resourceType`; it is not a cascading business-resource FK. | `CURRENT` |
| `auditEvent.sequence` | Tenant-local audit ordering | Positive integer unique with `auditEvent.tenantId`; begins independently for each Tenant chain. | `CURRENT` |
| `campus.id` | Campus resource | PostgreSQL UUID primary key; stable across label changes and owned by one Tenant. | `CURRENT` |
| `campus.tenantId` | Campus ownership | PostgreSQL UUID FK to `tenant.id`; downstream references use the Tenant-first composite identity. | `CURRENT` |
| `academicDivision.id` | Academic Division resource | PostgreSQL UUID primary key; stable across label changes and non-destructive merges. | `CURRENT` |
| `academicDivision.tenantId` | Academic Division ownership | PostgreSQL UUID FK to `tenant.id`; parent and merge references remain Tenant-local. | `CURRENT` |
| `academicDivision.parentAcademicDivisionId` | Academic Division hierarchy | Nullable PostgreSQL UUID paired with `academicDivision.tenantId` for a same-Tenant composite FK. | `CURRENT` |
| `academicDivision.mergedIntoAcademicDivisionId` | Academic Division merge metadata | Nullable PostgreSQL UUID paired with `academicDivision.tenantId` for a same-Tenant composite FK. | `CURRENT` |
| `programme.id` | Programme resource | PostgreSQL UUID primary key; stable across label changes and non-destructive merges. | `CURRENT` |
| `programme.tenantId` | Programme ownership | PostgreSQL UUID FK to `tenant.id`; downstream references use the Tenant-first composite identity. | `CURRENT` |
| `programme.academicDivisionId` | Programme affiliation | PostgreSQL UUID paired with `programme.tenantId` for a same-Tenant Academic Division FK. | `CURRENT` |
| `programme.mergedIntoProgrammeId` | Programme merge metadata | Nullable PostgreSQL UUID paired with `programme.tenantId` for a same-Tenant composite FK. | `CURRENT` |
| `residence.id` | Residence resource | PostgreSQL UUID primary key; stable optional Residence identity. | `CURRENT` |
| `residence.tenantId` | Residence ownership | PostgreSQL UUID FK to `tenant.id`; no `non_resident` Residence row is inferred. | `CURRENT` |
| `tenantAcademicYearConfig.tenantId` | Tenant academic-year configuration | PostgreSQL UUID one-to-one primary key and FK to `tenant.id`. | `CURRENT` |
| `guildTerm.id` | Guild Term governance resource | PostgreSQL UUID primary key; read only through the owning Tenant. | `CURRENT` |
| `guildTerm.tenantId` | Guild Term ownership | PostgreSQL UUID FK to `tenant.id`; at most one active term is permitted per Tenant. | `CURRENT` |
| `roleGrant.id` | Membership-backed capability grant resource | PostgreSQL UUID primary key; always read through the owning Tenant and current Guild Term. | `CURRENT` |
| `roleGrant.tenantId` | Role Grant ownership | PostgreSQL UUID FK to `tenant.id`; grant authority is never global. | `CURRENT` |
| `roleGrant.guildTermId` | Role Grant term relation | PostgreSQL UUID paired with `roleGrant.tenantId` for a same-Tenant Guild Term FK. | `CURRENT` |
| `roleGrant.membershipId` | Role Grant Membership relation | PostgreSQL UUID paired with `roleGrant.tenantId` for a same-Tenant Membership FK. | `CURRENT` |
| `sport.id` | Sport resource | PostgreSQL UUID primary key; stable across label changes and owned by one Tenant. | `CURRENT` |
| `sport.tenantId` | Sport ownership | PostgreSQL UUID FK to `tenant.id`; management is Tenant-scoped. | `CURRENT` |
| `competition.id` | Competition resource | PostgreSQL UUID primary key; stable across label/status changes and owned by one Tenant. | `CURRENT` |
| `competition.tenantId` | Competition ownership | PostgreSQL UUID FK to `tenant.id`; competition reads and mutations are Tenant-scoped. | `CURRENT` |
| `competition.sportId` | Competition Sport relation | PostgreSQL UUID paired with `competition.tenantId` for a same-Tenant Sport FK. | `CURRENT` |
| `competition.campusId` | Competition Campus relation | PostgreSQL UUID paired with `competition.tenantId` for a same-Tenant Campus FK. | `CURRENT` |
| `team.id` | Team resource | PostgreSQL UUID primary key; stable across label/status changes and owned by one Tenant. | `CURRENT` |
| `team.tenantId` | Team ownership | PostgreSQL UUID FK to `tenant.id`; team reads and mutations are Tenant-scoped. | `CURRENT` |
| `team.sportId` | Team Sport relation | PostgreSQL UUID paired with `team.tenantId` for a same-Tenant Sport FK. | `CURRENT` |
| `fixture.id` | Fixture resource | PostgreSQL UUID primary key; stable across lifecycle and scheduling changes and owned by one Tenant. | `CURRENT` |
| `fixture.tenantId` | Fixture ownership | PostgreSQL UUID FK to `tenant.id`; fixture reads and mutations are Tenant-scoped. | `CURRENT` |
| `fixture.competitionId` | Fixture Competition relation | PostgreSQL UUID paired with `fixture.tenantId` for a same-Tenant Competition FK. | `CURRENT` |
| `fixture.homeTeamId` | Fixture home Team relation | PostgreSQL UUID paired with `fixture.tenantId` for a same-Tenant Team FK. | `CURRENT` |
| `fixture.awayTeamId` | Fixture away Team relation | PostgreSQL UUID paired with `fixture.tenantId` for a same-Tenant Team FK. | `CURRENT` |
| `fixture.campusId` | Fixture Campus relation | PostgreSQL UUID paired with `fixture.tenantId` for a same-Tenant Campus FK. | `CURRENT` |
| `result.id` | Result aggregate resource | PostgreSQL UUID primary key; one logical Result lineage belongs to one completed Fixture and one Tenant. | `CURRENT` |
| `result.tenantId` | Result ownership | PostgreSQL UUID paired with `result.fixtureId` for a same-Tenant Fixture FK. | `CURRENT` |
| `result.fixtureId` | Result Fixture relation | PostgreSQL UUID paired with `result.tenantId`; one Tenant-local Result is permitted per Fixture. | `CURRENT` |
| `resultRevision.id` | Immutable Result revision resource | PostgreSQL UUID primary key; each revision remains append-only within one Result lineage. | `CURRENT` |
| `resultRevision.tenantId` | Result revision ownership | PostgreSQL UUID paired with `resultRevision.resultId` and `resultRevision.actorMembershipId` for same-Tenant FKs. | `CURRENT` |
| `resultRevision.resultId` | Result revision relation | PostgreSQL UUID paired with `resultRevision.tenantId`; revision history never crosses a Tenant boundary. | `CURRENT` |
| `resultRevision.actorMembershipId` | Result correction actor attribution | PostgreSQL UUID paired with `resultRevision.tenantId` for a same-Tenant Membership FK; student history redacts it. | `CURRENT` |
| `organiser.id` | Organiser resource | PostgreSQL UUID primary key; stable across bounded name/version changes and owned by one Tenant. | `CURRENT` |
| `organiser.tenantId` | Organiser ownership | PostgreSQL UUID FK to `tenant.id`; Organiser reads and mutations are Tenant-scoped. | `CURRENT` |
| `event.organiserId` | Optional Event Organiser relation | Nullable PostgreSQL UUID paired with `event.tenantId` for a same-Tenant Organiser FK; Event-first creation remains permitted. | `CURRENT` |
| `tenantModuleState.id` | Tenant module-state identity | PostgreSQL UUID primary key for one Tenant/module enablement fact; consumers may read it but do not manage it. | `CURRENT` |
| `tenantModuleState.tenantId` | Tenant module-state ownership | PostgreSQL UUID FK to `tenant.id`; module enablement is never global. | `CURRENT` |
| `eventRsvp.id` | Event participation identity | PostgreSQL UUID primary key for one current Tenant/Event/Membership participation row. | `CURRENT` |
| `eventRsvp.tenantId` | Event participation ownership | PostgreSQL UUID paired with `eventRsvp.eventId` and `eventRsvp.membershipId` for same-Tenant constraints. | `CURRENT` |
| `eventRsvp.eventId` | RSVP Event relation | PostgreSQL UUID paired with `eventRsvp.tenantId` for a same-Tenant Event FK. | `CURRENT` |
| `eventRsvp.membershipId` | RSVP Membership relation | PostgreSQL UUID paired with `eventRsvp.tenantId` for a same-Tenant Membership FK. | `CURRENT` |
| `eventRsvpIdempotency.id` | RSVP idempotency record identity | PostgreSQL UUID primary key for one Tenant/Event/Membership/operation/key request fingerprint. | `CURRENT` |
| `eventRsvpIdempotency.tenantId` | RSVP idempotency ownership | PostgreSQL UUID paired with the Event and Membership identifiers for same-Tenant replay safety. | `CURRENT` |
| `eventRsvpIdempotency.eventId` | RSVP idempotency Event relation | PostgreSQL UUID paired with `eventRsvpIdempotency.tenantId` for a same-Tenant Event FK. | `CURRENT` |
| `eventRsvpIdempotency.membershipId` | RSVP idempotency Membership relation | PostgreSQL UUID paired with `eventRsvpIdempotency.tenantId` for a same-Tenant Membership FK. | `CURRENT` |
| `eventRsvpIdempotency.idempotencyKey` | RSVP retry identity | Bounded client retry key; unique only inside Tenant/Event/Membership/operation-family scope and never an authority grant. | `CURRENT` |
| `xpLedgerEntry.id` | Immutable XP ledger fact identity | PostgreSQL UUID for one append-only balance/explanation fact. | `CURRENT` |
| `xpLedgerEntry.tenantId` | XP ledger ownership | PostgreSQL UUID paired with `xpLedgerEntry.membershipId`; every ledger fact is Tenant-local. | `CURRENT` |
| `xpLedgerEntry.membershipId` | XP ledger Membership owner | PostgreSQL UUID paired with `xpLedgerEntry.tenantId` for a same-Tenant Membership FK; no Global User behavioural owner exists. | `CURRENT` |
| `xpLedgerEntry.sourceClaimId` | Ordinary XP source-claim pairing | Nullable PostgreSQL UUID; non-null for `award`/`capped_award` and bound by reciprocal commit-time constraints. | `CURRENT` |
| `xpLedgerEntry.sourceReferenceId` | Privacy-safe XP source reference | Tenant-local opaque UUID; the first `event_rsvp` producer references an Event without exposing attendee behaviour. | `CURRENT` |
| `xpLedgerEntry.actorMembershipId` | Future correction/reversal actor | Nullable same-Tenant Membership UUID; ordinary Event RSVP awards do not fabricate a privileged actor. | `CURRENT` |
| `xpSourceClaim.id` | Conceptual XP source claim identity | PostgreSQL UUID for one immutable once-only source consumption claim. | `CURRENT` |
| `xpSourceClaim.tenantId` | Source-claim ownership | PostgreSQL UUID paired with `xpSourceClaim.membershipId`; source uniqueness is Tenant-local. | `CURRENT` |
| `xpSourceClaim.membershipId` | Conceptual source Membership owner | PostgreSQL UUID paired with `xpSourceClaim.tenantId`; one Membership/Event/rule occurrence can be claimed once. | `CURRENT` |
| `xpSourceClaim.canonicalLedgerEntryId` | Reciprocal canonical ledger identity | PostgreSQL UUID bound to exactly one matching ordinary ledger fact at commit. | `CURRENT` |
| `xpSourceClaim.sourceReferenceId` | Source-claim business reference | Tenant-local Event UUID for the initial Event RSVP producer; request keys are not source identity. | `CURRENT` |
| `xpEventRsvpSourceClaim.id` | Typed Event RSVP source relation identity | PostgreSQL UUID for the same-Tenant typed relation between an XP claim and Event. | `CURRENT` |
| `xpEventRsvpSourceClaim.tenantId` | Typed source ownership | PostgreSQL UUID governing both the source claim and Event relation. | `CURRENT` |
| `xpEventRsvpSourceClaim.sourceClaimId` | Typed source claim relation | PostgreSQL UUID with a unique same-Tenant FK to `xp_source_claims`. | `CURRENT` |
| `xpEventRsvpSourceClaim.eventId` | Event RSVP XP source relation | PostgreSQL UUID paired with `tenantId` for a same-Tenant Event FK. | `CURRENT` |
| `Publication collection cursor.id` | Keyset position | Opaque encoded Publication UUID position; not an authority or Tenant override. | `CURRENT` |
| `Publication collection cursor.publishAt` | Keyset position | Encoded timestamp paired with cursor ID for deterministic ordering. | `CURRENT` |
| `memberships.tenant_id -> tenants.id` | Database ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `memberships.(tenant_id,campus_id) -> campuses.(tenant_id,id)` | Same-Tenant Membership Campus FK | Composite affiliation constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `memberships.(tenant_id,academic_division_id) -> academic_divisions.(tenant_id,id)` | Same-Tenant Membership Academic Division FK | Composite affiliation constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `memberships.(tenant_id,programme_id,academic_division_id) -> programmes.(tenant_id,id,academic_division_id)` | Same-Tenant Membership Programme/Division FK | Composite affiliation constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `memberships.(tenant_id,residence_id) -> residences.(tenant_id,id)` | Same-Tenant Membership Residence FK | Composite affiliation constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `publications.tenant_id -> tenants.id` | Database ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `publication_audience_criteria.(tenant_id,publication_id) -> publications.(tenant_id,id)` | Same-Tenant audience Publication FK | Composite ownership constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `publication_audience_criteria.(tenant_id,campus_id) -> campuses.(tenant_id,id)` | Same-Tenant audience Campus FK | Composite target constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `publication_audience_criteria.(tenant_id,academic_division_id) -> academic_divisions.(tenant_id,id)` | Same-Tenant audience Academic Division FK | Composite target constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `publication_audience_criteria.(tenant_id,programme_id) -> programmes.(tenant_id,id)` | Same-Tenant audience Programme FK | Composite target constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `publication_audience_criteria.(tenant_id,residence_id) -> residences.(tenant_id,id)` | Same-Tenant audience Residence FK | Composite target constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `campuses.tenant_id -> tenants.id` | Database ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `academic_divisions.tenant_id -> tenants.id` | Database ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `academic_divisions.(tenant_id,parent_academic_division_id) -> academic_divisions.(tenant_id,id)` | Same-Tenant parent FK | Composite ownership constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `academic_divisions.(tenant_id,merged_into_academic_division_id) -> academic_divisions.(tenant_id,id)` | Same-Tenant merge FK | Composite ownership constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `programmes.tenant_id -> tenants.id` | Database ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `programmes.(tenant_id,academic_division_id) -> academic_divisions.(tenant_id,id)` | Same-Tenant Programme affiliation FK | Composite ownership constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `programmes.(tenant_id,merged_into_programme_id) -> programmes.(tenant_id,id)` | Same-Tenant merge FK | Composite ownership constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `residences.tenant_id -> tenants.id` | Database ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `tenant_academic_year_config.tenant_id -> tenants.id` | One-to-one ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `guild_terms.tenant_id -> tenants.id` | Database ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `role_grants.tenant_id -> tenants.id` | Database ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `role_grants.(tenant_id,guild_term_id) -> guild_terms.(tenant_id,id)` | Same-Tenant Role Grant term FK | Composite governance constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `role_grants.(tenant_id,membership_id) -> memberships.(tenant_id,id)` | Same-Tenant Role Grant Membership FK | Composite principal constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `sports.tenant_id -> tenants.id` | Database ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `competitions.tenant_id -> tenants.id` | Database ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `competitions.(tenant_id,sport_id) -> sports.(tenant_id,id)` | Same-Tenant Competition Sport FK | Composite ownership constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `competitions.(tenant_id,campus_id) -> campuses.(tenant_id,id)` | Same-Tenant Competition Campus FK | Composite affiliation constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `teams.tenant_id -> tenants.id` | Database ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `teams.(tenant_id,sport_id) -> sports.(tenant_id,id)` | Same-Tenant Team Sport FK | Composite ownership constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `fixtures.tenant_id -> tenants.id` | Database ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `fixtures.(tenant_id,competition_id) -> competitions.(tenant_id,id)` | Same-Tenant Fixture Competition FK | Composite ownership constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `fixtures.(tenant_id,home_team_id) -> teams.(tenant_id,id)` | Same-Tenant Fixture home Team FK | Composite ownership constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `fixtures.(tenant_id,away_team_id) -> teams.(tenant_id,id)` | Same-Tenant Fixture away Team FK | Composite ownership constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `fixtures.(tenant_id,campus_id) -> campuses.(tenant_id,id)` | Same-Tenant Fixture Campus FK | Composite affiliation constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `results.tenant_id -> tenants.id` | Database ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `results.(tenant_id,fixture_id) -> fixtures.(tenant_id,id)` | Same-Tenant Result Fixture FK | Composite ownership constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`; one logical Result per Fixture. | `CURRENT` |
| `result_revisions.tenant_id -> tenants.id` | Result revision ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `result_revisions.(tenant_id,result_id) -> results.(tenant_id,id)` | Same-Tenant Result revision FK | Composite history constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `result_revisions.(tenant_id,actor_membership_id) -> memberships.(tenant_id,id)` | Same-Tenant Result correction actor FK | Composite actor constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `audit_events.tenant_id -> tenants.id` | Audit event ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`; audit history is not deleted with a Tenant row. | `CURRENT` |
| `audit_events.(tenant_id,actor_membership_id) -> memberships.(tenant_id,id)` | Same-Tenant audit actor FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`; actor attribution cannot cross Tenant boundaries. | `CURRENT` |
| `organisers.tenant_id -> tenants.id` | Organiser ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `events.(tenant_id,organiser_id) -> organisers.(tenant_id,id)` | Same-Tenant Event Organiser FK | Nullable composite attribution constraint; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `tenant_module_states.tenant_id -> tenants.id` | Tenant module-state ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`; module consumers cannot create or update enablement rows. | `CURRENT` |
| `event_rsvps.tenant_id -> tenants.id` | Event participation ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `event_rsvps.(tenant_id,event_id) -> events.(tenant_id,id)` | Same-Tenant Event RSVP FK | Participation cannot point to an Event in another Tenant; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `event_rsvps.(tenant_id,membership_id) -> memberships.(tenant_id,id)` | Same-Tenant Membership RSVP FK | Participation cannot point to a Membership in another Tenant; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `event_rsvp_idempotency.tenant_id -> tenants.id` | RSVP idempotency ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `event_rsvp_idempotency.(tenant_id,event_id) -> events.(tenant_id,id)` | Same-Tenant RSVP idempotency Event FK | Retry records cannot cross the Event Tenant boundary; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `event_rsvp_idempotency.(tenant_id,membership_id) -> memberships.(tenant_id,id)` | Same-Tenant RSVP idempotency Membership FK | Retry records cannot cross the Membership Tenant boundary; `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |

| `xp_ledger_entries.tenant_id -> tenants.id` | XP ledger ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `xp_ledger_entries.(tenant_id,membership_id) -> memberships.(tenant_id,id)` | Same-Tenant XP ledger Membership FK | Ledger ownership cannot cross a Tenant boundary. | `CURRENT` |
| `xp_ledger_entries.(tenant_id,actor_membership_id) -> memberships.(tenant_id,id)` | Same-Tenant XP actor FK | Only future Membership-backed correction/reversal actors may be attributed; ordinary awards leave it null. | `CURRENT` |
| `xp_ledger_entries.(tenant_id,membership_id,source_entry_id) -> xp_ledger_entries.(tenant_id,membership_id,id)` | Same-Tenant XP corrective-source FK | Corrective facts must reference an existing ordinary source fact for the same Tenant and Membership. | `CURRENT` |
| `xp_source_claims.tenant_id -> tenants.id` | XP source-claim ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `xp_source_claims.(tenant_id,membership_id) -> memberships.(tenant_id,id)` | Same-Tenant XP source Membership FK | Conceptual uniqueness is always Tenant/Membership-local. | `CURRENT` |
| `xp_event_rsvp_source_claims.tenant_id -> tenants.id` | Typed Event source ownership FK | `ON DELETE RESTRICT`, `ON UPDATE CASCADE`. | `CURRENT` |
| `xp_event_rsvp_source_claims.(tenant_id,source_claim_id) -> xp_source_claims.(tenant_id,id)` | Same-Tenant typed source claim FK | Event RSVP source relations cannot bind a claim from another Tenant. | `CURRENT` |
| `xp_event_rsvp_source_claims.(tenant_id,event_id) -> events.(tenant_id,id)` | Same-Tenant Event source FK | An Event RSVP XP source cannot reference an Event in another Tenant. | `CURRENT` |
| `xpLedgerEntry.adjustmentIntentId` | Tenant-local immutable correction/reversal intent identity | Nullable for ordinary awards; required and unique within Tenant for corrective facts. | `CURRENT` |

The current ID-bearing Tenant-owned models are `memberships`, `publications`,
`publication_audience_criteria`, `campuses`, `academic_divisions`, `programmes`,
`residences`, `tenant_academic_year_config`, `tenant_module_states`,
`guild_terms`, `role_grants`, `sports`, `competitions`, `teams`, `fixtures`,
`results`, `result_revisions`, `organisers`, `event_rsvps`,
`event_rsvp_idempotency`, `audit_events`, `xp_ledger_entries`,
`xp_source_claims`, and `xp_event_rsvp_source_claims`, with `tenants` as their
Tenant root. `publicationAudienceCriteria.academicYear` is an ordinary numeric
audience attribute, not an entity identifier. The global Auth tables contain only Better Auth account, credential, session, verification, and MFA credential fields. The engineering-only MFA candidate adds `auth_two_factors.id` and `user_id` (unique Global User FK), account enrollment state and a server-owned session `mfa_verified_at` timestamp. These are global security facts, not Tenant authority or Membership assurance. MFA credentials and recovery codes are encrypted by the provider; none may be projected into Tenant resources, analytics, or audit payloads. OAuth and production Auth remain disabled.

## Future identifier classes

| Identifier class | Intended owner/use boundary | Classification |
| --- | --- | --- |
| Global User ID | Global account identity and security/account operations only; never a cross-Tenant behavioral join. | `CURRENT` |
| Tenant-local analytics pseudonym | Tenant-local analytics events, reports, and approved exports. | `FUTURE_REQUIRED` |
| Verification evidence identifiers | Tenant Membership assurance/evidence records. | `FUTURE_REQUIRED` |
| Poll participation receipt identifiers | Tenant-local poll participation and privacy mechanism. | `FUTURE_REQUIRED` |
| Voice identity-access/audit identifiers | Separately granted, audited Tenant-local Voice identity access. | `FUTURE_REQUIRED` |
| XP/Streak source identifiers | Tenant-local ledger/source and idempotency attribution. | `CURRENT` for the Event RSVP producer; other source types remain future-gated. |
| Notification identifiers | Tenant-local notification, preference, delivery, and grouping records. | `FUTURE_REQUIRED` |

No concrete format is prescribed for these future classes by A4.

## Forbidden global behavioral links

| Identifier/link | Prohibited use | Classification |
| --- | --- | --- |
| `identitySubjectId` as a behavioral key | Must not key global XP, Level, Streak, Poll, Voice, event, opportunity, notification, engagement, or behavioral analytics stores. | `FORBIDDEN_GLOBAL_BEHAVIORAL_LINK` |
| Future Global User ID as a behavioral key | Must not join Tenant behavior across universities or enter Tenant behavioral reports/exports. | `FORBIDDEN_GLOBAL_BEHAVIORAL_LINK` |
| Global account/contact identifier as a Tenant profile key | Must not replace `tenantId + membershipId` or an approved Tenant-local pseudonym. | `FORBIDDEN_GLOBAL_BEHAVIORAL_LINK` |

Tenant behavioral stores must anchor through `tenantId + membershipId` or an
approved Tenant-local pseudonym. Account recovery and security communication
may use the global account boundary, but must remain neutral about Tenant
Memberships and activity.

## Ownership notes

- `tenant.id` is a root/ownership identifier, not a global behavioral key.
- `membership.id` is a Tenant-local resource identifier and is never exposed
  as evidence that another Tenant Membership exists.
- `authUser.id` is the current opaque `identitySubjectId`; it may locate one Membership only when paired with the
  active Tenant for ordinary Membership/resource resolution. Global scope does not authorize Membership enumeration. The sole separately reviewed account-self choice exception below projects only eligible Tenant slug/name, not Memberships.
- A cursor contains position only. Its ID/timestamp cannot override the
  requested Tenant scope.
- Future audit, export, analytics, notification, jobs, search, cache, media,
  and Auth identifier classes require their own reviewed Tenant boundary.

### V1.4 engineering candidate — account-self University selection exception

`ACCOUNT_SELF_MEMBERSHIP_DISCOVERY` is an exact A2 registry class for
`src/server/auth/read-own-university-choices.ts#readOwnUniversityChoices`
and `src/app/(auth)/select-university/page.tsx#default (SelectUniversityPage)`. It is
not a global exemption or a generic Membership repository operation. The
current uncached signed provider subject is the only identity input. Join
its verified Membership relation to active Tenants, project exactly
`slug` and `displayName`, canonical slug order, fixed cap + 1. No
Membership ID, identity, profile, assurance, behavior, other account or
unrelated institution is serialized. No subject/tenant request parameter,
cookie, global directory, cache or cross-university behavioral join grants
authority. The existing selection action resolves again against live
Membership and Tenant before setting the selection hint. Invalid data,
revoked session, and provider/read errors fail closed; code fallback remains.
This independent engineering scope is not A3/Auth production signoff or
restricted-role permission proof.

V1.4 unexposed Result score draft preparation: no new identity class, cross-Tenant relation or Global User behavior. Literal trusted Tenant ID + actor Membership/provider subject/current MFA reference taken from server-only context; typed command carries exact existing Fixture or Result UUID, scores and expected version only. Prepare scoped Fixture→Result row locks, rebind `(result.tenantId, result.fixtureId)` to exact locked Fixture (draft FK not assumed immutable), existing A6 actor Membership same Tenant, no transport or actor IDs in student DTO. A2 `results.prepared-draft` + `results.authorized-prepared-draft` explicit negatives. Actual restricted role/transport still gated; no new grants or schema.

V1.4 local signed engineering Sports score-draft route: server-selected Tenant cookie is a hint only, current signed MFA subject resolves exact same-Tenant verified Membership and PMAFB sport.manage / sports / result. Existing Fixture and draft Result UUIDs are selection/position only (scope rechecked); complete Fixture with all-Results left join then absent/private draft filter, composite joins to sport/competition/teams/campus. Minimal authorized projection selected university label, Fixture/Result ID, teams/date/competition/campus, draft score and version, no actor/session/hash/foreign/revision or student unpublished detail. Every save binds displayed resource and version, rechecks signed current authority, and invokes the existing prepared atomic A6 executor unchanged. Exact disposable test route only, no new schema, real role, production publication or Global User behavior. A2 results.publisher-route/read/save and results.publisher-drafts probes.

### V1.4 Quiz local persistence registration (A10 candidate, no runtime authority)

Seven locally registered Tenant-owned relations preserve the existing A2/A4 rule; actual 0028 migration authorized for execution only on separately authorized new task-owned disposable targets, never existing/shared/production. No Global User or cross-Tenant behavioral key, staff bank/replacement permission, live producer or real publication/quiz authority follows.

| Identifier | Ownership / semantics | Candidate boundary |
|---|---|---|
| `quiz_editions.(tenant_id,id,local_day)` | One Tenant-local calendar Day; immutable timezone/open/close, exact current snapshot pointer. | Local schema |
| `quiz_snapshots.(tenant_id,edition_id,id,revision)` | Immutable exact edition revision; source question ID/version and opaque question/option IDs in private snapshot items are provenance placeholders, not actual tenant approval. | Private server only |
| `quiz_snapshot_items.(tenant_id,edition_id,snapshot_id,slot,source_question_id,question_id)` | Five immutable exact snapshot items with tenant-local source/question IDs and private option/correct-option data, no selected answers or student owner. | Private content snapshot |
| `quiz_attempts.(tenant_id,membership_id,id,edition_day)` | Stable Membership-owned logical day source, paired same-Tenant Membership and edition; no Global User ID. | Private, one/day |
| `quiz_attempt_generations.(tenant_id,membership_id,source_id,generation,attempt_id,completed_version)` | Exact source/revision/version lineage and accepted UTC; one-way receipt issuance marker has no answer content. | Private own aggregate; no raw selected answers |
| `quiz_completion_sources.(tenant_id,membership_id,source_id,claim_id,ledger_id)` | Stable same-Tenant typed combined source/reciprocal claim and exactly matching ledger, independent of receipt, generation replacement or request key; no actual producer enabled. | Immutable local schema |
| `quiz_retry_receipts.(tenant_id,membership_id,source_id,generation,completed_version,accepted_at)` | Exact same-owner private completed-generation link, one opaque idempotency key, separate receipt-purpose key ID/MAC and accepted UTC+48 elapsed hours. Never a behavioral source ID, Global User link, public/support/audit/ledger projection or raw selected answer. Snapshot MAC/key ID private and independent. | Private limited receipt, no actual key/cleanup/rights approval |

The four exact circular/reciprocal deferred foreign keys (edition current snapshot, attempt current generation, typed completion to generation and XP claim) and append-only/terminal/receipt triggers remain custom SQL 0028 constraints as in existing XP reciprocal convention, not modeled as immediate Drizzle FKs. Actual restricted projection/role permissions, signed producer, physical row deletion/backup/rights/key management require their separate A3/A6/A7 and feature reviews. The local migration metadata and real isolated catalog/negative evidence do not establish real release or data policy.

## V1.4 local Sponsorship 0029 identifier inventory — isolated candidate, no serving

| Identifier / relationship | Classification and boundary | Current state |
| --- | --- | --- |
| `sponsors.(tenant_id,id)` | Tenant-local Sponsor identity; no Global User, account, private contact or notes. | Local structural candidate |
| `sponsor_placements.(tenant_id,id,sponsor_id)` | Tenant-local ad/flight and exact same-Tenant Sponsor; one placement identity. | Local structural candidate |
| `sponsor_placements.sponsor_version` | Immutable exact approved Sponsor name/category revision snapshot, not FK to mutable revision; current Sponsor recheck still required. | Local structural candidate |
| `sponsor_placements.creative_ref` | Opaque creative reference only; not approved media relation, external URL, asset identity authority or student identifier. A8 held. | Local structural candidate |
| `sponsor_placements.(tenant_id,creator_membership_id)` | Same-Tenant governance actor, not a student viewing/clicking or behavior identifier. | Local structural candidate |
| `sponsor_placements.(tenant_id,approved_by_membership_id)` | Same-Tenant approval actor bound exact version/material/affirmation/policy/chronology; not a role or identity proof by itself. | Local structural candidate |
| `sponsor_placements.(tenant_id,suspended_by_membership_id)` | Same-Tenant safety suspension actor, no student metrics. | Local structural candidate |
| `sponsors.tenant_id -> tenants.id` | Tenant ownership FK with RESTRICT. | Local structural candidate |
| `sponsor_placements.tenant_id -> tenants.id` | Tenant ownership FK with RESTRICT. | Local structural candidate |
| `sponsor_placements.(tenant_id,sponsor_id) -> sponsors.(tenant_id,id)` | Same-Tenant Sponsor FK with RESTRICT. | Local structural candidate |
| `sponsor_placements.(tenant_id,campus_id) -> campuses.(tenant_id,id)` | Optional exact same-Tenant Campus targeting; university iff null; no assurance/behavior targeting. | Local structural candidate |
| `sponsor_placements.(tenant_id,creator_membership_id) -> memberships.(tenant_id,id)` | Exact same-Tenant governance actor. | Local structural candidate |
| `sponsor_placements.(tenant_id,approved_by_membership_id) -> memberships.(tenant_id,id)` | Exact same-Tenant governance approval actor. | Local structural candidate |
| `sponsor_placements.(tenant_id,suspended_by_membership_id) -> memberships.(tenant_id,id)` | Exact same-Tenant governance suspension actor. | Local structural candidate |

No metrics/event/identity joins, Global User behavior, private sponsor contact, real creative/policy/authority, A6 writer or user-facing serving. A3/A6/A7/A8/A11/FG14/OD09/OD13 applicable gates remain. Exact independently reviewed additive local schema and custom SQL structural guards only; existing/shared/production DB unchanged.

Unexposed local Sponsor/draft transaction: server-derived exact Tenant + Membership + signed-subject reference rechecked; client command contains resource target/expected version and material only. Feature-private synthetic authority request term/grant/session identity and `SyntheticSaveAttempt.id` are transient binding facts, never app persistence/audit payload or student/report identifiers. Synthetic transaction marker only exact Tenant/actorMembership/resource/version/time/action/lifecycle; no actual A6 composition, raw material or Global User behavior. Unexposed approval binds the existing placement revision, current policy version, exact actor and session-bound synthetic sensitive reauthentication plus the distinct current create grant when actor is the creator. These and `SyntheticApprovalAttempt.id` remain transient; approval/suspension use only existing 0029 actor and lifecycle fields. Marker facts are limited to revision, lifecycle, policy version and affirmation (approval) or prior approved version (suspension). No new Global User behavior, actual grant or serving. Local 0030 adds only dormant closed capability names (structural Guild Administrator/Sponsorship scope) and minimized closed A6 Sponsor/Placement event names/facts on the existing Tenant-owned governance/audit rows. No new identifier, actor model, resource-to-user join, real grant or A6 writer; current authorizers deny the four new capability names before any business authority lookup. Existing same-Tenant actor/resource/version and immutable audit history remain. Local unexposed typed Sponsor A6 append re-reads only exact scoped current resource version/lifecycle/approval and relevant actor/time facts and verifies the current Tenant HMAC head; test-only injected key and current synthetic business actor, no new identifiers or returned chain/hash/key data. Actual A3/A6 production authority/key/policy/creative/serving gates still open.

V1.4 local engineering Event Publisher ordinary draft workspace uses only existing selected Tenant context, current signed MFA/session Membership, existing same-Tenant Event ID/campus ID and expected version; bounded draft/active Campus projection, cursor own Tenant, no new Global User behavior or persisted identifier. Ordinary Members/entire-tenant, null organiser, no lifecycle history/cancellation/targeted criteria; locked existing state plus current authority before mutation. No production role, public publish/delivery or new Event data model is authorized by this local test-only route.

V1.4 local signed Play preview: selected university cookie and server-bound subject/Membership are consistency hints only; each action re-resolves trusted context and transaction-local provider session. Whole-account role check returns a private own-subject boolean solely to determine current MFA requirement, never enumerates other university data. Exact active Tenant/module/verified Membership and own quiz edition/generation/receipt checked within scoped locks; no answer key, credential, other member, or cross-Tenant history returned; progress and provisional level use existing own XP projection only. Exact isolated synthetic scope, no real A3/A7/U2, rewards, data export or publish authority. A2 play.* scoped negatives.
