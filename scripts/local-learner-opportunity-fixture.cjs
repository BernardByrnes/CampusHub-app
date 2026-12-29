// Disposable PostgreSQL fixture only. No live or shared DB connector is used.
const idShape = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function ownId(createHash, run, label, suffix) {
  const hex = createHash("sha256").update("campushub-learner-opportunity-fixture:" + run + ":" + label + ":" + suffix).digest("hex");
  return hex.slice(0,8)+"-"+hex.slice(8,12)+"-4"+hex.slice(13,16)+"-8"+hex.slice(17,20)+"-"+hex.slice(20,32);
}

async function seedFictionalLearnerOpportunities(client, { run, tenants }) {
  const { default: assert } = await import("node:assert/strict");
  const { createHash } = await import("node:crypto");
  assert(/^[a-f0-9]{16}$/.test(run) && Array.isArray(tenants) && tenants.length === 2);
  assert.deepEqual(tenants.map(tenant => tenant.label).sort(), ["alpha","beta"]);
  const values = tenants.flatMap(tenant => [tenant.tenantId, tenant.campusId, tenant.membershipId]);
  assert(values.every(value => idShape.test(value)) && new Set(values).size === values.length);
  const local = (await client.query(`select current_database() db, current_user owner, current_user=session_user "sameLogin",
     (select count(*) from pg_database where not datistemplate)::int "nonTemplateDbs"`)).rows[0];
  assert.deepEqual(local, { db: "campushub_hosted_local_" + run + "_auth_test", owner: "postgres", sameLogin: true, nonTemplateDbs: 2 });
  const output = [];
  await client.query("begin");
  try {
    await client.query("set local statement_timeout = '7s'");
    await client.query("lock table public.opportunities, public.opp_audience_criteria, public.opportunity_vetting_records in share row exclusive mode");
    const initial = (await client.query(`select
      (select count(*)::int from public.opportunities) opportunities,
      (select count(*)::int from public.opp_audience_criteria) criteria,
      (select count(*)::int from public.opportunity_vetting_records) vetting`)).rows[0];
    assert.deepEqual(initial, { opportunities: 0, criteria: 0, vetting: 0 }, "requires an empty local Opportunity fixture");
    for (const { label, tenantId, campusId, membershipId } of tenants) {
      const records = (await client.query(`select t.slug from public.tenants t join public.campuses c on c.tenant_id=t.id
        join public.memberships m on m.tenant_id=t.id and m.campus_id=c.id
        where t.id=$1 and c.id=$2 and m.id=$3`, [tenantId,campusId,membershipId])).rows;
      assert.deepEqual(records, [{ slug: "hosted-" + label + "-" + run }], "exact existing local tenant/campus/learner required");
      const campusName = label === "alpha" ? "Alpha" : "Beta";
      const items = [];
      for (let index = 1; index <= 26; index++) {
        const id = ownId(createHash,run,label,"listing-" + index);
        const type = index === 22 ? "graduate_role" : index % 3 === 0 ? "scholarship" : "internship";
        const lifecycle = index <= 23 ? "published" : index === 24 ? "expired" : index === 25 ? "under_review" : "draft";
        const statusLabel = index <= 21 ? (type === "scholarship" ? "Scholarship" : "Internship")
          : index === 22 ? "Graduate role Atlas" : index === 23 ? "Separate cohort Cedar"
          : index === 24 ? "Expired Amber" : index === 25 ? "Review Indigo" : "Draft Silver";
        const title = "Fictional " + campusName + " " + statusLabel + " " + String(index).padStart(2,"0");
        const url = "https://" + label + ".example.invalid/fictional-role-" + index;
        const targeted = index === 21 || index === 23;
        await client.query(`insert into public.opportunities
          (tenant_id,id,version,type,title,description,provider_name,eligibility,deadline,application_method,application_url,visibility,audience_mode,lifecycle,publish_at)
          values ($1,$2,1,$3::opportunity_type,$4,$5,$6,$7,
            case when $8=24 then transaction_timestamp()-interval '1 day'
              else transaction_timestamp()+interval '20 days'+floor($8::numeric/2)*interval '1 second' end,
            'None: fictional exercise only',$9,'MEMBERS',$10::publication_audience_mode,$11::opportunity_lifecycle,
            case when $8=26 then null else transaction_timestamp()-interval '2 days' end)`,
          [tenantId,id,type,title,"A practice listing. No real placement or award.", "Fictional " + campusName + " Foundation",
           "Fictional verified members only.",index,url,targeted?"targeted":"entire_tenant",lifecycle]);
        if (targeted) {
          await client.query(`insert into public.opp_audience_criteria
            (id,tenant_id,opportunity_id,dimension,provenance_policy,campus_id,academic_year)
            values ($1,$2,$3,$4::publication_audience_dimension,'authoritative_only',$5,$6)`,
            [ownId(createHash,run,label,"criterion-"+index),tenantId,id,index===21?"campus":"academic_year",
             index===21?campusId:null,index===23?6:null]);
        }
        if (index <= 24) {
          // Synthetic coherent evidence for this known training listing. It is not
          // a real source verification, publisher entitlement, or audit signoff.
          await client.query(`insert into public.opportunity_vetting_records
            (id,tenant_id,opportunity_id,checked_version,checked_url,actor_membership_id,checked_at,
             provider_identity,payment_requirement,contact_details,awarding_body,
             domain_mismatch,redirect,prohibited_domain,prohibited_category,prohibited_behaviour)
            values ($1,$2,$3,1,$4,$5,transaction_timestamp()-interval '3 days',
              'confirmed','none','confirmed','confirmed',false,false,false,false,false)`,
            [ownId(createHash,run,label,"vetting-"+index),tenantId,id,url,membershipId]);
        }
        items.push({ id, title, type, visibility: index <= 22 ? "visible" : index===24 ? "expired" : "hidden" });
      }
      const count = (await client.query(`select
        (select count(*)::int from public.opportunities where tenant_id=$1) opportunities,
        (select count(*)::int from public.opp_audience_criteria where tenant_id=$1) criteria,
        (select count(*)::int from public.opportunities o join public.opportunity_vetting_records v
          on v.tenant_id=o.tenant_id and v.opportunity_id=o.id and v.checked_version=o.version and
          v.checked_url=o.application_url and v.checked_at <= o.publish_at
          where o.tenant_id=$1 and o.lifecycle in ('published','expired')) vetting`, [tenantId])).rows[0];
      assert.deepEqual(count, { opportunities: 26, criteria: 2, vetting: 24 });
      const visible = items.filter(item => item.visibility === "visible");
      output.push({ label, tenantId, campusId, membershipId, visible, expired: items.find(item => item.visibility === "expired"),
        hidden: items.filter(item=>item.visibility==="hidden"), counts: count });
    }
    const protectedHistory = await client.query(`select tgname from pg_trigger
      where tgrelid='public.opportunity_vetting_records'::regclass and not tgisinternal
        and tgenabled='O' and tgname in ('opp_vetting_reject_row_mutation','opp_vetting_reject_truncate') order by tgname`);
    assert.deepEqual(protectedHistory.rows.map(row=>row.tgname),["opp_vetting_reject_row_mutation","opp_vetting_reject_truncate"]);
    await client.query("commit");
    return { opportunities: 52, criteria: 4, vetting: 48, tenants: output };
  } catch (error) {
    await client.query("rollback");
    throw error;
  }
}
module.exports = { seedFictionalLearnerOpportunities };
