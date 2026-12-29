import { createHash } from "node:crypto";

/** Fictional demonstration data only. No provider address, account, credential,
 * real university or live data is embedded. A different stage run has different
 * deterministic UUIDs. Both visibility and all known fixture columns are pinned. */
export const HOSTED_FICTIONAL_NOTICE_MISSION = "fictional-read-only-updates-v2";
const base = Date.UTC(2026, 11, 28, 12);
const created = "2026-12-14T12:00:00.000Z";
const catalog = [
  ["Library extended hours","Bring your student ID to the fictional main library; evening study areas stay open until 9 p.m.","Library Office"],
  ["Freshers welcome week","The fictional student guild has arranged campus tours and peer introductions for new students.","Student Affairs"],
  ["Campus shuttle update","The fictional shuttle will use the East Gate stop during scheduled road works.","Campus Transport"],
  ["Career clinic registration","Register at the fictional career desk for a CV workshop and mock interview.","Careers Centre"],
  ["Student art exhibition","Visit the fictional exhibition at the arts hall. Student-designed posters and photography will be displayed.","Creative Arts Club"],
  ["Interfaculty debate entries","The fictional debate society invites teams to submit their topic preferences at the next club meeting.","Debate Society"],
  ["Health and wellbeing session","Join our fictional wellbeing conversation about study balance and sleep; campus support information is available.","Student Wellness"],
  ["Campus outdoor film night","The fictional film club is planning a student film screening. Bring a reusable water bottle.","Film Club"],
  ["Volunteering orientation","The fictional community club will explain local volunteer projects and student participation.","Community Service"],
  ["Sports club open practice","The fictional athletics groups welcome new participants to their open practice sessions.","Sports Office"],
  ["Innovation showcase","The fictional innovation society invites students to view small prototypes made by fellow learners.","Innovation Society"],
  ["Peer study circles","The fictional academic team is organizing a weekly study-circle matching session.","Academic Support"],
  ["Music and poetry evening","The fictional arts club is inviting student poets and performers to its next open evening.","Creative Arts Club"],
  ["Student guide to scholarships","The fictional careers advisers will discuss how students can assess scholarship requirements.","Careers Centre"],
  ["Photography walk","Meet the fictional creative club for a campus photography walk and brief composition lesson.","Media Club"],
  ["Waste-free campus challenge","The fictional environment committee is inviting student teams to test recycling ideas.","Environment Club"],
  ["Student council listening forum","The fictional student council will gather suggestions about campus life at an open forum.","Student Guild"],
  ["Campus coffee conversation","The fictional peer-support club plans a relaxed discussion at the student common room.","Student Wellness"],
  ["Community garden sign-up","The fictional campus garden team welcomes students interested in practical environmental work.","Environment Club"],
  ["Pageant preparation workshop","The fictional culture committee will run a student-led workshop in event hosting and stage confidence.","Culture Committee"],
  ["Creative writing circle","The fictional writing club is sharing prompts and peer feedback at its regular meeting.","Literature Club"],
  ["Financial literacy workshop","The fictional student finance club will discuss budgeting for the semester and practical saving techniques.","Finance Club"],
  ["Coding community meetup","The fictional computing club will host a beginner-friendly meeting about team projects and practice.","Technology Club"],
  ["Campus board games afternoon","The fictional games society invites learners to a relaxed afternoon of board games and conversation.","Games Society"],
] as const;
type Notice = Readonly<{
  id:string;tenant_slug:string;type:"notice"|"news";title:string;body:string;priority:"priority"|"standard";
  visibility:"MEMBERS";lifecycle:"published"|"draft"|"scheduled";audience_mode:"entire_tenant"|"targeted";
  author_office_label:string;publish_at:string|null;expires_at:null;version:1;created_at:string;updated_at:string;
}>;
type Criterion = Readonly<{
  id:string;tenant_slug:string;publication_id:string;dimension:"campus"|"academic_year";
  provenance_policy:"authoritative_only";campus_scoped:boolean;academic_year:2|null;created_at:string;updated_at:string;
}>;
function fixtureId(run:string,campus:string,key:string):string {
  const raw=createHash("sha256").update("CampusHub:fictional-notices-v2:"+run+":"+campus+":"+key).digest("hex").slice(0,32);
  return raw.slice(0,8)+"-"+raw.slice(8,12)+"-4"+raw.slice(13,16)+"-8"+raw.slice(17,20)+"-"+raw.slice(20);
}
export function buildFictionalHostedNoticeManifest(run:unknown):Readonly<{
  publications:readonly Notice[];criteria:readonly Criterion[];
}>|null{
  if(typeof run!=="string"||!(/^[a-f0-9]{16}$/).test(run))return null;
  const publications:Notice[]=[],criteria:Criterion[]=[];
  for(const campus of ["alpha","beta"] as const){
    const tenant_slug="hosted-"+campus+"-"+run;
    const common={tenant_slug,visibility:"MEMBERS" as const,expires_at:null,version:1 as const,created_at:created,updated_at:created};
    for(const [index,[title,body,office]] of catalog.entries()){
      const id=fixtureId(run,campus,"notice-"+index);
      publications.push({...common,id,type:index%2?"news":"notice",title:"Fictional "+campus+" · "+title,
        body:body+"\n\nFictional campus notice for demonstration only.",priority:index%5===0?"priority":"standard",
        lifecycle:"published",audience_mode:index===7?"targeted":"entire_tenant",author_office_label:office,
        publish_at:new Date(base-Math.floor(index/2)*86400000).toISOString()});
      if(index===7)criteria.push({id:fixtureId(run,campus,"criterion-own"),tenant_slug,publication_id:id,
        dimension:"campus",provenance_policy:"authoritative_only",campus_scoped:true,academic_year:null,created_at:created,updated_at:created});
    }
    for(const held of ["draft","scheduled","targeted-hidden"] as const){
      const id=fixtureId(run,campus,"held-"+held);
      publications.push({...common,id,type:"notice",title:"Fictional "+campus+" hidden "+held,
        body:"Invented unavailable notice fixture.",priority:"standard",
        lifecycle:held==="targeted-hidden"?"published":held,audience_mode:held==="targeted-hidden"?"targeted":"entire_tenant",
        author_office_label:"Fictional office",publish_at:held==="draft"?null:held==="scheduled"?"2027-12-31T12:00:00.000Z":"2026-12-28T12:00:00.000Z"});
      if(held==="targeted-hidden")criteria.push({id:fixtureId(run,campus,"criterion-ineligible"),tenant_slug,publication_id:id,
        dimension:"academic_year",provenance_policy:"authoritative_only",campus_scoped:false,academic_year:2,created_at:created,updated_at:created});
    }
  }
  return {publications,criteria};
}
