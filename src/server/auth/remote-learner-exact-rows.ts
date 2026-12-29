import "server-only";
import type {Pool} from "pg";
import type {RemoteHostedTestContract} from "@/server/config/remote-hosted-proof-contract";
import type {RemoteLearnerManifest} from "@/domain/content/materialize-remote-learner-manifest";
import {REMOTE_LEARNER_MISSION} from "@/domain/content/fictional-remote-learner-manifest";

/** All table identities/parameters fixed in source, never client input.
 * Synthetic private rows are compared inside PostgreSQL; no payload is returned. */
export async function verifyRemoteLearnerExactRows(pool:Pick<Pool,"query">,c:RemoteHostedTestContract,m:RemoteLearnerManifest):Promise<boolean>{
  const tables=[
    ["public.publications",m.publications],["public.publication_audience_criteria",m.publication_audience_criteria],
    ["public.opportunities",m.opportunities],["public.opp_audience_criteria",m.opp_audience_criteria],
    ["public.event_rsvps",m.event_rsvps],["public.xp_ledger_entries",m.xp_ledger_entries],
    ["campushub_inbox_proof.receipts",m.receipts],
  ] as const;
  if(c.learnerRevision!=="fictional-v3"||tables.some(([,rows])=>!Array.isArray(rows)))return false;
  const checks=tables.map(([table],index)=>{
    const param="$"+String(index+8)+"::jsonb";
    const actual="select to_jsonb(r) from "+table+" r";
    const wanted="select to_jsonb(r) from jsonb_populate_recordset(null::"+table+","+param+") r";
    return "not exists(("+actual+" except all "+wanted+") union all ("+wanted+" except all "+actual+"))";
  });
  try{
    const result=await pool.query("select case when current_database()::text=$1 and current_user::text=$2 and session_user::text=$2 and "+
      "(select count(*)=1 and bool_and(run_id=$3 and mission=$4 and site_id=$5 and source_commit=$6 and provider_project=$7) is true from campushub_hosted_fixture.admission) "+
      "then ("+checks.join(" and ")+") else false end exact",
      [c.database,c.role,c.run,REMOTE_LEARNER_MISSION,c.siteId,c.sourceCommit,c.providerProject,...tables.map(([,rows])=>JSON.stringify(rows))]);
    return result.rows.length===1&&result.rows[0]?.exact===true;
  }catch{return false;}
}
