import { randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { describe, it, expect } from "vitest";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq, sql } from "drizzle-orm";
import * as schema from "@/server/db/schema";
import { createOpportunityDraftInTransaction, editOpportunityDraftInTransaction, findOpportunityReadCandidate, listActiveOpportunityReadCandidates, readActiveOpportunityCandidatePage, appendOpportunityVettingInTransaction, readCurrentOpportunityVettingInTransaction } from "@/server/repositories/opportunity-repository";

const url = process.env.DATABASE_URL;
if (process.env.CAMPUSHUB_DB_INTEGRATION !== "1" || !url ||
    url !== process.env.CAMPUSHUB_AUTH_TEST_DATABASE_URL) throw new Error("Dedicated integration target required");
const target = new URL(url);
const disposableName = process.env.CAMPUSHUB_OPPORTUNITY_DISPOSABLE_DB;
if (disposableName !== undefined && !/^campushub_assessment_[a-f0-9]{16}_auth_test$/.test(disposableName)) throw new Error("Invalid explicit disposable database name");
const expectedDatabase = disposableName ?? "campushub_auth_test";
if (target.hostname !== "127.0.0.1" || target.port !== "55435" || target.pathname !== "/" + expectedDatabase) {
  throw new Error("Wrong isolated test database");
}

async function rejectSql(client: PoolClient, query: string, parameters: unknown[], code: string) {
  await client.query("savepoint negative_case");
  try {
    await expect(client.query(query, parameters)).rejects.toMatchObject({ code });
  } finally {
    await client.query("rollback to savepoint negative_case");
    await client.query("release savepoint negative_case");
  }
}

