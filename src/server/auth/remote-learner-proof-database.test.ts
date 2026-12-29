import {describe,it,expect,vi} from "vitest";
import {verifyRemoteLearnerDatabase} from "./remote-learner-proof-database";
import {buildFictionalRemoteLearnerManifest,REMOTE_LEARNER_MISSION} from "@/domain/content/fictional-remote-learner-manifest";
import {materializeRemoteLearnerManifest} from "@/domain/content/materialize-remote-learner-manifest";
import type {RemoteHostedTestContract} from "@/server/config/remote-hosted-proof-contract";
const run="0123456789abcdef";
const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const anchors=["alpha","beta"].map((s,i)=>({slug:"hosted-"+s+"-"+run,tenant_id:id(i*4+1),campus_id:id(i*4+2),membership_id:id(i*4+3),event_id:id(i*4+4)}));
const c:RemoteHostedTestContract={run,role:"campushub_stage_student_"+run,database:"postgres",siteId:id(20),sourceCommit:"a".repeat(40),providerProject:"fictional-provider",origin:"https://campushub-fixture.netlify.app",login:"campushub_stage_student_"+run,hostname:"db.example.invalid",port:5432,tls:"system",learnerRevision:"fictional-v3"};
const valid={db:c.database,role:c.role,login:c.role,restricted:true,no_role_membership:true,no_create_or_ownership:true,no_privileged_execution:true,exact_tables:true,exact_policies:true,exact_reads:true,read_only_domain:true,narrow_session_write:true,no_public_api_access:true,fixture:{run_id:run,mission:REMOTE_LEARNER_MISSION,anchors,exact_accounts:true,exact_campuses:true,exact_notices:true,exact_opportunities:true,exact_xp:true,exact_inbox:true}};
describe("exact remote fictional learner fixture",()=>{
 it("materializes deterministic all-column expected projections; never accepts foreign or repeated anchors",()=>{
  const pure=buildFictionalRemoteLearnerManifest(run)!;expect(pure.opportunities).toHaveLength(52);expect(pure.vetting).toHaveLength(48);
  const m=materializeRemoteLearnerManifest(run,anchors)!;
  expect(m).toEqual(materializeRemoteLearnerManifest(run,anchors));expect(m.publications).toHaveLength(54);expect(m.publication_audience_criteria).toHaveLength(4);
  expect(m.opportunities.filter(x=>x.tenant_id===anchors[0].tenant_id)).toHaveLength(26);
  expect(m.opp_audience_criteria[0]).toMatchObject({campus_id:anchors[0].campus_id,tenant_id:anchors[0].tenant_id});
  expect(m.xp_ledger_entries[0]).toMatchObject({membership_id:anchors[0].membership_id,source_reference_id:anchors[0].event_id,amount:5});
  expect(m.xp_source_claims[0].canonical_ledger_entry_id).toBe(m.xp_ledger_entries[0].id);
  expect(m.receipts.map(x=>x.read_at===null)).toEqual([true,false]);
  expect(materializeRemoteLearnerManifest(run,[anchors[0],{...anchors[1],event_id:anchors[0].event_id}])).toBeNull();
  expect(materializeRemoteLearnerManifest(run,[anchors[0],{...anchors[1],slug:"other"}])).toBeNull();
 });
 it("demands fresh catalog+exact full projected row equality, never audit history privileges",async()=>{
  const query=vi.fn().mockResolvedValueOnce({rows:[valid]}).mockResolvedValueOnce({rows:[{exact:true}]});
  expect(await verifyRemoteLearnerDatabase({query},c)).toBe(true);expect(query).toHaveBeenCalledTimes(2);
  expect(query.mock.calls[0][1].slice(-4)).toEqual([c.siteId,c.sourceCommit,c.providerProject,REMOTE_LEARNER_MISSION]);
  const [sql,params]=query.mock.calls[1];expect(sql).toContain("except all");expect(sql).toContain("case when current_database()");
  expect(sql).not.toContain("opportunity_vetting_records");expect(sql).not.toContain("xp_source_claims");expect(params).toHaveLength(14);
 });
 it.each(["restricted","no_role_membership","no_create_or_ownership","no_privileged_execution","exact_tables","exact_policies","exact_reads","read_only_domain","narrow_session_write","no_public_api_access"])("fails %s before exact fixture rows",async key=>{
  const query=vi.fn().mockResolvedValue({rows:[{...valid,[key]:false}]});expect(await verifyRemoteLearnerDatabase({query},c)).toBe(false);expect(query).toHaveBeenCalledTimes(1);
 });
 it("rejects old mode or local name before querying, mismatch rows or provider errors",async()=>{
  const q=vi.fn();expect(await verifyRemoteLearnerDatabase({query:q},{...c,learnerRevision:undefined})).toBe(false);
  expect(await verifyRemoteLearnerDatabase({query:q},{...c,role:"campushub_hosted_student_"+run})).toBe(false);expect(q).not.toHaveBeenCalled();
  q.mockResolvedValueOnce({rows:[valid]}).mockResolvedValueOnce({rows:[{exact:false}]});expect(await verifyRemoteLearnerDatabase({query:q},c)).toBe(false);
  q.mockRejectedValueOnce(Error("fixture database unavailable"));expect(await verifyRemoteLearnerDatabase({query:q},c)).toBe(false);
 });
});
