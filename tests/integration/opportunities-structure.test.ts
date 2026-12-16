import { randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { describe, it, expect } from "vitest";

const url = process.env.DATABASE_URL;
if (process.env.CAMPUSHUB_DB_INTEGRATION !== "1" || !url ||
    url !== process.env.CAMPUSHUB_AUTH_TEST_DATABASE_URL) throw new Error("Dedicated integration target required");
const target = new URL(url);
if (target.hostname !== "127.0.0.1" || target.port !== "55435" || target.pathname !== "/campushub_auth_test") {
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
  it("stores a draft and vetting checklist; rejects cross-Tenant references and invalid lifecycle/criteria", async () => {
    const pool = new Pool({ connectionString: url });
    const client = await pool.connect();
    try {
      expect((await client.query("select current_database() as name")).rows[0]?.name).toBe("campushub_auth_test");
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
