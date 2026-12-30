import {createHash} from "node:crypto";
import {isUuid} from "../identifiers/uuid";
import {materializeRemoteLearnerManifest,type LearnerAnchor} from "./materialize-remote-learner-manifest";
import {buildFictionalHostedNoticeManifest} from "./fictional-hosted-notice-manifest";
import {buildFictionalRemoteLearnerManifest} from "./fictional-remote-learner-manifest";

export const REMOTE_LEARNER_V4_MISSION="fictional-read-only-learner-v4";
export const LOCAL_V4_SITE_ID="00000000-0000-4000-8000-000000000004";
export const LOCAL_V4_PROVIDER_PROJECT="fictional-local-v4";
type Scalar=string|number|boolean|null;
type Row=Readonly<Record<string,Scalar>>;
export type V4Anchor=Readonly<LearnerAnchor&{tenant:Row;campus:Row;event:Row;history:Row}>;
export const v4Campuses={
  alpha:{label:"Kivara University",campus:"Ridge Campus",anchor:{title:"Welcome Week Campus Walk",description:"Meet peer mentors and explore campus services during a student-led welcome walk.",venue:"Ridge Campus gardens"}},
  beta:{label:"Maruvo University",campus:"Lake Campus",anchor:{title:"Freshers\u2019 Welcome Week",description:"Discover campus services, student clubs and peer mentoring in a series of student-led introductions.",venue:"Lakeside Commons"}},
} as const;
/** Original approved, content-addressed cover/detail WebPs pinned as complete SHA-256 identities. */
export const v4EventMediaSha256={
 "kivara-cultural-night":{cover:"e0887b0c480e108ba9c2463705eb6421023acbf1586d00a66cb2c444ad895ff2",detail:"30098a772f64c302e662f7f44eb0f517de62609873ea8aa87534ad1d3f14b4ae"},
 "kivara-debate":{cover:"ce3681f2efd18c8c67356756c812a7e3e812143ef8e06eaa9ea6c5fa86f3b145",detail:"ebeca3d5f0ce30ea4c1f9416ca11ff27fb56c4652bdeffc842aca05f0fe5e08e"},
 "kivara-pageant":{cover:"9509230c6a9b31dae0ae3c1ee26e37b944395e032757cb8202f6081b347c330a",detail:"71347c99b0d2a97a28efeebfe9a1b60b79fd07f0aa0cbdab30eb00a1d2b4edfe"},
 "maruvo-career-fair":{cover:"7356d18c2be42452e3e2e1a0ed02258898a7bb6ad802eeba4039d43ce816aa8e",detail:"fc13ae443e6ecdc0be68e085b606245449d2d7adca3a7982914a8d6a8bf299b7"},
 "maruvo-open-mic":{cover:"adfecb11cd31ae2be42c85b94e783a03fc7f213a22bf0ba17ee4ad2126234028",detail:"a6c28f3b0e8de3fcfbcb4ca09e9586befe9359094e4bddfb9f3bf684aee6840e"},
 "maruvo-football":{cover:"f61e1ab8142cd5b7deb6204cefb4deb91d6360f4137bb0686cb7fd49fe69c6ae",detail:"b4a34dd1a65b25767ce64f5346313832a81f6ecf4364665d68fc18a149e4fc62"},
} as const;
export const v4EventSamples=[
 {label:"alpha",key:"cultural-night",title:"Cultural Night",description:"An evening of live music, dance and student society performances. Meet the student guild at the Main Auditorium.",venue:"Main Auditorium",category:"culture",media:"kivara-cultural-night",starts:"2027-01-08T13:00:00.000Z",ends:"2027-01-08T16:00:00.000Z"},
 {label:"alpha",key:"debate",title:"Interfaculty Debate",description:"Watch teams from across campus debate topical issues, with an open floor for questions.",venue:"Guild Hall",category:"clubs",media:"kivara-debate",starts:"2027-01-10T11:00:00.000Z",ends:"2027-01-10T13:00:00.000Z"},
 {label:"alpha",key:"talent",title:"Campus Talent Showcase",description:"Celebrate student talent, creativity and style at our welcoming stage showcase.",venue:"Main Auditorium",category:"pageants",media:"kivara-pageant",starts:"2027-01-12T14:00:00.000Z",ends:"2027-01-12T17:00:00.000Z"},
 {label:"beta",key:"career-fair",title:"Career & Internship Fair",description:"Meet student careers advisers and explore simulated employer stands and application workshops.",venue:"Innovation Centre",category:"careers",media:"maruvo-career-fair",starts:"2027-01-08T08:00:00.000Z",ends:"2027-01-08T12:00:00.000Z"},
 {label:"beta",key:"open-mic",title:"Open Mic Evening",description:"Join an evening of original poetry, acoustic music and student performances.",venue:"Lake Campus terrace",category:"music",media:"maruvo-open-mic",starts:"2027-01-10T14:00:00.000Z",ends:"2027-01-10T16:00:00.000Z"},
 {label:"beta",key:"football",title:"Interhall Football Final",description:"Support your hall in the season-ending friendly final. Bring your student friends to the touchline.",venue:"Lake Campus pitch",category:"sports",media:"maruvo-football",starts:"2027-01-12T12:00:00.000Z",ends:"2027-01-12T14:00:00.000Z"},
] as const;
export function v4EventId(run:string,label:"alpha"|"beta",key:string,kind:"event"|"history"="event"){
  if(!/^[a-f0-9]{16}$/.test(run)||!v4EventSamples.some(x=>x.label===label&&x.key===key))return null;
  const raw=createHash("sha256").update("CampusHub:fictional-learner-v4:"+run+":"+label+":"+kind+":"+key).digest("hex").slice(0,32);
  return raw.slice(0,8)+"-"+raw.slice(8,12)+"-4"+raw.slice(13,16)+"-8"+raw.slice(17,20)+"-"+raw.slice(20);
}
function canonical(row:Row){return Object.fromEntries(Object.entries(row).sort(([a],[b])=>a.localeCompare(b,"en")));}
function plainRow(value:unknown):value is Row {
  return !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.values(value).every(v=>v===null||typeof v==="string"||typeof v==="boolean"||(typeof v==="number"&&Number.isFinite(v)));
}
function timestamp(value:Scalar|undefined){return typeof value==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(value)&&Number.isFinite(Date.parse(value));}
function labelFor(run:string,slug:string){return (["alpha","beta"] as const).find(label=>slug==="hosted-"+label+"-"+run);}
function normalizeAnchors(run:string,anchors:readonly V4Anchor[],mode:"v3"|"v4"){
  if(!Array.isArray(anchors)||!materializeRemoteLearnerManifest(run,anchors))return null;
  const result:V4Anchor[]=[];
  for(const a of anchors){
    const label=labelFor(run,a.slug);if(!label||![a.tenant,a.campus,a.event,a.history].every(plainRow))return null;
    const {tenant:t,campus:c,event:e,history:h}=a,fixture=v4Campuses[label];
    const display=mode==="v3"?{title:"Fictional orientation",description:"Fictional event details",venue:"Fictional Hall"}:fixture.anchor;
    const oldLabel=label==="alpha"?"Fictional alpha":"Fictional beta";
    if(t.id!==a.tenant_id||t.slug!==a.slug||t.status!=="active"||t.timezone!=="Africa/Kampala"||t.display_name!==(mode==="v3"?oldLabel:fixture.label)||
       c.id!==a.campus_id||c.tenant_id!==a.tenant_id||c.status!=="active"||c.label!==(mode==="v3"?"Fictional campus":fixture.campus)||
       e.id!==a.event_id||e.tenant_id!==a.tenant_id||e.campus_id!==a.campus_id||e.title!==display.title||e.description!==display.description||e.venue!==display.venue||
       e.version!==1||e.rsvp_enabled!==true||e.lifecycle!=="published"||e.visibility!=="MEMBERS"||e.audience_mode!=="entire_tenant"||e.organiser_id!==null||e.cancellation_retention_until!==null||
       !timestamp(e.starts_at)||!timestamp(e.ends_at)||Date.parse(String(e.starts_at))<=Date.UTC(2026,11,29,19)||Date.parse(String(e.ends_at))-Date.parse(String(e.starts_at))!==3600000||
       !isUuid(h.id)||h.tenant_id!==a.tenant_id||h.event_id!==a.event_id||h.sequence!==1||h.event_version!==1||h.from_lifecycle!=="draft"||h.to_lifecycle!=="published"||h.starts_at!==e.starts_at||h.ends_at!==e.ends_at||
       h.postponed_from_starts_at!==null||h.reason!==null||h.cancellation_retention_until!==null||!timestamp(h.occurred_at)||
       ![t.created_at,t.updated_at,c.created_at,c.updated_at,e.created_at,e.updated_at].every(timestamp))return null;
    result.push({slug:a.slug,tenant_id:a.tenant_id,campus_id:a.campus_id,membership_id:a.membership_id,event_id:a.event_id,
      tenant:canonical({...t,display_name:oldLabel}),campus:canonical({...c,label:"Fictional campus"}),
      event:canonical({...e,title:"Fictional orientation",description:"Fictional event details",venue:"Fictional Hall"}),history:canonical(h)});
  }
  return result.sort((a,b)=>a.slug.localeCompare(b.slug,"en"));
}
/** Commitment to the two exact pre-existing anchor rows/IDs, immutable histories and
 * stable membership IDs. V4 re-admission reconstructs only the three approved
 * display changes, never time/ID or other cells. No credential or subject data. */
