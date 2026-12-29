import {buildFictionalHostedNoticeManifest} from "./fictional-hosted-notice-manifest";
import {buildFictionalRemoteLearnerManifest} from "./fictional-remote-learner-manifest";
import {isUuid} from "@/domain/identifiers/uuid";
type FixtureRow=Readonly<Record<string,string|number|boolean|null>>;
export type LearnerAnchor=Readonly<{slug:string;tenant_id:string;campus_id:string;membership_id:string;event_id:string}>;
/** Materialization accepts only the two exact synthetic anchors from a trusted
 * database proof, never browser-provided values. All other fields are fixed. */
export function materializeRemoteLearnerManifest(run:string,anchors:readonly LearnerAnchor[]){
  const fixture=buildFictionalRemoteLearnerManifest(run),notices=buildFictionalHostedNoticeManifest(run);
  if(!fixture||!notices||anchors.length!==2)return null;
  const ids=anchors.flatMap(a=>[a.tenant_id,a.campus_id,a.membership_id,a.event_id]);
  if(!ids.every(isUuid)||new Set(ids).size!==8||!["alpha","beta"].every(label=>anchors.filter(a=>a.slug==="hosted-"+label+"-"+run).length===1))return null;
  const map=new Map(anchors.map(a=>[a.slug,a] as const));
  const place=(rows:readonly FixtureRow[],extra?:(r:FixtureRow,a:LearnerAnchor)=>Record<string,string|null>):FixtureRow[]=>{
    return rows.map(row=>{
      const {tenant_slug,...fields}=row,a=map.get(String(tenant_slug));
      if(!a)throw new Error("Unexpected fictional fixture scope");
      return {...fields,tenant_id:a.tenant_id,...(typeof extra==="function"?extra(row,a):{})};
    });
  };
  const withMember=(_r:FixtureRow,a:LearnerAnchor)=>({membership_id:a.membership_id});
  const withSource=(_r:FixtureRow,a:LearnerAnchor)=>({source_reference_id:a.event_id,membership_id:a.membership_id});
  const criterion=(r:FixtureRow,a:LearnerAnchor)=>({campus_id:r.dimension==="campus"?a.campus_id:null});
  const ps=place(notices.publications),pc=place(notices.criteria,criterion).map(row=>{
    const result={...row};delete result.campus_scoped;return result;
  });
  return {
    publications:ps,publication_audience_criteria:pc,
    opportunities:place(fixture.opportunities),opp_audience_criteria:place(fixture.criteria,criterion),
    opportunity_vetting_records:place(fixture.vetting,(_r,a)=>({actor_membership_id:a.membership_id})),
    event_rsvps:place(fixture.rsvps,(_r,a)=>({event_id:a.event_id,membership_id:a.membership_id})),
    xp_ledger_entries:place(fixture.ledger,withSource),xp_source_claims:place(fixture.claims,withSource),
    xp_event_rsvp_source_claims:place(fixture.eventClaims,(_r,a)=>({event_id:a.event_id})),
    receipts:place(fixture.receipts,(_r,a)=>({event_id:a.event_id,...withMember(_r,a)})),
  };
}
export type RemoteLearnerManifest=NonNullable<ReturnType<typeof materializeRemoteLearnerManifest>>;
