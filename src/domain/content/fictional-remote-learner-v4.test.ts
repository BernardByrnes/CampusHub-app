import {describe,it,expect} from "vitest";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {resolve} from "node:path";
import {demoEventMedia} from "@/components/ui/campus-print-v2/demo-event-media";
import {materializeRemoteLearnerV4,v4AnchorCommitment,v4EventId,v4EventSamples,v4EventMediaSha256,type V4Anchor} from "./fictional-remote-learner-v4";
const run="1234567890abcdef",id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),stamp="2026-12-29T20:00:00.123456Z",start="2027-01-02T12:00:00.123456Z",end="2027-01-02T13:00:00.123456Z";
function original():V4Anchor[]{
 return ["alpha","beta"].map((label,i)=>{
   const n=i*10,tenant=id(n+1),campus=id(n+2),membership=id(n+3),event=id(n+4),slug="hosted-"+label+"-"+run;
   return {slug,tenant_id:tenant,campus_id:campus,membership_id:membership,event_id:event,
    tenant:{id:tenant,slug,display_name:"Fictional "+label,status:"active",timezone:"Africa/Kampala",created_at:stamp,updated_at:stamp},
    campus:{id:campus,tenant_id:tenant,label:"Fictional campus",status:"active",created_at:stamp,updated_at:stamp},
    event:{id:event,tenant_id:tenant,campus_id:campus,title:"Fictional orientation",description:"Fictional event details",venue:"Fictional Hall",version:1,rsvp_enabled:true,lifecycle:"published",visibility:"MEMBERS",audience_mode:"entire_tenant",organiser_id:null,cancellation_retention_until:null,starts_at:start,ends_at:end,created_at:stamp,updated_at:stamp},
    history:{id:id(n+5),tenant_id:tenant,event_id:event,sequence:1,event_version:1,from_lifecycle:"draft",to_lifecycle:"published",starts_at:start,ends_at:end,postponed_from_starts_at:null,reason:null,cancellation_retention_until:null,occurred_at:stamp}};
 });
}
describe("exact V4 fixture",()=>{
 it("pins original full anchors and keeps v3 immutable vectors and separate namespaces",()=>{
   const anchors=original(),sha=v4AnchorCommitment(run,anchors,"v3")!;
   expect(sha).toMatch(/^[a-f0-9]{64}$/);expect(v4AnchorCommitment(run,[...anchors].reverse(),"v3")).toBe(sha);
   const m=materializeRemoteLearnerV4(run,anchors,"v3",sha)!;
   expect(m.next.tenants.map(r=>r.display_name)).toEqual(["Kivara University","Maruvo University"]);
   expect(m.next.campuses.map(r=>r.label)).toEqual(["Ridge Campus","Lake Campus"]);
   expect(m.next.publications).toHaveLength(54);expect(m.next.opportunities).toHaveLength(52);
   expect(m.next.events).toHaveLength(8);expect(m.newEvents).toHaveLength(6);expect(m.newHistories).toHaveLength(6);
   for(const key of ["opportunity_vetting_records","event_rsvps","xp_ledger_entries","xp_source_claims","xp_event_rsvp_source_claims","receipts","opp_audience_criteria","publication_audience_criteria"] as const)expect(m.next[key]).toEqual(m.old[key]);
   expect(m.next.event_lifecycle_history.filter(x=>m.old.event_lifecycle_history.some(r=>r.id===x.id))).toEqual(m.old.event_lifecycle_history);
   expect(m.newEvents.every(r=>!r.rsvp_enabled&&r.version===1&&r.visibility==="MEMBERS")).toBe(true);
   expect(new Set(v4EventSamples.map(x=>v4EventId(run,x.label,x.key))).size).toBe(6);
   expect(v4EventId(run,"alpha","career-fair")).toBeNull();expect(v4EventId("wrong","alpha","debate")).toBeNull();
   expect(v4EventId(run,"alpha","debate")).not.toBe(v4EventId(run,"alpha","debate","history"));
 });
 it("validates exact re-admission against original rather than depending on title or current clock",()=>{
   const anchors=original(),sha=v4AnchorCommitment(run,anchors,"v3")!,m=materializeRemoteLearnerV4(run,anchors,"v3",sha)!;
   const re=anchors.map(a=>({...a,tenant:m.next.tenants.find(x=>x.id===a.tenant_id)!,campus:m.next.campuses.find(x=>x.id===a.campus_id)!,event:m.next.events.find(x=>x.id===a.event_id)!}));
   expect(v4AnchorCommitment(run,re,"v4")).toBe(sha);expect(materializeRemoteLearnerV4(run,re,"v4",sha)).toEqual(m);
   expect(materializeRemoteLearnerV4(run,re,"v3",sha)).toBeNull();expect(materializeRemoteLearnerV4(run,anchors,"v4",sha)).toBeNull();
   const altered=[{...re[0],history:{...re[0].history,occurred_at:"2026-12-29T20:00:00.123457Z"}},re[1]];
   expect(materializeRemoteLearnerV4(run,altered,"v4",sha)).toBeNull();
   expect(materializeRemoteLearnerV4(run,anchors,"v3","0".repeat(64))).toBeNull();
   expect(materializeRemoteLearnerV4(run,[anchors[0],anchors[0]],"v3",sha)).toBeNull();
 });
 it("retains literal fixture type and private inert URL even after natural display rename",()=>{
   const a=original(),m=materializeRemoteLearnerV4(run,a,"v3",v4AnchorCommitment(run,a,"v3")!)!;
   for(const x of m.next.opportunities){const old=m.old.opportunities.find(r=>r.id===x.id)!;expect({...x,title:old.title,description:old.description,provider_name:old.provider_name}).toEqual(old);expect(x.application_url).toMatch(/^https:\/\/(alpha|beta)\.example\.invalid\//);}
   for(const x of m.next.publications){const old=m.old.publications.find(r=>r.id===x.id)!;expect({...x,title:old.title,body:old.body,author_office_label:old.author_office_label}).toEqual(old);}
   expect(m.next.opportunities.every(x=>!String(x.title).startsWith("Fictional "))).toBe(true);
 });
});

it("pins all 12 exact original lightweight WebP bytes used by V4 media identifiers",()=>{
 const keys=v4EventSamples.map(x=>x.media);
 expect(new Set(keys).size).toBe(6);
 for(const key of keys)for(const part of ["cover","detail"] as const){
   const src=demoEventMedia[key][part].src;
   const bytes=readFileSync(resolve("public",src.slice(1)));
   expect(createHash("sha256").update(bytes).digest("hex")).toBe(v4EventMediaSha256[key][part]);
   expect(bytes.subarray(0,4).toString("ascii")).toBe("RIFF");expect(bytes.subarray(8,12).toString("ascii")).toBe("WEBP");
 }
});