export function v4AnchorCommitment(run:string,anchors:readonly V4Anchor[],mode:"v3"|"v4"){
  const normalized=normalizeAnchors(run,anchors,mode);
  return normalized?createHash("sha256").update("CampusHub:learner-v4-anchor:"+run+":"+JSON.stringify(normalized)).digest("hex"):null;
}
const noticeOverrides={
 alpha:[
 ["Welcome week timetable is out","Find your orientation session, campus tour and first student society meeting in the welcome week schedule.","Student Affairs"],
 ["Freshers welcome week","Student mentors will host campus tours and introduce newcomers to clubs and university services.","Student Affairs"],
 ["Campus shuttle update","The shuttle will use the East Gate stop during scheduled road works.","Campus Transport"],
 ] as const,
 beta:[
 ["Semester welcome briefings","New students can attend introductions to academic services and student societies in Lakeside Commons.","Student Affairs"],
 ["Freshers welcome week","Meet campus peer mentors, clubs and the Student Affairs team during welcome week.","Student Affairs"],
 ["Campus shuttle update","The shuttle will use the Lake Campus stop this week; allow extra time for your journey.","Campus Transport"],
 ] as const,
};
const internships=["Product Design Internship","Campus Software QA Internship","Communications Internship","Research Assistant Internship","Student Media Internship","Operations Internship","Data Support Internship","UI Design Internship","Community Engagement Internship","Library Systems Internship","Junior Web Development Internship","Innovation Lab Internship","Marketing Internship","Workshop Assistant Internship","Graduate Preparation Internship","Student Support Internship"];
const awards=["Semester Book Bursary","Community Leadership Scholarship","Campus Innovation Scholarship","Creative Arts Study Award","Student Research Bursary","Peer Learning Scholarship","Technology Study Scholarship","Sports Participation Bursary"];
const providers={alpha:{internship:"Ridgeworks Studio",scholarship:"Kivara Student Foundation",graduate_role:"Acacia Ridge Labs"},beta:{internship:"Harborline Systems",scholarship:"Maruvo Learning Foundation",graduate_role:"Meridian Lake Works"}} as const;
function renameNotice(row:Row,index:number,label:"alpha"|"beta"):Row{
 const override=noticeOverrides[label][index];
 if(override)return {...row,title:override[0],body:override[1],author_office_label:override[2]};
 const title=String(row.title).replace(/^Fictional (alpha|beta) \u00b7 /u,"").replace(/^Fictional (alpha|beta) hidden /u,"Internal preview: ");
 const body=String(row.body).replace(/\n\nFictional campus notice for demonstration only\.$/u,"").replace(/\bfictional /gi,"");
 return {...row,title,body,author_office_label:row.author_office_label==="Fictional office"?"Student Affairs":row.author_office_label};
}
function renameOpportunity(row:Row,index:number,label:"alpha"|"beta"):Row{
 const type=row.type as keyof typeof providers.alpha,provider=providers[label][type];
 const title=index===21?"Graduate Software Associate":index===22?"Cohort Research Scholarship":index===23?"Earlier Application Window":index===24?"Placement under review":index===25?"Draft placement":type==="scholarship"?awards[Math.floor(index/3)%awards.length]:internships[(index-Math.floor(index/3))%internships.length];
 const distinct=label==="beta"&&index===0?"Software Engineering Internship":title;
 return {...row,title:distinct,provider_name:provider,description:"Demo listing for practice and campus discovery. No actual placement or award."};
}
export function materializeRemoteLearnerV4(run:string,anchors:readonly V4Anchor[],mode:"v3"|"v4",expectedAnchorSha:string){
 const old=normalizeAnchors(run,anchors,mode),digest=v4AnchorCommitment(run,anchors,mode);
 if(!old||!digest||digest!==expectedAnchorSha||!/^[a-f0-9]{64}$/.test(expectedAnchorSha))return null;
 const before=materializeRemoteLearnerManifest(run,old),rawNotices=buildFictionalHostedNoticeManifest(run),rawOpps=buildFictionalRemoteLearnerManifest(run);
 if(!before||!rawNotices||!rawOpps)return null;
 const tenantRows:Row[]=[],campusRows:Row[]=[],events:Row[]=[],eventHistories:Row[]=[],newEvents:Row[]=[],newHistories:Row[]=[];
 for(const a of old){
   const label=labelFor(run,a.slug)!;const fixture=v4Campuses[label];
   tenantRows.push({...a.tenant,display_name:fixture.label});campusRows.push({...a.campus,label:fixture.campus});
   events.push({...a.event,...fixture.anchor});eventHistories.push(a.history);
   for(const sample of v4EventSamples.filter(x=>x.label===label)){
     const id=v4EventId(run,label,sample.key)!,historyId=v4EventId(run,label,sample.key,"history")!;
     const stamp="2026-12-29T19:00:00.000000Z",starts=sample.starts.replace(".000Z",".000000Z"),ends=sample.ends.replace(".000Z",".000000Z");
     const event={id,tenant_id:a.tenant_id,campus_id:a.campus_id,version:1,title:sample.title,description:sample.description,venue:sample.venue,starts_at:starts,ends_at:ends,organiser_id:null,visibility:"MEMBERS",audience_mode:"entire_tenant",rsvp_enabled:false,lifecycle:"published",cancellation_retention_until:null,created_at:stamp,updated_at:stamp} as const;
     const history={id:historyId,tenant_id:a.tenant_id,event_id:id,sequence:1,event_version:1,from_lifecycle:"draft",to_lifecycle:"published",starts_at:starts,ends_at:ends,postponed_from_starts_at:null,reason:null,cancellation_retention_until:null,occurred_at:stamp} as const;
     newEvents.push(event);newHistories.push(history);events.push(event);eventHistories.push(history);
   }
 }
 const noticeIndex=new Map(rawNotices.publications.map((r,i)=>[r.id,{index:i%27,label:labelFor(run,r.tenant_slug)!}]));
 const oppIndex=new Map(rawOpps.opportunities.map((r,i)=>[r.id,{index:i%26,label:labelFor(run,String(r.tenant_slug))!}]));
 const publications=before.publications.map(row=>{const x=noticeIndex.get(String(row.id))!;return renameNotice(row,x.index,x.label);});
 const opportunities=before.opportunities.map(row=>{const x=oppIndex.get(String(row.id))!;return renameOpportunity(row,x.index,x.label);});
 if(new Set(events.map(r=>r.id)).size!==8||new Set(eventHistories.map(r=>r.id)).size!==8)return null;
 return {old:{...before,tenants:old.map(a=>a.tenant),campuses:old.map(a=>a.campus),events:old.map(a=>a.event),event_lifecycle_history:old.map(a=>a.history)},
  next:{...before,publications,opportunities,tenants:tenantRows,campuses:campusRows,events,event_lifecycle_history:eventHistories},newEvents,newHistories,anchorSha256:digest};
}
export type V4Manifest=NonNullable<ReturnType<typeof materializeRemoteLearnerV4>>;
