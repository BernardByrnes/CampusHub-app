import {createHash} from "node:crypto";
export const REMOTE_LEARNER_MISSION="fictional-read-only-learner-v3";
const base=Date.UTC(2026,11,29,19),stamp=new Date(base).toISOString(),day=86400000;
const at=(ms:number)=>new Date(base+ms).toISOString();
type FixtureRow=Readonly<Record<string,string|number|boolean|null>>;
function fixtureId(run:string,label:string,key:string){
  const hex=createHash("sha256").update("CampusHub:fictional-learner-v3:"+run+":"+label+":"+key).digest("hex").slice(0,32);
  return hex.slice(0,8)+"-"+hex.slice(8,12)+"-4"+hex.slice(13,16)+"-8"+hex.slice(17,20)+"-"+hex.slice(20);
}
/** Fixed synthetic, non-store-specific values only. Exact DB anchors are filled
 * by the independently verified existing two fictional campus/member/events;
 * no real institution or external URL is included. The stage clock is a
 * declared historical synthetic fixture, never the live date or a claim of a send. */
export function buildFictionalRemoteLearnerManifest(run:unknown){
  if(typeof run!=="string"||!/^[a-f0-9]{16}$/.test(run))return null;
  const opportunities:FixtureRow[]=[],criteria:FixtureRow[]=[],vetting:FixtureRow[]=[],receipts:FixtureRow[]=[],rsvps:FixtureRow[]=[],ledger:FixtureRow[]=[],claims:FixtureRow[]=[],eventClaims:FixtureRow[]=[];
  for(const label of ["alpha","beta"] as const){
    const tenant_slug="hosted-"+label+"-"+run;
    const campusName=label==="alpha"?"Alpha":"Beta";
    const common={tenant_slug,created_at:stamp,updated_at:stamp};
    for(let ix=1;ix<=26;ix++){
      const id=fixtureId(run,label,"listing-"+ix);
      const type=ix===22?"graduate_role":ix%3===0?"scholarship":"internship";
      const lifecycle=ix<=23?"published":ix===24?"expired":ix===25?"under_review":"draft";
      const labelText=ix<=21?(type==="scholarship"?"Scholarship":"Internship"):ix===22?"Graduate role Atlas":ix===23?"Separate cohort Cedar":ix===24?"Expired Amber":ix===25?"Review Indigo":"Draft Silver";
      const title="Fictional "+campusName+" "+labelText+" "+String(ix).padStart(2,"0");
      const url="https://"+label+".example.invalid/fictional-role-"+ix;
      opportunities.push({...common,id,version:1,type,title,description:"A practice listing. No real placement or award.",provider_name:"Fictional "+campusName+" Foundation",eligibility:"Fictional verified members only.",deadline:ix===24?at(-day):at(20*day+Math.floor(ix/2)*1000),application_method:"None: fictional exercise only",application_url:url,visibility:"MEMBERS",audience_mode:ix===21||ix===23?"targeted":"entire_tenant",lifecycle,publish_at:ix===26?null:at(-2*day)});
      if(ix===21||ix===23)criteria.push({...common,id:fixtureId(run,label,"criterion-"+ix),opportunity_id:id,dimension:ix===21?"campus":"academic_year",provenance_policy:"authoritative_only",academic_year:ix===23?6:null});
      if(ix<=24)vetting.push({tenant_slug,id:fixtureId(run,label,"vetting-"+ix),opportunity_id:id,checked_version:1,checked_url:url,checked_at:at(-3*day),provider_identity:"confirmed",payment_requirement:"none",contact_details:"confirmed",awarding_body:"confirmed",domain_mismatch:false,redirect:false,prohibited_domain:false,prohibited_category:false,prohibited_behaviour:false});
    }
    receipts.push({tenant_slug,id:fixtureId(run,label,"receipt"),kind:"event_changed",source_version:1,created_at:stamp,read_at:label==="alpha"?null:stamp});
    if(label==="alpha"){
      const source=fixtureId(run,label,"xp-claim"),entry=fixtureId(run,label,"xp-ledger");
      const concept={tenant_slug,rule_id:"event.rsvp",rule_version:1,source_kind:"event_rsvp",source_occurrence:"initial_eligible_rsvp"};
      rsvps.push({...common,id:fixtureId(run,label,"rsvp"),state:"going",version:1});
      claims.push({...concept,id:source,canonical_ledger_entry_id:entry,expected_entry_type:"award",created_at:stamp});
      eventClaims.push({tenant_slug,id:fixtureId(run,label,"event-claim"),source_claim_id:source,created_at:stamp});
      ledger.push({...concept,id:entry,entry_type:"award",amount:5,source_claim_id:source,request_idempotency_key_digest:createHash("sha256").update("fictional-learner-v3:"+run+":synthetic-rsvp").digest("hex"),tenant_day:"2026-12-29",occurred_at:stamp,created_at:stamp});
    }
  }
  return {stamp,opportunities,criteria,vetting,receipts,rsvps,ledger,claims,eventClaims};
}
