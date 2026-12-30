import {useState} from "react";
import {CampusIdentity} from "@/components/ui/campus-print-v2/campus-identity";
import {CampusButton, CampusLabel, CampusSelect} from "@/components/ui/campus-controls";
import {DemoNotice, EventPosterTicket, EventPosterTitle, usesCompactEventPosterTitle, type Category} from "@/components/ui/campus-print-v2/static";
import {type EventMedia, type DemoMediaKey} from "@/components/ui/campus-print-v2/event-media";
import {EventMediaDetail} from "@/components/ui/campus-print-v2/event-media-fallback";
import {OpportunityCard} from "@/components/opportunities/opportunity-card";
import {PublicationCard} from "@/components/campus-home/publication-card";
import {SectionTitle} from "@/components/ui/campus-print-v2/layout";
import {demoCampuses} from "./demo-content";
export function DemoCampuses(){
  const [campus,select]=useState<keyof typeof demoCampuses>("kivara");
  const [focal,setFocal]=useState<NonNullable<EventMedia["focal"]>>("center");
  const [opened,open]=useState<{sample:DemoMediaKey;title:string}|null>(null);
  const sample=demoCampuses[campus], slug="sample-"+campus;
  return <div className="review-demo">
    <div className="review-demo-controls">
      <CampusLabel htmlFor="demo-campus" stacked>Choose a demo university</CampusLabel>
      <CampusSelect id="demo-campus" value={campus} onChange={e=>{select(e.target.value==="maruvo"?"maruvo":"kivara");setFocal("center");open(null)}}>
        <option value="kivara">Kivara University</option><option value="maruvo">Maruvo University</option>
      </CampusSelect>
    </div>
    <p className="cp-h2"><CampusIdentity label={sample.label}/></p>
    <DemoNotice><p className="cp-caption">Demo · Invented campus and sample content. No accounts or changes are saved here.</p></DemoNotice>
    <SectionTitle id="demo-events">Around campus</SectionTitle>
    <div className="review-demo-controls"><CampusLabel htmlFor="demo-focal" stacked>Media crop preview</CampusLabel><CampusSelect id="demo-focal" value={focal} onChange={e=>setFocal(e.target.value==="top"?"top":e.target.value==="bottom"?"bottom":"center")}><option value="center">Centre</option><option value="top">Top</option><option value="bottom">Bottom</option></CampusSelect></div>
    <div className="review-events">
      {sample.events.map((item,i)=><EventPosterTicket key={item.title} art={item.category as Category} media={"media" in item?{sample:item.media,focal}:undefined} title={<h3 className={"cp-display cp-live-heading"+(!usesCompactEventPosterTitle(item.title)?" cp-live-heading-long":"")}>{"media" in item?<a href="#demo-full-poster" onClick={()=>open({sample:item.media,title:item.title})}><EventPosterTitle id={"demo-event-"+i} title={item.title}/></a>:<EventPosterTitle id={"demo-event-"+i} title={item.title}/>}</h3>}><p className="cp-label">{item.venue}</p><p className="cp-caption">January {8+i}, 2027 · 4:00 pm</p><p>{item.description}</p></EventPosterTicket>)}
    </div>
    {opened&&<section id="demo-full-poster"><SectionTitle id="demo-poster-title">{opened.title+" · Full image"}</SectionTitle><EventMediaDetail key={opened.sample} value={{sample:opened.sample,focal}}/><CampusButton type="button" variant="outline" onClick={()=>open(null)}>Close media preview</CampusButton></section>}
    <SectionTitle id="demo-news">Campus updates</SectionTitle>
    <div className="review-grid" onClick={e=>{if((e.target as Element).closest("a"))e.preventDefault()}}>{sample.notices.map((n,i)=><PublicationCard key={n.title} tenantSlug={slug} tenantTimezone="Africa/Kampala" publication={{id:"demo-notice-"+i,type:"notice",priority:i===0?"priority":"standard",title:n.title,excerpt:n.body,authorOfficeLabel:n.office,publishedAt:new Date(Date.UTC(2027,0,5+i,10)),publishedAtLabel:"5 Jan 2027"}}/>)}</div>
    <SectionTitle id="demo-opportunities">Opportunities</SectionTitle>
    <ul className="learner-opportunity-card-list" onClick={e=>{if((e.target as Element).closest("a"))e.preventDefault()}}>{sample.opportunities.map((o,i)=><OpportunityCard key={o.title} hosted href="#demo-opportunities" tenantTimezone="Africa/Kampala" item={{id:"demo-opp-"+i,type:o.type,title:o.title,providerName:o.provider,state:"active",deadline:new Date(Date.UTC(2027,0,21+i,10))}}/>)}</ul>
    <p className="cp-caption">Local visual demonstration only. Sample notices and opportunity links do not open a real application or create a membership.</p>
  </div>
}