describe("Opportunity PostgreSQL foundation", () => {
  it("creates server-owned drafts and atomic targeted criteria; rejects foreign targets and forged inputs", async () => {
    const pool = new Pool({ connectionString: url });
    const database = drizzle({ client: pool, schema });
    const a = randomUUID(), b = randomUUID(), local = randomUUID(), foreign = randomUUID();
    const rollback = new Error("intentional fixture rollback");
    const draft = { type: "internship", title: "  Synthetic placement  ", description: "Description", providerName: "Provider", eligibility: "Eligibility", deadline: new Date(Date.now() + 86400000), applicationMethod: "Online", applicationUrl: "https://EXAMPLE.org/apply", visibility: "MEMBERS", audienceMode: "entire_tenant", audienceGroups: [] };
    const campusGroup = (id: string) => ({ dimension: "campus", provenancePolicy: "authoritative_only", campusIds: [id] });
    const yearGroup = (year: number) => ({ dimension: "academic_year", provenancePolicy: "authoritative_only", academicYears: [year] });
    try {
      expect((await pool.query("select current_database() as name")).rows[0]?.name).toBe(expectedDatabase);
      await expect(database.transaction(async tx => {
        await tx.insert(schema.tenants).values([a,b].map(id => ({ id, slug: "opp-" + id, displayName: "Synthetic Opportunity Tenant", status: "active" as const, timezone: "Africa/Kampala" })));
        await tx.insert(schema.campuses).values([{ id: local, tenantId: a, label: "Local Campus", status: "active" }, { id: foreign, tenantId: b, label: "Foreign Campus", status: "active" }]);
        await tx.insert(schema.tenantAcademicYearConfig).values({ tenantId: a, minimumYear: 1, maximumYear: 4 });
        expect(await createOpportunityDraftInTransaction(tx, a, { ...draft, tenantId: b })).toBeNull();
        expect(await createOpportunityDraftInTransaction(tx, a, { ...draft, version: 7 })).toBeNull();
        expect(await createOpportunityDraftInTransaction(tx, a, { ...draft, audienceMode: "targeted", audienceGroups: [campusGroup(foreign)] })).toBeNull();
        expect(await createOpportunityDraftInTransaction(tx, a, { ...draft, audienceMode: "targeted", audienceGroups: [yearGroup(5)] })).toBeNull();
        expect(await tx.select().from(schema.opportunities).where(eq(schema.opportunities.tenantId, a))).toHaveLength(0);
        const ordinary = await createOpportunityDraftInTransaction(tx, a, draft);
        expect(ordinary).toMatchObject({ tenantId: a, lifecycle: "draft", version: 1, publishAt: null, title: "Synthetic placement", applicationUrl: "https://example.org/apply" });
        const targeted = await createOpportunityDraftInTransaction(tx, a, { ...draft, audienceMode: "targeted", audienceGroups: [campusGroup(local), yearGroup(3), { dimension: "residence", provenancePolicy: "allow_self_declared", residenceTargets: [{ kind: "non_resident" }] }] });
        expect(targeted).toMatchObject({ tenantId: a, audienceMode: "targeted", lifecycle: "draft", version: 1 });
        const criteria = await tx.select().from(schema.opportunityAudienceCriteria).where(and(eq(schema.opportunityAudienceCriteria.tenantId, a), eq(schema.opportunityAudienceCriteria.opportunityId, targeted!.id)));
        expect(criteria).toHaveLength(3);
        expect(criteria).toEqual(expect.arrayContaining([expect.objectContaining({ dimension: "campus", campusId: local }), expect.objectContaining({ dimension: "academic_year", academicYear: 3 }), expect.objectContaining({ dimension: "residence", residenceTarget: "non_resident" })]));
        expect(await tx.select().from(schema.opportunityAudienceCriteria).where(eq(schema.opportunityAudienceCriteria.opportunityId, ordinary!.id))).toHaveLength(0);
        expect(await tx.select().from(schema.opportunities).where(eq(schema.opportunities.tenantId, b))).toHaveLength(0);
        throw rollback;
      })).rejects.toBe(rollback);
      expect(await database.select().from(schema.opportunities).where(eq(schema.opportunities.tenantId, a))).toHaveLength(0);
      expect(await database.select().from(schema.opportunityAudienceCriteria).where(eq(schema.opportunityAudienceCriteria.tenantId, a))).toHaveLength(0);
    } finally {
      await pool.end();
    }
  });

  it("edits only the exact current draft, replaces its audience and retains historical vetting", async () => {
    const pool = new Pool({ connectionString: url });
    const database = drizzle({ client: pool, schema });
    const a = randomUUID(), b = randomUUID(), campus = randomUUID(), foreignCampus = randomUUID(), actor = randomUUID();
    const rollback = new Error("intentional fixture rollback");
    const draft = { type: "internship", title: "Original", description: "Description", providerName: "Provider", eligibility: "Eligibility", deadline: new Date(Date.now() + 86400000), applicationMethod: "Online", applicationUrl: "https://example.org/apply", visibility: "MEMBERS", audienceMode: "targeted", audienceGroups: [{ dimension: "campus", provenancePolicy: "authoritative_only", campusIds: [campus] }] };
    try {
      expect((await pool.query("select current_database() as name")).rows[0]?.name).toBe(expectedDatabase);
      await expect(database.transaction(async tx => {
        await tx.insert(schema.tenants).values([a,b].map(id => ({ id, slug: "opp-" + id, displayName: "Synthetic Opportunity Tenant", status: "active" as const, timezone: "Africa/Kampala" })));
        await tx.insert(schema.campuses).values([{ id: campus, tenantId: a, label: "Local", status: "active" }, { id: foreignCampus, tenantId: b, label: "Foreign", status: "active" }]);
        await tx.insert(schema.memberships).values({ id: actor, tenantId: a, identitySubjectId: "opp-" + actor, assuranceLevel: "L2", lifecycle: "verified" });
        const original = await createOpportunityDraftInTransaction(tx, a, draft);
        const id = original!.id;
        const other = await createOpportunityDraftInTransaction(tx, b, { ...draft, audienceGroups: [{ ...draft.audienceGroups[0], campusIds: [foreignCampus] }] });
        await tx.insert(schema.opportunityVettingRecords).values({ tenantId: a, opportunityId: id, checkedVersion: 1, checkedUrl: original!.applicationUrl, actorMembershipId: actor, checkedAt: new Date(), providerIdentity: "confirmed", paymentRequirement: "none", contactDetails: "confirmed", awardingBody: "unknown", domainMismatch: false, redirect: false });
        const editedInput = { ...draft, title: "Edited", applicationUrl: "https://example.org/new", audienceMode: "entire_tenant", audienceGroups: [] };
        expect(await editOpportunityDraftInTransaction(tx, b, id, 1, editedInput)).toBeNull();
        expect(await editOpportunityDraftInTransaction(tx, a, id, 2, editedInput)).toBeNull();
        expect(await editOpportunityDraftInTransaction(tx, a, id, 1, { ...draft, audienceGroups: [{ ...draft.audienceGroups[0], campusIds: [foreignCampus] }] })).toBeNull();
        expect(await tx.select().from(schema.opportunities).where(eq(schema.opportunities.id, id))).toEqual([original]);
        const edited = await editOpportunityDraftInTransaction(tx, a, id, 1, editedInput);
        expect(edited).toMatchObject({ id, tenantId: a, version: 2, title: "Edited", applicationUrl: "https://example.org/new", audienceMode: "entire_tenant", lifecycle: "draft" });
        expect(edited!.updatedAt.getTime()).toBeGreaterThanOrEqual(original!.updatedAt.getTime());
        expect(await editOpportunityDraftInTransaction(tx, a, id, 1, draft)).toBeNull();
        expect(await tx.select().from(schema.opportunityAudienceCriteria).where(eq(schema.opportunityAudienceCriteria.opportunityId, id))).toHaveLength(0);
        expect(await tx.select().from(schema.opportunityAudienceCriteria).where(eq(schema.opportunityAudienceCriteria.opportunityId, other!.id))).toHaveLength(1);
        expect(await tx.select().from(schema.opportunityVettingRecords).where(eq(schema.opportunityVettingRecords.opportunityId, id))).toEqual([expect.objectContaining({ checkedVersion: 1, checkedUrl: original!.applicationUrl })]);
        const retargeted = await editOpportunityDraftInTransaction(tx, a, id, 2, draft);
        expect(retargeted).toMatchObject({ version: 3, audienceMode: "targeted" });
        expect(await tx.select().from(schema.opportunityAudienceCriteria).where(eq(schema.opportunityAudienceCriteria.opportunityId, id))).toEqual([expect.objectContaining({ tenantId: a, campusId: campus })]);
        await tx.update(schema.opportunities).set({ lifecycle: "suspended" }).where(eq(schema.opportunities.id, id));
        expect(await editOpportunityDraftInTransaction(tx, a, id, 3, editedInput)).toBeNull();
        expect(await tx.select().from(schema.opportunities).where(eq(schema.opportunities.id, id))).toEqual([expect.objectContaining({ lifecycle: "suspended", version: 3, title: "Original" })]);
        throw rollback;
      })).rejects.toBe(rollback);
      expect(await database.select().from(schema.opportunities).where(eq(schema.opportunities.tenantId, a))).toHaveLength(0);
      expect(await database.select().from(schema.opportunityAudienceCriteria).where(eq(schema.opportunityAudienceCriteria.tenantId, a))).toHaveLength(0);
      expect(await database.select().from(schema.opportunityVettingRecords).where(eq(schema.opportunityVettingRecords.tenantId, a))).toHaveLength(0);
    } finally {
      await pool.end();
    }
  });

  it("appends only exact draft-bound observations and retains blocked and historical checks", async () => {
    const pool = new Pool({ connectionString: url });
    const database = drizzle({ client: pool, schema });
    const a = randomUUID(), b = randomUUID(), actor = randomUUID(), foreignActor = randomUUID(), suspendedActor = randomUUID();
    const rollback = new Error("intentional fixture rollback");
    const draft = { type: "internship", title: "Synthetic placement", description: "Description", providerName: "Provider", eligibility: "Students", deadline: new Date(Date.now() + 86400000), applicationMethod: "Online", applicationUrl: "https://example.org/apply", visibility: "MEMBERS", audienceMode: "entire_tenant", audienceGroups: [] };
    try {
      expect((await pool.query("select current_database() as name")).rows[0]?.name).toBe(expectedDatabase);
      await expect(database.transaction(async tx => {
        await tx.insert(schema.tenants).values([a,b].map(id => ({ id, slug: "opp-" + id, displayName: "Synthetic Tenant", status: "active" as const, timezone: "Africa/Kampala" })));
        await tx.insert(schema.memberships).values([
          { id: actor, tenantId: a, identitySubjectId: "opp-" + actor, assuranceLevel: "L2", lifecycle: "verified" },
          { id: foreignActor, tenantId: b, identitySubjectId: "opp-" + foreignActor, assuranceLevel: "L2", lifecycle: "verified" },
          { id: suspendedActor, tenantId: a, identitySubjectId: "opp-" + suspendedActor, assuranceLevel: "L2", lifecycle: "suspended" },
        ]);
        const original = await createOpportunityDraftInTransaction(tx, a, draft);
        const foreign = await createOpportunityDraftInTransaction(tx, b, draft);
        const scope = { tenantId: a, opportunityId: original!.id, actorMembershipId: actor, expectedVersion: 1 };
        const facts = { tenantId: a, opportunityId: original!.id, checkedVersion: 1, checkedUrl: original!.applicationUrl,
          providerIdentity: "weak", paymentRequirement: "required", contactDetails: "unverifiable", awardingBody: "unknown",
          domainMismatch: true, redirect: false, prohibitedDomain: null, prohibitedCategory: false, prohibitedBehaviour: false };
        expect(await appendOpportunityVettingInTransaction(tx, { ...scope, actorMembershipId: foreignActor }, facts)).toBeNull();
        expect(await appendOpportunityVettingInTransaction(tx, { ...scope, actorMembershipId: suspendedActor }, facts)).toBeNull();
        expect(await appendOpportunityVettingInTransaction(tx, { ...scope, opportunityId: foreign!.id }, { ...facts, opportunityId: foreign!.id })).toBeNull();
        expect(await appendOpportunityVettingInTransaction(tx, scope, { ...facts, checkedUrl: "https://example.org/wrong" })).toBeNull();
        expect(await appendOpportunityVettingInTransaction(tx, scope, { ...facts, prohibitedDomain: "false" })).toBeNull();
        expect(await tx.select().from(schema.opportunityVettingRecords).where(eq(schema.opportunityVettingRecords.tenantId, a))).toHaveLength(0);
        expect(await readCurrentOpportunityVettingInTransaction(tx, scope)).toBeNull();
        expect(await readCurrentOpportunityVettingInTransaction(tx, { ...scope, tenantId: b })).toBeNull();
        const first = await appendOpportunityVettingInTransaction(tx, scope, facts);
        expect(first).toMatchObject({ ...facts, actorMembershipId: actor, checkedAt: expect.any(Date) });
        const second = await appendOpportunityVettingInTransaction(tx, scope, { ...facts, paymentRequirement: "unknown" });
        expect(second).toMatchObject({ paymentRequirement: "unknown", checkedVersion: 1, actorMembershipId: actor });
        expect(second!.id).not.toBe(first!.id);
        // Synthetic precision/corruption cases use new rows in disposable savepoints.
        // Never rewrite historical rows: migration 0027 enforces the repository's contract.
        for (const scenario of ["ordered", "tie", "wrong-url", "future"] as const) {
          const undo = new Error("rollback-only precision fixture");
          await expect(tx.transaction(async nested => {
            const precision = await createOpportunityDraftInTransaction(nested, a, draft);
            if (!precision) throw new Error("Missing precision scenario draft");
            const scoped = { ...scope, opportunityId: precision.id };
            const preciseFacts = { ...facts, opportunityId: precision.id };
            const rawClock = (await nested.execute(sql`select clock_timestamp() as stamp`)).rows[0]?.stamp;
            const baseTime = new Date(new Date(String(rawClock)).getTime() - 1000).toISOString();
            const stamp = (microseconds: number) => sql`${baseTime}::timestamptz + ${microseconds} * interval '1 microsecond'`;
            const id1 = randomUUID(), id2 = randomUUID();
            await nested.insert(schema.opportunityVettingRecords).values([
              {...preciseFacts,id:id1,actorMembershipId:actor,checkedAt:stamp(1)},
              {...preciseFacts,id:id2,actorMembershipId:actor,paymentRequirement:"unknown",
                checkedUrl:scenario==="wrong-url"?"https://example.org/wrong":preciseFacts.checkedUrl,
                checkedAt:scenario==="future"?sql`clock_timestamp() + interval '1 hour'`:stamp(scenario==="tie"?1:2)},
            ]);
            const current = await readCurrentOpportunityVettingInTransaction(nested,scoped);
            if(scenario==="ordered")expect(current).toMatchObject({id:id2,actorMembershipId:actor,
              exactCheckedAt:baseTime.slice(0,-1)+"002Z",facts:{...preciseFacts,paymentRequirement:"unknown"}});
            else expect(current,scenario).toBeNull();
            throw undo;
          })).rejects.toBe(undo);
        }
        const edited = await editOpportunityDraftInTransaction(tx, a, original!.id, 1, { ...draft, applicationUrl: "https://example.org/updated" });
        expect(edited?.version).toBe(2);
        expect(await appendOpportunityVettingInTransaction(tx, scope, facts)).toBeNull();
        const nextScope = { ...scope, expectedVersion: 2 };
        expect(await readCurrentOpportunityVettingInTransaction(tx, scope)).toBeNull();
        expect(await readCurrentOpportunityVettingInTransaction(tx, nextScope)).toBeNull();
        expect(await appendOpportunityVettingInTransaction(tx, nextScope, { ...facts, checkedVersion: 2 })).toBeNull();
        const nextFacts = { ...facts, checkedVersion: 2, checkedUrl: edited!.applicationUrl };
        expect(await appendOpportunityVettingInTransaction(tx, nextScope, nextFacts)).toMatchObject({ checkedVersion: 2, checkedUrl: edited!.applicationUrl });
        expect(await readCurrentOpportunityVettingInTransaction(tx, nextScope)).toMatchObject({ facts: nextFacts, actorMembershipId: actor });
        await tx.update(schema.opportunities).set({ lifecycle: "suspended" }).where(eq(schema.opportunities.id, original!.id));
        expect(await appendOpportunityVettingInTransaction(tx, nextScope, nextFacts)).toBeNull();
        expect(await readCurrentOpportunityVettingInTransaction(tx, nextScope)).toBeNull();
        const history = await tx.select().from(schema.opportunityVettingRecords).where(eq(schema.opportunityVettingRecords.tenantId, a));
        expect(history).toHaveLength(3);
        expect(history).toEqual(expect.arrayContaining([first, second, expect.objectContaining({ checkedVersion: 2 })]));
        expect(await tx.select().from(schema.opportunityVettingRecords).where(eq(schema.opportunityVettingRecords.tenantId, b))).toHaveLength(0);
        throw rollback;
      })).rejects.toBe(rollback);
      expect(await database.select().from(schema.opportunityVettingRecords).where(eq(schema.opportunityVettingRecords.tenantId, a))).toHaveLength(0);
    } finally {
      await pool.end();
    }
  });

  it("reads consistent same-Tenant published candidates, preserves all audience values and excludes hidden or expired listings", async () => {
    const pool = new Pool({ connectionString: url });
    const database = drizzle({ client: pool, schema });
    const a = randomUUID(), b = randomUUID(), campus1 = randomUUID(), campus2 = randomUUID();
    const rollback = new Error("intentional fixture rollback");
    const now = Date.now();
    const draft = { type: "internship", title: "Candidate", description: "Description", providerName: "Provider", eligibility: "Eligibility", deadline: new Date(now + 86400000), applicationMethod: "Online", applicationUrl: "https://example.org/apply", visibility: "MEMBERS", audienceMode: "entire_tenant", audienceGroups: [] };
    try {
      expect((await pool.query("select current_database() as name")).rows[0]?.name).toBe(expectedDatabase);
      await expect(database.transaction(async tx => {
        await tx.insert(schema.tenants).values([a,b].map(id => ({ id, slug: "opp-" + id, displayName: "Synthetic Tenant", status: "active" as const, timezone: "Africa/Kampala" })));
        await tx.insert(schema.campuses).values([campus1,campus2].map(id => ({ id, tenantId: a, label: id, status: "active" as const })));
        await tx.insert(schema.tenantAcademicYearConfig).values({ tenantId: a, minimumYear: 1, maximumYear: 4 });
        const groups = [{ dimension: "campus", provenancePolicy: "authoritative_only", campusIds: [campus1,campus2] }, { dimension: "academic_year", provenancePolicy: "allow_self_declared", academicYears: [1,2] }];
        const targeted = await createOpportunityDraftInTransaction(tx, a, { ...draft, audienceMode: "targeted", audienceGroups: groups });
        const ordinary = await createOpportunityDraftInTransaction(tx, a, { ...draft, deadline: new Date(now + 172800000) });
        const expired = await createOpportunityDraftInTransaction(tx, a, { ...draft, deadline: new Date(now - 3600000) });
        const foreign = await createOpportunityDraftInTransaction(tx, b, draft);
        const hidden = await createOpportunityDraftInTransaction(tx, a, draft);
        const future = await createOpportunityDraftInTransaction(tx, a, draft);
        // Synthetic fixtures only; no real publish path is invoked.
        for (const row of [targeted,ordinary,expired,foreign]) await tx.update(schema.opportunities).set({ lifecycle: "published", publishAt: new Date(now - 7200000) }).where(eq(schema.opportunities.id, row!.id));
        await tx.update(schema.opportunities).set({ lifecycle: "published", publishAt: new Date(now + 3600000) }).where(eq(schema.opportunities.id, future!.id));
        expect(await findOpportunityReadCandidate(tx, a, foreign!.id)).toBeNull();
        expect(await findOpportunityReadCandidate(tx, a, hidden!.id)).toBeNull();
        expect(await findOpportunityReadCandidate(tx, a, future!.id)).toBeNull();
        const detail = await findOpportunityReadCandidate(tx, a, targeted!.id);
        expect(detail).toMatchObject({ opportunity: { id: targeted!.id, tenantId: a }, audience: { publicationId: targeted!.id, tenantId: a, mode: "targeted" }, readAt: expect.any(Date) });
        expect(detail!.audience.groups).toEqual(expect.arrayContaining([{ dimension: "campus", provenancePolicy: "authoritative_only", campusIds: expect.arrayContaining([campus1,campus2]) }, { dimension: "academic_year", provenancePolicy: "allow_self_declared", academicYears: expect.arrayContaining([1,2]) }]));
        expect((await listActiveOpportunityReadCandidates(tx, a, 1)).map(record => record.opportunity.id)).toEqual([targeted!.id]);
        expect((await listActiveOpportunityReadCandidates(tx, a, 10)).map(record => record.opportunity.id)).toEqual([targeted!.id, ordinary!.id]);
        expect((await findOpportunityReadCandidate(tx, a, expired!.id))?.opportunity.id).toBe(expired!.id);
        await tx.update(schema.opportunities).set({ lifecycle: "expired" }).where(eq(schema.opportunities.id, expired!.id));
        expect((await findOpportunityReadCandidate(tx, a, expired!.id))?.opportunity.lifecycle).toBe("expired");
        await tx.update(schema.opportunityAudienceCriteria).set({ provenancePolicy: "allow_self_declared" }).where(and(eq(schema.opportunityAudienceCriteria.opportunityId, targeted!.id), eq(schema.opportunityAudienceCriteria.campusId, campus1)));
        expect(await findOpportunityReadCandidate(tx, a, targeted!.id)).toBeNull();
        const preciseBase = new Date(now + 86400000).toISOString();
        await tx.update(schema.opportunities).set({ deadline: sql`${preciseBase}::timestamptz + interval '1 microsecond'` }).where(eq(schema.opportunities.id, targeted!.id));
        await tx.update(schema.opportunities).set({ deadline: sql`${preciseBase}::timestamptz + interval '2 microseconds'` }).where(eq(schema.opportunities.id, ordinary!.id));
        const first = await readActiveOpportunityCandidatePage(tx, a, 1);
        expect(first.records).toEqual([]);
        expect(first.next).toEqual({ tenantId: a, id: targeted!.id, deadline: preciseBase.slice(0, -1) + "001Z" });
        expect(await readActiveOpportunityCandidatePage(tx, b, 1, first.next!)).toEqual({ records: [], next: null });
        const second = await readActiveOpportunityCandidatePage(tx, a, 1, first.next!);
        expect(second.records.map(record => record.opportunity.id)).toEqual([ordinary!.id]);
        expect(second.next).toBeNull();
        await tx.insert(schema.opportunityAudienceCriteria).values({ tenantId: a, opportunityId: ordinary!.id, dimension: "campus", provenancePolicy: "authoritative_only", campusId: campus1 });
        expect(await findOpportunityReadCandidate(tx, a, ordinary!.id)).toBeNull();
        expect(await listActiveOpportunityReadCandidates(tx, a, 10)).toEqual([]);
        for (const lifecycle of ["under_review", "suspended"] as const) {
          await tx.update(schema.opportunities).set({ lifecycle }).where(eq(schema.opportunities.id, expired!.id));
          expect(await findOpportunityReadCandidate(tx, a, expired!.id)).toBeNull();
        }
        throw rollback;
      })).rejects.toBe(rollback);
    } finally {
      await pool.end();
    }
  });

  it("stores a draft and vetting checklist; rejects cross-Tenant references and invalid lifecycle/criteria", async () => {
    const pool = new Pool({ connectionString: url });
    const client = await pool.connect();
    try {
      expect((await client.query("select current_database() as name")).rows[0]?.name).toBe(expectedDatabase);
      await client.query("begin");
      const a = randomUUID(), b = randomUUID(), opportunity = randomUUID(), campus = randomUUID();
      const reviewer = randomUUID(), foreignReviewer = randomUUID();
      for (const id of [a,b]) await client.query(
        "insert into tenants(id,slug,display_name,status,timezone) values($1,$2,'Synthetic Opportunity Tenant','active','Africa/Kampala')",
        [id,"opp-"+id]);
      await client.query("insert into campuses(id,tenant_id,label,status) values($1,$2,'Synthetic Campus','active')",[campus,b]);
      for (const [id, tenant] of [[reviewer,a],[foreignReviewer,b]]) await client.query(
        "insert into memberships(id,tenant_id,identity_subject_id,assurance_level,lifecycle) values($1,$2,$3,'L2','verified')",
        [id,tenant,"opp-"+id]);
      await client.query(
        "insert into opportunities(id,tenant_id,type,title,description,provider_name,eligibility,deadline,application_method,application_url,visibility,audience_mode) values($1,$2,'internship','Synthetic internship','Description','Provider','Eligibility',clock_timestamp()+interval '1 day','Apply online','https://example.org/apply','MEMBERS','targeted')",
        [opportunity,a]);
      expect((await client.query("select lifecycle,version,publish_at from opportunities where tenant_id=$1 and id=$2",[a,opportunity])).rows[0])
        .toEqual({lifecycle:"draft",version:1,publish_at:null});
      const criterion = "insert into opp_audience_criteria(tenant_id,opportunity_id,dimension,provenance_policy,campus_id) values($1,$2,'campus','allow_self_declared',$3)";
      await rejectSql(client,criterion,[a,opportunity,campus],"23503");
      await rejectSql(client,criterion,[b,opportunity,campus],"23503");
      const year = "insert into opp_audience_criteria(tenant_id,opportunity_id,dimension,provenance_policy,academic_year) values($1,$2,'academic_year','allow_self_declared',$3)";
      await rejectSql(client,year,[a,opportunity,null],"23514");
      await client.query(year,[a,opportunity,4]);
      await rejectSql(client,year,[a,opportunity,4],"23505");
      const vetting = "insert into opportunity_vetting_records(tenant_id,opportunity_id,checked_version,checked_url,actor_membership_id,checked_at,provider_identity,payment_requirement,contact_details,awarding_body,domain_mismatch,redirect) values($1,$2,1,'https://example.org/apply',$3,clock_timestamp(),'confirmed',$4,'confirmed','unknown',false,false)";
      await rejectSql(client,vetting,[a,opportunity,foreignReviewer,"none"],"23503");
      await rejectSql(client,vetting,[b,opportunity,foreignReviewer,"none"],"23503");
      await rejectSql(client,vetting,[a,opportunity,reviewer,"unrecognized"],"23514");
      await client.query(vetting,[a,opportunity,reviewer,"required"]);
      expect((await client.query("select payment_requirement,prohibited_domain from opportunity_vetting_records where tenant_id=$1 and opportunity_id=$2",[a,opportunity])).rows[0]).toEqual({payment_requirement:"required",prohibited_domain:null});
      await rejectSql(client,"update opportunities set lifecycle='published' where id=$1",[opportunity],"23514");
      await rejectSql(client,"update opportunities set lifecycle='published',publish_at=deadline where id=$1",[opportunity],"23514");
      await rejectSql(client,"update opportunities set application_url='http://example.org' where id=$1",[opportunity],"23514");
      await rejectSql(client,"update opportunities set version=0 where id=$1",[opportunity],"23514");
    } finally {
      await client.query("rollback");
      client.release();
      await pool.end();
    }
  });
});
